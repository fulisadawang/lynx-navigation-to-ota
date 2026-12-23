package com.example.lynxcapacitormodule.angularlynx

import android.Manifest
import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import androidx.exifinterface.media.ExifInterface
import com.example.lynxcapacitormodule.NativeFileProviderContract
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.Base64
import java.util.UUID

/**
 * Android 图片选择与拍照模块 (`NativeModules.AngularLynxImagePicker`)。
 * 借助 AngularLynxActivityBridge 拉起系统文档/相机，并使用 AndroidX ExifInterface 执行正向旋转、
 * maxDimension 等比缩放与 quality JPEG 压缩。
 */
class AngularLynxImagePickerModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun pick(options: ReadableMap?, callback: Callback) {
        val multiple = options.optBoolean("multiple", false)
        val maxDimension = options.optInt("maxDimension", 2048).coerceIn(64, 8192)
        val quality = normalizeQuality(options.optDouble("quality", 85.0))

        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "image/*"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        AngularLynxActivityBridge.startActivityForResult(
            context = mContext,
            targetIntent = intent,
            onFailure = { throwable ->
                AngularLynxBridge.respondError(callback, "unavailable", throwable.message ?: "Unable to open image picker")
            },
        ) { resultCode, data ->
            if (resultCode != Activity.RESULT_OK || data == null) {
                AngularLynxBridge.respond(callback, mapOf("canceled" to true, "images" to emptyList<Any>()))
                return@startActivityForResult
            }
            val uris = extractUris(data)
            if (uris.isEmpty()) {
                AngularLynxBridge.respond(callback, mapOf("canceled" to true, "images" to emptyList<Any>()))
                return@startActivityForResult
            }
            AngularLynxBridge.ioExecutor.execute {
                val images = uris.mapNotNull { uri ->
                    runCatching { processPickedImage(mContext.applicationContext, uri, maxDimension, quality) }.getOrNull()
                }
                if (images.isEmpty()) {
                    AngularLynxBridge.respondError(callback, "decode_failed", "Failed to decode selected images")
                } else {
                    val first = images.first()
                    val response = LinkedHashMap<String, Any?>(first)
                    response["canceled"] = false
                    response["images"] = images
                    AngularLynxBridge.respond(callback, response)
                }
            }
        }
    }

    @LynxMethod
    fun takePhoto(options: ReadableMap?, callback: Callback) {
        val appContext = mContext.applicationContext
        val maxDimension = options.optInt("maxDimension", 2048).coerceIn(64, 8192)
        val quality = normalizeQuality(options.optDouble("quality", 85.0))

        fun launchCamera() {
            val dir = File(appContext.cacheDir, "angularlynx-images").apply { mkdirs() }
            val rawFile = File(dir, "capture_${UUID.randomUUID()}.jpg")
            val contentUri = runCatching {
                FileProvider.getUriForFile(appContext, NativeFileProviderContract.authority(appContext), rawFile)
            }.getOrElse { throwable ->
                AngularLynxBridge.respondError(callback, "file_provider_error", throwable.message)
                return
            }
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, contentUri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            AngularLynxActivityBridge.startActivityForResult(
                context = mContext,
                targetIntent = intent,
                onFailure = { throwable ->
                    runCatching { rawFile.delete() }
                    AngularLynxBridge.respondError(callback, "unavailable", throwable.message ?: "Camera unavailable")
                },
            ) { resultCode, _ ->
                if (resultCode != Activity.RESULT_OK || !rawFile.exists() || rawFile.length() == 0L) {
                    runCatching { rawFile.delete() }
                    AngularLynxBridge.respond(callback, mapOf("canceled" to true))
                    return@startActivityForResult
                }
                AngularLynxBridge.ioExecutor.execute {
                    val processed = runCatching {
                        processImageFile(appContext, rawFile, maxDimension, quality)
                    }.getOrNull()
                    runCatching { rawFile.delete() }
                    if (processed == null) {
                        AngularLynxBridge.respondError(callback, "decode_failed", "Failed to process captured photo")
                    } else {
                        val response = LinkedHashMap<String, Any?>(processed)
                        response["canceled"] = false
                        response["images"] = listOf(processed)
                        AngularLynxBridge.respond(callback, response)
                    }
                }
            }
        }

        if (AngularLynxBridge.hasPermission(appContext, Manifest.permission.CAMERA)) {
            launchCamera()
        } else {
            AngularLynxActivityBridge.requestPermissions(mContext, arrayOf(Manifest.permission.CAMERA)) { grants ->
                if (grants[Manifest.permission.CAMERA] == true || AngularLynxBridge.hasPermission(appContext, Manifest.permission.CAMERA)) {
                    launchCamera()
                } else {
                    AngularLynxBridge.respondError(callback, "denied", "CAMERA permission is required")
                }
            }
        }
    }

    @LynxMethod
    fun recover(callback: Callback) {
        AngularLynxBridge.respond(callback, mapOf("canceled" to true))
    }

    private fun processPickedImage(
        context: Context,
        uri: Uri,
        maxDimension: Int,
        quality: Int,
    ): Map<String, Any?> {
        val dir = File(context.cacheDir, "angularlynx-images").apply { mkdirs() }
        val tempCopy = File(dir, "src_${UUID.randomUUID()}.tmp")
        try {
            context.contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(tempCopy).use { output -> input.copyTo(output) }
            } ?: error("Cannot open image stream")
            return processImageFile(context, tempCopy, maxDimension, quality)
        } finally {
            runCatching { tempCopy.delete() }
        }
    }

    private fun processImageFile(
        context: Context,
        sourceFile: File,
        maxDimension: Int,
        quality: Int,
    ): Map<String, Any?> {
        val orientation = runCatching {
            ExifInterface(sourceFile.absolutePath).getAttributeInt(
                ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL,
            )
        }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)

        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(sourceFile.absolutePath, bounds)
        val sampleSize = computeInSampleSize(bounds.outWidth, bounds.outHeight, maxDimension)
        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        val decoded = BitmapFactory.decodeFile(sourceFile.absolutePath, decodeOpts)
            ?: error("Unable to decode bitmap")

        val oriented = applyExifOrientation(decoded, orientation)
        val scaled = scaleDownIfNeeded(oriented, maxDimension)

        val dir = File(context.cacheDir, "angularlynx-images").apply { mkdirs() }
        val outFile = File(dir, "img_${UUID.randomUUID()}.jpg")
        FileOutputStream(outFile).use { fos ->
            scaled.compress(Bitmap.CompressFormat.JPEG, quality, fos)
        }
        val width = scaled.width
        val height = scaled.height
        if (scaled !== oriented) scaled.recycle()
        if (oriented !== decoded) oriented.recycle()
        decoded.recycle()

        return mapOf(
            "path" to outFile.absolutePath,
            "uri" to Uri.fromFile(outFile).toString(),
            "width" to width,
            "height" to height,
            "mimeType" to "image/jpeg",
            "size" to outFile.length().toDouble(),
        )
    }

    private fun computeInSampleSize(width: Int, height: Int, maxDim: Int): Int {
        var sample = 1
        val largest = maxOf(width, height)
        while (largest / (sample * 2) >= maxDim) {
            sample *= 2
        }
        return sample
    }

    private fun applyExifOrientation(bitmap: Bitmap, orientation: Int): Bitmap {
        val matrix = Matrix()
        when (orientation) {
            ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
            ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
            ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
            ExifInterface.ORIENTATION_TRANSPOSE -> {
                matrix.postRotate(90f)
                matrix.postScale(-1f, 1f)
            }
            ExifInterface.ORIENTATION_TRANSVERSE -> {
                matrix.postRotate(270f)
                matrix.postScale(-1f, 1f)
            }
            else -> return bitmap
        }
        return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
    }

    private fun scaleDownIfNeeded(bitmap: Bitmap, maxDim: Int): Bitmap {
        val largest = maxOf(bitmap.width, bitmap.height)
        if (largest <= maxDim) return bitmap
        val ratio = maxDim.toFloat() / largest.toFloat()
        val targetW = (bitmap.width * ratio).toInt().coerceAtLeast(1)
        val targetH = (bitmap.height * ratio).toInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(bitmap, targetW, targetH, true)
    }

    private fun normalizeQuality(raw: Double): Int =
        if (raw in 0.0..1.0) (raw * 100.0).toInt().coerceIn(10, 100) else raw.toInt().coerceIn(10, 100)

    private fun extractUris(data: Intent): List<Uri> = buildList {
        val clip = data.clipData
        if (clip != null) {
            for (i in 0 until clip.itemCount) {
                clip.getItemAt(i).uri?.let { add(it) }
            }
        } else {
            data.data?.let { add(it) }
        }
    }

    companion object {
        const val NAME = "AngularLynxImagePicker"
    }
}

