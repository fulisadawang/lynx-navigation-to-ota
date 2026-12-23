package com.example.lynxcapacitormodule.angularlynx

import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import com.example.lynxcapacitormodule.LynxCapacitorRuntime
import com.lynx.jsbridge.Arguments
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.JavaOnlyArray
import com.lynx.react.bridge.JavaOnlyMap
import com.lynx.react.bridge.ReadableArray
import com.lynx.react.bridge.ReadableMap
import com.lynx.react.bridge.ReadableType
import com.lynx.tasm.behavior.LynxContext
import java.util.WeakHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

/**
 * AngularLynx Android 原生能力共享桥接工具。
 *
 * 严格遵循 BRIDGE_CONTRACT.md：所有传给 Callback.invoke 或 sendGlobalEvent 的对象
 * 均通过 Arguments.makeNativeMap / JavaOnlyMap / JavaOnlyArray 编码，禁止传入裸 HashMap。
 */
object AngularLynxBridge {
    private val mainHandler: Handler by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        Handler(Looper.getMainLooper())
    }
    val ioExecutor: ExecutorService = Executors.newCachedThreadPool()

    /** 在主线程安全执行操作。 */
    fun onMain(action: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            action()
        } else {
            mainHandler.post(action)
        }
    }

    /** 在主线程返回结构化 JavaOnlyMap 给 JS Callback。 */
    fun respond(callback: Callback, payload: Map<String, Any?> = emptyMap()) {
        val nativeMap = toNativeMap(payload)
        onMain { runCatching { callback.invoke(nativeMap) } }
    }

    /** 在主线程返回标准错误信封 `{ error, message }`。 */
    fun respondError(callback: Callback, code: String, message: String? = null) {
        respond(callback, errorMap(code, message))
    }

    /** 构造可在 JVM 单元测试与运行时共用的标准错误信封 Map。 */
    fun errorMap(code: String, message: String? = null): Map<String, Any> {
        val result = LinkedHashMap<String, Any>(2)
        result["error"] = code
        if (!message.isNullOrBlank()) {
            result["message"] = message
        }
        return result
    }

    /** 通过 LynxContext 在主线程广播全局事件。 */
    fun emitEvent(context: LynxContext?, eventName: String, payload: Map<String, Any?>) {
        if (context == null) return
        val nativePayload = toNativeMap(payload)
        onMain {
            runCatching {
                context.sendGlobalEvent(eventName, JavaOnlyArray.of(nativePayload))
            }
        }
    }

    /** 把任意嵌套 Map / List / JSONObject / JSONArray 递归编码成 Lynx JavaOnlyMap。 */
    fun toNativeMap(values: Map<String, Any?>): JavaOnlyMap {
        val sanitized = HashMap<String, Any?>(values.size)
        for ((key, value) in values) {
            if (value != null && value !== JSONObject.NULL) {
                sanitized[key] = sanitizeValue(value)
            }
        }
        return Arguments.makeNativeMap(sanitized)
    }

    /** 把任意列表递归编码成 Lynx JavaOnlyArray。 */
    fun toNativeArray(values: List<Any?>): JavaOnlyArray {
        val array = JavaOnlyArray()
        for (value in values) {
            when (val normalized = sanitizeValue(value)) {
                null -> array.pushNull()
                is Boolean -> array.pushBoolean(normalized)
                is Int -> array.pushInt(normalized)
                is Long -> array.pushDouble(normalized.toDouble())
                is Double -> array.pushDouble(normalized)
                is Float -> array.pushDouble(normalized.toDouble())
                is String -> array.pushString(normalized)
                is JavaOnlyMap -> array.pushMap(normalized)
                is JavaOnlyArray -> array.pushArray(normalized)
                is Map<*, *> -> {
                    val nested = LinkedHashMap<String, Any?>()
                    normalized.forEach { (k, v) -> if (k != null) nested[k.toString()] = v }
                    array.pushMap(toNativeMap(nested))
                }
                is List<*> -> array.pushArray(toNativeArray(normalized))
                else -> array.pushString(normalized.toString())
            }
        }
        return array
    }

    private fun sanitizeValue(value: Any?): Any? = when (value) {
        null, JSONObject.NULL -> null
        is Boolean, is Int, is Double, is String, is JavaOnlyMap, is JavaOnlyArray -> value
        is Float -> value.toDouble()
        is Long -> value.toDouble()
        is Number -> value.toDouble()
        is JSONObject -> {
            val map = HashMap<String, Any?>(value.length())
            val keys = value.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val item = value.opt(key)
                if (item != null && item !== JSONObject.NULL) {
                    map[key] = sanitizeValue(item)
                }
            }
            map
        }
        is JSONArray -> {
            val list = ArrayList<Any?>(value.length())
            for (index in 0 until value.length()) {
                list.add(sanitizeValue(value.opt(index)))
            }
            list
        }
        is Map<*, *> -> {
            val map = HashMap<String, Any?>(value.size)
            for ((k, v) in value) {
                if (k != null && v != null && v !== JSONObject.NULL) {
                    map[k.toString()] = sanitizeValue(v)
                }
            }
            map
        }
        is Iterable<*> -> value.map { sanitizeValue(it) }
        is Array<*> -> value.map { sanitizeValue(it) }
        is IntArray -> value.map { it }
        is DoubleArray -> value.map { it }
        else -> value.toString()
    }

    /** 查找当前有效宿主 Activity，避免修改 MainActivity。 */
    fun activeActivity(context: Context?): Activity? = LynxCapacitorRuntime.activeActivity(context)

    /** 检查是否已授予指定运行时权限。 */
    fun hasPermission(context: Context, permission: String): Boolean =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    /** 检查是否已授予一组运行时权限中的全部权限。 */
    fun hasAllPermissions(context: Context, permissions: Array<String>): Boolean =
        permissions.all { hasPermission(context, it) }

    /** 把 ReadableMap 安全转换为 Map<String, Any?>。 */
    fun toKotlinMap(map: ReadableMap?): Map<String, Any?> {
        if (map == null) return emptyMap()
        val out = LinkedHashMap<String, Any?>()
        val iterator = map.keySetIterator()
        while (iterator.hasNextKey()) {
            val key = iterator.nextKey()
            out[key] = when (map.getType(key)) {
                ReadableType.Null -> null
                ReadableType.Boolean -> map.getBoolean(key)
                ReadableType.Int -> map.getInt(key)
                ReadableType.Long -> map.getLong(key)
                ReadableType.Number -> map.getDouble(key)
                ReadableType.String -> map.getString(key)
                ReadableType.Map -> toKotlinMap(map.getMap(key))
                ReadableType.Array -> toKotlinList(map.getArray(key))
                else -> null
            }
        }
        return out
    }

    /** 把 ReadableArray 安全转换为 List<Any?>。 */
    fun toKotlinList(array: ReadableArray?): List<Any?> {
        if (array == null) return emptyList()
        val out = ArrayList<Any?>(array.size())
        for (index in 0 until array.size()) {
            out.add(
                when (array.getType(index)) {
                    ReadableType.Null -> null
                    ReadableType.Boolean -> array.getBoolean(index)
                    ReadableType.Int -> array.getInt(index)
                    ReadableType.Long -> array.getLong(index)
                    ReadableType.Number -> array.getDouble(index)
                    ReadableType.String -> array.getString(index)
                    ReadableType.Map -> toKotlinMap(array.getMap(index))
                    ReadableType.Array -> toKotlinList(array.getArray(index))
                    else -> null
                },
            )
        }
        return out
    }
}

