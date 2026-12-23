package com.example.lynxmap

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewParent
import android.widget.FrameLayout
import com.amap.api.maps.model.LatLng
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.Dynamic
import com.lynx.react.bridge.JavaOnlyMap
import com.lynx.react.bridge.ReadableArray
import com.lynx.react.bridge.ReadableMap
import com.lynx.react.bridge.ReadableType
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import com.lynx.tasm.behavior.LynxUIMethod
import com.lynx.tasm.behavior.ui.IDrawChildHook
import com.lynx.tasm.behavior.ui.LynxBaseUI
import com.lynx.tasm.behavior.ui.LynxUI
import com.lynx.tasm.behavior.ui.UIGroup
import com.lynx.tasm.event.LynxCustomEvent

/**
 * 声明式自定义大头针 `<lynx-map-marker>` 的原生容器 UI。
 * 继承 Lynx 4.3 的 `UIGroup<FrameLayout>`，允许嵌套任意 ReactLynx 子节点并在离屏绘制为 AMap Marker 位图。
 */
class LynxMapMarkerUI(context: LynxContext) : UIGroup<FrameLayout>(context) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var attachedMap: LynxMapUI? = null
    private var destroyed = false
    private var isCapturing = false

    private var explicitMarkerId: String? = null
    private var idAttr: String? = null

    internal var coordinate: LatLng? = null
        private set
    internal var anchorX: Float = DEFAULT_ANCHOR_X
        private set
    internal var anchorY: Float = DEFAULT_ANCHOR_Y
        private set
    internal var markerZIndex: Float = 0f
        private set
    internal var markerAlpha: Float = 1f
        private set
    internal var isClickEnabled: Boolean = true
        private set
    internal var isDraggable: Boolean = false
        private set
    internal var isMarkerSelected: Boolean = false
        private set

    /**
     * 最近一次离屏快照。禁止对旧 Bitmap 调用 `recycle()`，避免仍被高德原生 `BitmapDescriptor` 引用时崩溃。
     */
    @Volatile
    internal var latestBitmap: Bitmap? = null
        private set

    @Volatile
    internal var snapshotVersion: Long = 0L
        private set

    internal val resolvedMarkerId: String
        get() = explicitMarkerId?.takeIf { it.isNotBlank() }
            ?: idAttr?.takeIf { it.isNotBlank() }
            ?: sign.toString()

    private val snapshotRunnable = Runnable {
        if (destroyed) return@Runnable
        val captured = captureSnapshotNow()
        if (captured != null) {
            resolveParentMap()?.onChildMarkerSnapshotUpdated(this)
        }
    }

    private val delayedRecaptureRunnable = Runnable {
        if (destroyed) return@Runnable
        val captured = captureSnapshotNow()
        if (captured != null) {
            resolveParentMap()?.onChildMarkerSnapshotUpdated(this)
        }
    }

    override fun createView(context: Context): FrameLayout = MarkerHostLayout(
        context = context,
        onVisualDirty = {
            if (!destroyed && !isCapturing) {
                scheduleSnapshot(withDelayedRecapture = false)
            }
        },
    )

    override fun onAttach() {
        super.onAttach()
        scheduleSnapshot(withDelayedRecapture = true)
    }

    override fun onLayoutUpdated() {
        super.onLayoutUpdated()
        scheduleSnapshot(withDelayedRecapture = true)
    }

    override fun onPropsUpdated() {
        super.onPropsUpdated()
        resolveParentMap()?.onChildMarkerPropsChanged(this)
        scheduleSnapshot(withDelayedRecapture = true)
    }

    override fun insertChild(child: LynxBaseUI?, index: Int) {
        super.insertChild(child, index)
        scheduleSnapshot(withDelayedRecapture = true)
    }

    override fun insertView(child: LynxUI<*>?) {
        super.insertView(child)
        scheduleSnapshot(withDelayedRecapture = true)
    }

    override fun removeChild(child: LynxBaseUI?) {
        super.removeChild(child)
        scheduleSnapshot(withDelayedRecapture = false)
    }

    override fun removeView(child: LynxBaseUI?) {
        super.removeView(child)
        scheduleSnapshot(withDelayedRecapture = false)
    }

    override fun invalidate() {
        super.invalidate()
        if (!destroyed && !isCapturing) {
            scheduleSnapshot(withDelayedRecapture = false)
        }
    }

    override fun setAlpha(alpha: Float) {
        // 透明度统一同步给 AMap Marker，不衰减离屏宿主 View 自身 alpha，避免双重叠加变淡。
        setMarkerAlpha(alpha)
    }

    override fun destroy() {
        destroyed = true
        mainHandler.removeCallbacks(snapshotRunnable)
        mainHandler.removeCallbacks(delayedRecaptureRunnable)
        mainHandler.removeCallbacksAndMessages(null)
        attachedMap?.onChildMarkerDestroyed(this)
        attachedMap = null
        // 仅断开引用，不调用 latestBitmap.recycle()，防止高德原生渲染线程使用已回收位图崩溃。
        latestBitmap = null
        super.destroy()
    }

    internal fun attachToMap(mapUI: LynxMapUI) {
        attachedMap = mapUI
        scheduleSnapshot(withDelayedRecapture = true)
    }

    internal fun detachFromMap(mapUI: LynxMapUI) {
        if (attachedMap === mapUI) {
            attachedMap = null
        }
    }

    @LynxProp(name = "marker-id")
    fun setMarkerId(value: String?) {
        explicitMarkerId = value?.trim()?.takeIf { it.isNotEmpty() }
        resolveParentMap()?.onChildMarkerPropsChanged(this)
    }

    @LynxProp(name = "id")
    fun setIdProp(value: String?) {
        idAttr = value?.trim()?.takeIf { it.isNotEmpty() }
        resolveParentMap()?.onChildMarkerPropsChanged(this)
    }

    @LynxProp(name = "position")
    fun setPosition(value: Dynamic?) {
        updateCoordinate(parseCoordinate(value))
    }

    @LynxProp(name = "coordinate")
    fun setCoordinate(value: Dynamic?) {
        updateCoordinate(parseCoordinate(value))
    }

    @LynxProp(name = "anchor")
    fun setAnchor(value: Dynamic?) {
        val parsed = parseAnchor(value)
        anchorX = parsed.first
        anchorY = parsed.second
        resolveParentMap()?.onChildMarkerPropsChanged(this)
    }

    @LynxProp(name = "z-index")
    fun setZIndex(value: Float) {
        markerZIndex = if (value.isFinite()) value.coerceIn(-100000f, 100000f) else 0f
        resolveParentMap()?.onChildMarkerPropsChanged(this)
    }

    @LynxProp(name = "alpha")
    fun setMarkerAlpha(value: Float) {
        markerAlpha = if (value.isFinite()) value.coerceIn(0f, 1f) else 1f
        resolveParentMap()?.onChildMarkerPropsChanged(this)
    }

    @LynxProp(name = "opacity")
    fun setMarkerOpacity(value: Float) {
        setMarkerAlpha(value)
    }

    @LynxProp(name = "enable-click")
    fun setEnableClick(value: Boolean) {
        isClickEnabled = value
        resolveParentMap()?.onChildMarkerPropsChanged(this)
    }

    @LynxProp(name = "draggable")
    fun setDraggable(value: Boolean) {
        isDraggable = value
        resolveParentMap()?.onChildMarkerPropsChanged(this)
    }

    @LynxProp(name = "selected")
    fun setSelected(value: Boolean) {
        if (isMarkerSelected == value) return
        isMarkerSelected = value
        resolveParentMap()?.onChildMarkerPropsChanged(this)
        scheduleSnapshot(withDelayedRecapture = false)
    }

    @LynxUIMethod
    fun refreshMarker(params: ReadableMap?, callback: Callback) {
        val action = Runnable {
            if (destroyed) {
                callback.invoke(1002, LynxMapResult.error(1002, "marker 实例已销毁"))
                return@Runnable
            }
            mainHandler.removeCallbacks(snapshotRunnable)
            val bitmap = captureSnapshotNow()
            resolveParentMap()?.onChildMarkerSnapshotUpdated(this)
            val result = JavaOnlyMap().apply {
                putBoolean("ok", true)
                putInt("width", bitmap?.width ?: 0)
                putInt("height", bitmap?.height ?: 0)
            }
            callback.invoke(0, result)
        }
        if (Looper.myLooper() == Looper.getMainLooper()) {
            action.run()
        } else {
            mainHandler.post(action)
        }
    }

    internal fun dispatchClickMarker(latitude: Double, longitude: Double) {
        if (destroyed) return
        val markerId = resolvedMarkerId
        val detail = HashMap<String, Any>(4).apply {
            put("id", markerId)
            put("markerId", markerId)
            put("latitude", latitude)
            put("longitude", longitude)
        }
        getLynxContext()?.eventEmitter?.sendCustomEvent(
            LynxCustomEvent(sign, "clickmarker", detail),
        )
    }

    internal fun scheduleSnapshot(withDelayedRecapture: Boolean) {
        if (destroyed) return
        mainHandler.removeCallbacks(snapshotRunnable)
        mainHandler.post(snapshotRunnable)
        if (withDelayedRecapture) {
            mainHandler.removeCallbacks(delayedRecaptureRunnable)
            mainHandler.postDelayed(delayedRecaptureRunnable, DELAYED_RECAPTURE_MS)
        }
    }

    private fun captureSnapshotNow(): Bitmap? {
        if (destroyed) return null
        val hostView = getView() ?: return null

        val targetWidth = resolveSnapshotDimension(hostView.width, width, latestWidth)
        val targetHeight = resolveSnapshotDimension(hostView.height, height, latestHeight)
        if (targetWidth <= 0 || targetHeight <= 0) {
            return null
        }

        if (hostView.width != targetWidth || hostView.height != targetHeight) {
            measureChildren()
            val widthSpec = View.MeasureSpec.makeMeasureSpec(targetWidth, View.MeasureSpec.EXACTLY)
            val heightSpec = View.MeasureSpec.makeMeasureSpec(targetHeight, View.MeasureSpec.EXACTLY)
            hostView.measure(widthSpec, heightSpec)
            hostView.layout(0, 0, targetWidth, targetHeight)
            layoutChildren()
        }

        val drawWidth = hostView.width.coerceAtMost(MAX_SNAPSHOT_DIMENSION)
        val drawHeight = hostView.height.coerceAtMost(MAX_SNAPSHOT_DIMENSION)
        if (drawWidth <= 0 || drawHeight <= 0) {
            return null
        }

        val bitmap = runCatching {
            Bitmap.createBitmap(drawWidth, drawHeight, Bitmap.Config.ARGB_8888)
        }.getOrNull() ?: return null

        val canvas = Canvas(bitmap)
        isCapturing = true
        try {
            hostView.draw(canvas)
        } finally {
            isCapturing = false
        }

        latestBitmap = bitmap
        snapshotVersion += 1L
        return bitmap
    }

    private fun resolveSnapshotDimension(viewSize: Int, lynxSize: Int, latestLynxSize: Int): Int {
        val raw = when {
            lynxSize > 0 -> lynxSize
            latestLynxSize > 0 -> latestLynxSize
            viewSize > 0 -> viewSize
            else -> 0
        }
        return raw.coerceIn(0, MAX_SNAPSHOT_DIMENSION)
    }

    private fun updateCoordinate(parsed: LatLng?) {
        coordinate = parsed
        resolveParentMap()?.onChildMarkerPropsChanged(this)
    }

    private fun resolveParentMap(): LynxMapUI? = attachedMap ?: (parent as? LynxMapUI)

    private fun parseCoordinate(value: Dynamic?): LatLng? {
        if (value == null || value.isNull) return null
        return when (value.type) {
            ReadableType.Map -> parseCoordinateFromMap(value.asMap())
            ReadableType.Array -> parseCoordinateFromArray(value.asArray())
            else -> null
        }
    }

    private fun parseCoordinateFromMap(map: ReadableMap?): LatLng? {
        if (map == null) return null
        val lat = map.readDouble("latitude") ?: map.readDouble("lat") ?: return null
        val lng = map.readDouble("longitude") ?: map.readDouble("lng") ?: return null
        return if (isValidCoordinate(lat, lng)) LatLng(lat, lng) else null
    }

    private fun parseCoordinateFromArray(array: ReadableArray?): LatLng? {
        if (array == null || array.size() < 2) return null
        val lat = array.readDouble(0) ?: return null
        val lng = array.readDouble(1) ?: return null
        return if (isValidCoordinate(lat, lng)) LatLng(lat, lng) else null
    }

    private fun parseAnchor(value: Dynamic?): Pair<Float, Float> {
        if (value == null || value.isNull) return DEFAULT_ANCHOR_X to DEFAULT_ANCHOR_Y
        return when (value.type) {
            ReadableType.Array -> {
                val arr = value.asArray()
                if (arr != null && arr.size() >= 2) {
                    val x = (arr.readDouble(0) ?: DEFAULT_ANCHOR_X.toDouble()).toFloat().coerceIn(0f, 1f)
                    val y = (arr.readDouble(1) ?: DEFAULT_ANCHOR_Y.toDouble()).toFloat().coerceIn(0f, 1f)
                    x to y
                } else {
                    DEFAULT_ANCHOR_X to DEFAULT_ANCHOR_Y
                }
            }
            ReadableType.Map -> {
                val map = value.asMap()
                val x = (map?.readDouble("x") ?: DEFAULT_ANCHOR_X.toDouble()).toFloat().coerceIn(0f, 1f)
                val y = (map?.readDouble("y") ?: DEFAULT_ANCHOR_Y.toDouble()).toFloat().coerceIn(0f, 1f)
                x to y
            }
            else -> DEFAULT_ANCHOR_X to DEFAULT_ANCHOR_Y
        }
    }

    private fun isValidCoordinate(latitude: Double, longitude: Double): Boolean =
        latitude.isFinite() && longitude.isFinite() && latitude in -90.0..90.0 && longitude in -180.0..180.0

    private fun ReadableMap.readDouble(key: String): Double? {
        if (!hasKey(key) || isNull(key)) return null
        return dynamicToDouble(getDynamic(key))
    }

    private fun ReadableArray.readDouble(index: Int): Double? {
        if (index < 0 || index >= size() || isNull(index)) return null
        return dynamicToDouble(getDynamic(index))
    }

    private fun dynamicToDouble(value: Dynamic?): Double? {
        if (value == null || value.isNull) return null
        return when (value.type) {
            ReadableType.Number -> value.asDouble()
            ReadableType.Int -> value.asInt().toDouble()
            ReadableType.Long -> value.asLong().toDouble()
            ReadableType.String -> value.asString()?.toDoubleOrNull()
            else -> null
        }?.takeIf { it.isFinite() }
    }

    companion object {
        private const val DEFAULT_ANCHOR_X = 0.5f
        private const val DEFAULT_ANCHOR_Y = 1.0f
        private const val DELAYED_RECAPTURE_MS = 120L
        private const val MAX_SNAPSHOT_DIMENSION = 2048
    }
}