/**
 * Android 相册保存模块 (`NativeModules.AngularLynxPhotoLibrary`)。
 * 将图片或视频保存到系统 MediaStore。
 */
class AngularLynxPhotoLibraryModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun permission(callback: Callback) {
        val granted = hasWritePermission()
        val state = if (granted) "granted" else "prompt"
        AngularLynxBridge.respond(
            callback,
            mapOf("state" to state, "status" to state, "granted" to granted),
        )
    }

    @LynxMethod
    fun save(options: ReadableMap?, callback: Callback) {
        val appContext = mContext.applicationContext
        if (!hasWritePermission()) {
            AngularLynxBridge.respondError(callback, "denied", "WRITE_EXTERNAL_STORAGE permission is required on Android 9 and below")
            return
        }
        val sourceUri = options.optString("uri", options.optString("path")).trim()
        val base64 = options.optString("base64").trim()
        val mimeType = options.optString("mimeType").ifBlank {
            if (sourceUri.endsWith(".mp4", ignoreCase = true) || sourceUri.endsWith(".mov", ignoreCase = true)) {
                "video/mp4"
            } else {
                "image/jpeg"
            }
        }
        val isVideo = mimeType.startsWith("video/", ignoreCase = true)
        val ext = if (isVideo) "mp4" else if (mimeType.contains("png", ignoreCase = true)) "png" else "jpg"
        val displayName = options.optString("filename").ifBlank { "lynx_${System.currentTimeMillis()}.$ext" }

        if (sourceUri.isEmpty() && base64.isEmpty()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "uri, path, or base64 is required")
            return
        }

        AngularLynxBridge.ioExecutor.execute {
            runCatching {
                val resolver = appContext.contentResolver
                val collection = if (isVideo) {
                    MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                } else {
                    MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                }
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, displayName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        put(
                            MediaStore.MediaColumns.RELATIVE_PATH,
                            if (isVideo) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES,
                        )
                        put(MediaStore.MediaColumns.IS_PENDING, 1)
                    }
                }
                val targetUri = resolver.insert(collection, values)
                    ?: error("Failed to create MediaStore entry")
                try {
                    resolver.openOutputStream(targetUri)?.use { output ->
                        when {
                            base64.isNotEmpty() -> {
                                val cleaned = base64.substringAfter("base64,", base64)
                                output.write(Base64.getDecoder().decode(cleaned))
                            }
                            sourceUri.startsWith("content://") -> {
                                resolver.openInputStream(Uri.parse(sourceUri))?.use { it.copyTo(output) }
                                    ?: error("Cannot read source content URI")
                            }
                            else -> {
                                val file = File(sourceUri.removePrefix("file://"))
                                FileInputStream(file).use { it.copyTo(output) }
                            }
                        }
                    } ?: error("Cannot open MediaStore output stream")
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        val done = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
                        resolver.update(targetUri, done, null, null)
                    }
                } catch (e: Exception) {
                    runCatching { resolver.delete(targetUri, null, null) }
                    throw e
                }
                AngularLynxBridge.respond(
                    callback,
                    mapOf("saved" to true, "uri" to targetUri.toString(), "mimeType" to mimeType),
                )
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "save_failed", throwable.message ?: "Failed to save media")
            }
        }
    }

    private fun hasWritePermission(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ||
            AngularLynxBridge.hasPermission(mContext.applicationContext, Manifest.permission.WRITE_EXTERNAL_STORAGE)

    companion object {
        const val NAME = "AngularLynxPhotoLibrary"
    }
}