/** ReadableMap 便捷安全读取扩展，避免空指针或类型不匹配崩溃。 */
internal fun ReadableMap?.optString(key: String, default: String = ""): String {
    if (this == null || !hasKey(key) || isNull(key)) return default
    return when (getType(key)) {
        ReadableType.String -> getString(key) ?: default
        ReadableType.Int -> getInt(key).toString()
        ReadableType.Long -> getLong(key).toString()
        ReadableType.Number -> getDouble(key).toString()
        ReadableType.Boolean -> getBoolean(key).toString()
        else -> default
    }
}

internal fun ReadableMap?.optBoolean(key: String, default: Boolean = false): Boolean {
    if (this == null || !hasKey(key) || isNull(key)) return default
    return when (getType(key)) {
        ReadableType.Boolean -> getBoolean(key)
        ReadableType.Int -> getInt(key) != 0
        ReadableType.Number -> getDouble(key) != 0.0
        ReadableType.String -> getString(key)?.equals("true", ignoreCase = true) ?: default
        else -> default
    }
}

internal fun ReadableMap?.optDouble(key: String, default: Double = 0.0): Double {
    if (this == null || !hasKey(key) || isNull(key)) return default
    return when (getType(key)) {
        ReadableType.Number -> getDouble(key)
        ReadableType.Int -> getInt(key).toDouble()
        ReadableType.Long -> getLong(key).toDouble()
        ReadableType.String -> getString(key)?.toDoubleOrNull() ?: default
        else -> default
    }
}

internal fun ReadableMap?.optInt(key: String, default: Int = 0): Int =
    optDouble(key, default.toDouble()).toInt()

internal fun ReadableMap?.optLong(key: String, default: Long = 0L): Long {
    if (this == null || !hasKey(key) || isNull(key)) return default
    return when (getType(key)) {
        ReadableType.Long -> getLong(key)
        ReadableType.Int -> getInt(key).toLong()
        ReadableType.Number -> getDouble(key).toLong()
        ReadableType.String -> getString(key)?.toLongOrNull() ?: default
        else -> default
    }
}

internal fun ReadableMap?.optStringList(key: String): List<String> {
    if (this == null || !hasKey(key) || isNull(key) || getType(key) != ReadableType.Array) return emptyList()
    val arr = getArray(key) ?: return emptyList()
    val out = ArrayList<String>(arr.size())
    for (i in 0 until arr.size()) {
        if (arr.getType(i) == ReadableType.String) {
            arr.getString(i)?.takeIf { it.isNotBlank() }?.let { out.add(it) }
        }
    }
    return out
}

/**
 * 进程级 Context 生命周期清理注册表。
 * 当 LynxView 销毁时，LynxCapacitorDemoHost.onViewDestroy 会调用 destroyForContext，
 * 确保所有依赖 LynxContext 的扫描器、传感器、播放器、网络监听器被彻底释放。
 */
object AngularLynxContextRegistry {
    private val lock = Any()
    private val cleanups = WeakHashMap<Any, MutableSet<() -> Unit>>()

    fun register(contextKey: Any?, cleanup: () -> Unit) {
        if (contextKey == null) return
        synchronized(lock) {
            cleanups.getOrPut(contextKey) { LinkedHashSet() }.add(cleanup)
        }
    }

    fun unregister(contextKey: Any?, cleanup: () -> Unit) {
        if (contextKey == null) return
        synchronized(lock) {
            cleanups[contextKey]?.remove(cleanup)
        }
    }

    fun destroyForContext(contextKey: Any?) {
        if (contextKey == null) return
        val actions = synchronized(lock) {
            cleanups.remove(contextKey)?.toList().orEmpty()
        }
        actions.forEach { action -> runCatching { action() } }
    }

    internal fun activeCount(contextKey: Any): Int = synchronized(lock) {
        cleanups[contextKey]?.size ?: 0
    }
}