/**
 * 承载 `<lynx-map-marker>` 子节点的宿主 `FrameLayout`。
 * 实现 `IDrawChildHook.IDrawChildHookBinding`，确保被 Lynx 拍平的 `LynxFlattenUI`（如 `<text>`/`<view>`）
 * 在离屏 `view.draw(canvas)` 时同样能完整绘制到位图中。
 */
private class MarkerHostLayout(
    context: Context,
    private val onVisualDirty: () -> Unit,
) : FrameLayout(context), IDrawChildHook.IDrawChildHookBinding {
    private var drawChildHook: IDrawChildHook? = null

    init {
        setWillNotDraw(false)
    }

    override fun bindDrawChildHook(hook: IDrawChildHook?) {
        drawChildHook = hook
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        if (rootView?.isLayoutRequested == false) {
            drawChildHook?.performMeasureChildrenUI()
        }
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        super.onLayout(changed, left, top, right, bottom)
        if (rootView?.isLayoutRequested == false) {
            drawChildHook?.performLayoutChildrenUI()
        }
        onVisualDirty()
    }

    override fun draw(canvas: Canvas) {
        drawChildHook?.beforeDraw(canvas)
        super.draw(canvas)
        drawChildHook?.afterDraw(canvas)
    }

    override fun dispatchDraw(canvas: Canvas) {
        drawChildHook?.beforeDispatchDraw(canvas)
        super.dispatchDraw(canvas)
        drawChildHook?.afterDispatchDraw(canvas)
    }

    override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
        val clip = drawChildHook?.beforeDrawChild(canvas, child, drawingTime)
        val result = if (clip != null) {
            val saveCount = canvas.save()
            canvas.clipRect(clip)
            val drawn = super.drawChild(canvas, child, drawingTime)
            canvas.restoreToCount(saveCount)
            drawn
        } else {
            super.drawChild(canvas, child, drawingTime)
        }
        drawChildHook?.afterDrawChild(canvas, child, drawingTime)
        return result
    }

    override fun getChildDrawingOrder(childCount: Int, drawingPosition: Int): Int =
        drawChildHook?.getChildDrawingOrder(childCount, drawingPosition)
            ?: super.getChildDrawingOrder(childCount, drawingPosition)

    override fun hasOverlappingRendering(): Boolean =
        drawChildHook?.hasOverlappingRendering() ?: super.hasOverlappingRendering()

    @SuppressLint("NewApi")
    override fun onDescendantInvalidated(child: View, target: View) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            super.onDescendantInvalidated(child, target)
        }
        onVisualDirty()
    }

    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    override fun invalidateChildInParent(location: IntArray?, dirty: Rect?): ViewParent? {
        onVisualDirty()
        return super.invalidateChildInParent(location, dirty)
    }
}