/**
 * Android 系统文档选择与保存模块 (`NativeModules.AngularLynxFilePicker`)。
 * 基于 SAF ACTION_OPEN_DOCUMENT / ACTION_CREATE_DOCUMENT，不要求存储权限。
 */
class AngularLynxFilePickerModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun pick(options: ReadableMap?, callback: Callback) {
        val multiple = options.optBoolean("multiple", false)
        val mimeTypes = (options.optStringList("mimeTypes") + options.optStringList("types")).distinct()
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = if (mimeTypes.size == 1) mimeTypes.first() else "*/*"
            if (mimeTypes.size > 1) {
                putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes.toTypedArray())
            }
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        AngularLynxActivityBridge.startActivityForResult(
            context = mContext,
            targetIntent = intent,
            onFailure = { throwable ->
                AngularLynxBridge.respondError(callback, "unavailable", throwable.message ?: "Unable to open file picker")
            },
        ) { resultCode, data ->
            if (resultCode != Activity.RESULT_OK || data == null) {
                AngularLynxBridge.respond(callback, mapOf("canceled" to true, "files" to emptyList<Any>()))
                return@startActivityForResult
            }
            val uris = buildList {
                val clip = data.clipData
                if (clip != null) {
                    for (i in 0 until clip.itemCount) clip.getItemAt(i).uri?.let { add(it) }
                } else {
                    data.data?.let { add(it) }
                }
            }
            AngularLynxBridge.ioExecutor.execute {
                val appContext = mContext.applicationContext
                val files = uris.mapNotNull { uri ->
                    runCatching { copyDocumentToCache(appContext, uri) }.getOrNull()
                }
                AngularLynxBridge.respond(callback, mapOf("canceled" to false, "files" to files))
            }
        }
    }

    @LynxMethod
    fun save(options: ReadableMap?, callback: Callback) {
        val suggestedName = options.optString("name", options.optString("filename")).ifBlank { "document.bin" }
        val mimeType = options.optString("mimeType").ifBlank { "application/octet-stream" }
        val textData = options.optString("data", options.optString("text"))
        val base64Data = options.optString("base64")
        val sourcePath = options.optString("sourcePath", options.optString("path")).removePrefix("file://")

        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = mimeType
            putExtra(Intent.EXTRA_TITLE, suggestedName)
        }

        AngularLynxActivityBridge.startActivityForResult(
            context = mContext,
            targetIntent = intent,
            onFailure = { throwable ->
                AngularLynxBridge.respondError(callback, "unavailable", throwable.message ?: "Unable to open save dialog")
            },
        ) { resultCode, data ->
            val targetUri = data?.data
            if (resultCode != Activity.RESULT_OK || targetUri == null) {
                AngularLynxBridge.respond(callback, mapOf("canceled" to true))
                return@startActivityForResult
            }
            AngularLynxBridge.ioExecutor.execute {
                runCatching {
                    var written = 0L
                    mContext.applicationContext.contentResolver.openOutputStream(targetUri)?.use { output ->
                        when {
                            base64Data.isNotEmpty() -> {
                                val bytes = Base64.getDecoder().decode(base64Data.substringAfter("base64,", base64Data))
                                output.write(bytes)
                                written = bytes.size.toLong()
                            }
                            sourcePath.isNotEmpty() && File(sourcePath).isFile -> {
                                written = FileInputStream(File(sourcePath)).use { it.copyTo(output) }
                            }
                            else -> {
                                val bytes = textData.toByteArray(Charsets.UTF_8)
                                output.write(bytes)
                                written = bytes.size.toLong()
                            }
                        }
                    } ?: error("Cannot open destination document")
                    AngularLynxBridge.respond(
                        callback,
                        mapOf(
                            "canceled" to false,
                            "uri" to targetUri.toString(),
                            "name" to suggestedName,
                            "size" to written.toDouble(),
                        ),
                    )
                }.onFailure { throwable ->
                    AngularLynxBridge.respondError(callback, "save_failed", throwable.message ?: "Failed to save file")
                }
            }
        }
    }

    @LynxMethod
    fun recover(callback: Callback) {
        AngularLynxBridge.respond(callback, mapOf("canceled" to true))
    }

    private fun copyDocumentToCache(context: Context, uri: Uri): Map<String, Any?> {
        val resolver = context.contentResolver
        var displayName = "file_${UUID.randomUUID()}"
        var size = -1L
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (nameIdx >= 0 && !cursor.isNull(nameIdx)) displayName = cursor.getString(nameIdx)
                val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) size = cursor.getLong(sizeIdx)
            }
        }
        val safeName = displayName.replace(Regex("[^A-Za-z0-9._-]"), "_")
        val dir = File(context.cacheDir, "angularlynx-files").apply { mkdirs() }
        val outFile = File(dir, "${UUID.randomUUID()}_$safeName")
        resolver.openInputStream(uri)?.use { input ->
            FileOutputStream(outFile).use { output -> input.copyTo(output) }
        } ?: error("Cannot read picked document")
        val mime = resolver.getType(uri) ?: "application/octet-stream"
        return mapOf(
            "uri" to uri.toString(),
            "path" to outFile.absolutePath,
            "name" to displayName,
            "mimeType" to mime,
            "size" to (if (size >= 0L) size else outFile.length()).toDouble(),
        )
    }

    companion object {
        const val NAME = "AngularLynxFilePicker"
    }
}
