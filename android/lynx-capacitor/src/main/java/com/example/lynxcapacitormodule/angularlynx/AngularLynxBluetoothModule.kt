package com.example.lynxcapacitormodule.angularlynx

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelUuid
import com.lynx.jsbridge.LynxContextModule
import com.lynx.jsbridge.LynxMethod
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.behavior.LynxContext
import java.util.Base64
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Android BLE 原生能力模块 (`NativeModules.AngularLynxBluetooth`)。
 * 每次 BLE 调用前均执行运行时权限检查，避免 Android 12+ 抛出 SecurityException；
 * 页面销毁时自动停止扫描并关闭全部 BluetoothGatt 连接。
 */
class AngularLynxBluetoothModule : LynxContextModule {
    constructor(context: LynxContext) : super(context) {
        registerCleanup()
    }

    constructor(context: LynxContext, param: Any?) : super(context, param) {
        registerCleanup()
    }

    private val destroyed = AtomicBoolean(false)
    private val cleanupAction: () -> Unit = { teardown() }

    private val bluetoothManager: BluetoothManager?
        get() = mLynxContext.applicationContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager

    private val adapter: BluetoothAdapter?
        get() = bluetoothManager?.adapter

    private val gattMap = ConcurrentHashMap<String, BluetoothGatt>()
    private val pendingConnect = ConcurrentHashMap<String, Callback>()
    private val pendingDiscover = ConcurrentHashMap<String, Callback>()
    private val pendingRead = ConcurrentHashMap<String, Callback>()
    private val pendingWrite = ConcurrentHashMap<String, Callback>()
    private val pendingDescriptor = ConcurrentHashMap<String, Callback>()

    @Volatile private var activeScanCallback: ScanCallback? = null
    @Volatile private var activeScanner: BluetoothLeScanner? = null

    private fun registerCleanup() {
        AngularLynxContextRegistry.register(mLynxContext, cleanupAction)
    }

    /** 查询当前 BLE 适配器及权限状态（无弹窗）。 */
    @LynxMethod
    fun state(callback: Callback) {
        val appContext = mLynxContext.applicationContext
        val hasBle = appContext.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)
        val btAdapter = adapter
        val stateStr = when {
            !hasBle || btAdapter == null -> "unsupported"
            !hasConnectPermission() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> "unauthorized"
            btAdapter.isEnabled -> "poweredOn"
            else -> "poweredOff"
        }
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "state" to stateStr,
                "available" to (stateStr == "poweredOn"),
                "bleSupported" to hasBle,
            ),
        )
    }

    /** 上游 AngularLynx 兼容别名。 */
    @LynxMethod
    fun getState(callback: Callback) = state(callback)

    /** 申请 BLE 扫描与连接所需的运行时权限。 */
    @LynxMethod
    fun requestPermission(callback: Callback) {
        val perms = requiredPermissions()
        if (AngularLynxBridge.hasAllPermissions(mLynxContext.applicationContext, perms)) {
            AngularLynxBridge.respond(callback, mapOf("state" to "granted", "granted" to true))
            return
        }
        AngularLynxActivityBridge.requestPermissions(mLynxContext, perms) { grants ->
            val allGranted = perms.all { grants[it] == true || AngularLynxBridge.hasPermission(mLynxContext.applicationContext, it) }
            AngularLynxBridge.respond(
                callback,
                mapOf(
                    "state" to if (allGranted) "granted" else "denied",
                    "granted" to allGranted,
                ),
            )
        }
    }

    @SuppressLint("MissingPermission")
    @LynxMethod
    fun startScan(options: ReadableMap?, callback: Callback) {
        if (!hasScanPermission()) {
            AngularLynxBridge.respondError(callback, "unauthorized", "Bluetooth scan permission is required")
            return
        }
        val btAdapter = adapter
        if (btAdapter == null || !btAdapter.isEnabled) {
            AngularLynxBridge.respondError(callback, "powered_off", "Bluetooth adapter is unavailable or powered off")
            return
        }
        val scanner = btAdapter.bluetoothLeScanner
        if (scanner == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "BluetoothLeScanner is unavailable")
            return
        }
        stopScanInternal()

        val filters = buildList {
            val uuids = (options.optStringList("serviceUUIDs") + options.optStringList("services")).distinct()
            uuids.forEach { raw ->
                runCatching { ParcelUuid(parseUuid(raw)) }.getOrNull()?.let { parcelUuid ->
                    add(ScanFilter.Builder().setServiceUuid(parcelUuid).build())
                }
            }
        }
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()

        val scanCb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                if (destroyed.get()) return
                val device = result.device ?: return
                val address = device.address ?: return
                val deviceName = if (hasConnectPermission()) {
                    runCatching { device.name }.getOrNull() ?: result.scanRecord?.deviceName
                } else {
                    result.scanRecord?.deviceName
                }
                val serviceUuids = result.scanRecord?.serviceUuids?.map { it.uuid.toString() }.orEmpty()
                AngularLynxBridge.emitEvent(
                    mLynxContext,
                    EVENT,
                    mapOf(
                        "type" to "device",
                        "id" to address,
                        "name" to (deviceName ?: ""),
                        "rssi" to result.rssi,
                        "serviceUUIDs" to serviceUuids,
                        "connectable" to (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) result.isConnectable else true),
                    ),
                )
            }

            override fun onScanFailed(errorCode: Int) {
                if (destroyed.get()) return
                AngularLynxBridge.emitEvent(
                    mLynxContext,
                    EVENT,
                    mapOf("type" to "error", "error" to "scan_failed", "code" to errorCode),
                )
            }
        }

        runCatching {
            activeScanner = scanner
            activeScanCallback = scanCb
            scanner.startScan(filters, settings, scanCb)
            AngularLynxBridge.respond(callback, mapOf("scanning" to true))
        }.onFailure { throwable ->
            activeScanCallback = null
            activeScanner = null
            AngularLynxBridge.respondError(callback, "scan_failed", throwable.message)
        }
    }

    @LynxMethod
    fun stopScan(callback: Callback) {
        stopScanInternal()
        AngularLynxBridge.respond(callback, mapOf("scanning" to false))
    }

    @SuppressLint("MissingPermission")
    @LynxMethod
    fun connect(id: String, options: ReadableMap?, callback: Callback) {
        if (!hasConnectPermission()) {
            AngularLynxBridge.respondError(callback, "unauthorized", "Bluetooth connect permission is required")
            return
        }
        val btAdapter = adapter
        if (btAdapter == null || !btAdapter.isEnabled) {
            AngularLynxBridge.respondError(callback, "powered_off", "Bluetooth adapter is unavailable or powered off")
            return
        }
        val device = runCatching { btAdapter.getRemoteDevice(id) }.getOrElse {
            AngularLynxBridge.respondError(callback, "invalid_argument", "Invalid Bluetooth device address: $id")
            return
        }
        gattMap.remove(id)?.let { old -> runCatching { old.close() } }
        pendingConnect[id] = callback

        val autoConnect = options.optBoolean("autoConnect", false)
        val gatt = runCatching {
            device.connectGatt(mLynxContext.applicationContext, autoConnect, createGattCallback(id), android.bluetooth.BluetoothDevice.TRANSPORT_LE)
        }.getOrElse { throwable ->
            pendingConnect.remove(id)
            AngularLynxBridge.respondError(callback, "connect_failed", throwable.message)
            return
        }
        if (gatt == null) {
            pendingConnect.remove(id)
            AngularLynxBridge.respondError(callback, "connect_failed", "connectGatt returned null")
            return
        }
        gattMap[id] = gatt
    }

    @SuppressLint("MissingPermission")
    @LynxMethod
    fun disconnect(id: String, callback: Callback) {
        val gatt = gattMap.remove(id)
        if (gatt != null && hasConnectPermission()) {
            runCatching { gatt.disconnect() }
            runCatching { gatt.close() }
        }
        pendingConnect.remove(id)?.let { AngularLynxBridge.respondError(it, "canceled", "Disconnected") }
        pendingDiscover.remove(id)?.let { AngularLynxBridge.respondError(it, "canceled", "Disconnected") }
        AngularLynxBridge.respond(callback, mapOf("id" to id, "disconnected" to true))
    }

    @SuppressLint("MissingPermission")
    @LynxMethod
    fun discoverServices(id: String, callback: Callback) {
        if (!hasConnectPermission()) {
            AngularLynxBridge.respondError(callback, "unauthorized", "Bluetooth connect permission is required")
            return
        }
        val gatt = gattMap[id]
        if (gatt == null) {
            AngularLynxBridge.respondError(callback, "not_connected", "Device $id is not connected")
            return
        }
        pendingDiscover[id] = callback
        if (!runCatching { gatt.discoverServices() }.getOrDefault(false)) {
            pendingDiscover.remove(id)
            AngularLynxBridge.respondError(callback, "discover_failed", "Failed to start GATT service discovery")
        }
    }

    @SuppressLint("MissingPermission")
    @LynxMethod
    fun read(id: String, service: String, characteristic: String, callback: Callback) {
        if (!hasConnectPermission()) {
            AngularLynxBridge.respondError(callback, "unauthorized", "Bluetooth connect permission is required")
            return
        }
        val gatt = gattMap[id] ?: return AngularLynxBridge.respondError(callback, "not_connected", "Device not connected")
        val target = findCharacteristic(gatt, service, characteristic)
            ?: return AngularLynxBridge.respondError(callback, "not_found", "Characteristic not found")
        val opKey = opKey(id, target.service.uuid, target.uuid)
        pendingRead[opKey] = callback
        if (!runCatching { gatt.readCharacteristic(target) }.getOrDefault(false)) {
            pendingRead.remove(opKey)
            AngularLynxBridge.respondError(callback, "read_failed", "Failed to read characteristic")
        }
    }

    @SuppressLint("MissingPermission")
    @LynxMethod
    fun write(id: String, service: String, characteristic: String, value: String, withResponse: Boolean, callback: Callback) {
        if (!hasConnectPermission()) {
            AngularLynxBridge.respondError(callback, "unauthorized", "Bluetooth connect permission is required")
            return
        }
        val gatt = gattMap[id] ?: return AngularLynxBridge.respondError(callback, "not_connected", "Device not connected")
        val target = findCharacteristic(gatt, service, characteristic)
            ?: return AngularLynxBridge.respondError(callback, "not_found", "Characteristic not found")
        val bytes = runCatching { Base64.getDecoder().decode(value) }.getOrElse {
            AngularLynxBridge.respondError(callback, "invalid_argument", "value must be valid Base64")
            return
        }
        val writeType = if (withResponse) {
            BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
        } else {
            BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
        }
        val opKey = opKey(id, target.service.uuid, target.uuid)
        if (withResponse) pendingWrite[opKey] = callback

        val ok = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                gatt.writeCharacteristic(target, bytes, writeType) == android.bluetooth.BluetoothStatusCodes.SUCCESS
            } else {
                @Suppress("DEPRECATION")
                target.value = bytes
                target.writeType = writeType
                @Suppress("DEPRECATION")
                gatt.writeCharacteristic(target)
            }
        }.getOrDefault(false)

        if (!ok) {
            pendingWrite.remove(opKey)
            AngularLynxBridge.respondError(callback, "write_failed", "Failed to write characteristic")
        } else if (!withResponse) {
            AngularLynxBridge.respond(callback, mapOf("written" to true))
        }
    }

    @LynxMethod
    fun subscribe(id: String, service: String, characteristic: String, callback: Callback) {
        setNotificationState(id, service, characteristic, true, callback)
    }

    @LynxMethod
    fun unsubscribe(id: String, service: String, characteristic: String, callback: Callback) {
        setNotificationState(id, service, characteristic, false, callback)
    }

    @SuppressLint("MissingPermission")
    private fun setNotificationState(
        id: String,
        service: String,
        characteristic: String,
        enable: Boolean,
        callback: Callback,
    ) {
        if (!hasConnectPermission()) {
            AngularLynxBridge.respondError(callback, "unauthorized", "Bluetooth connect permission is required")
            return
        }
        val gatt = gattMap[id] ?: return AngularLynxBridge.respondError(callback, "not_connected", "Device not connected")
        val target = findCharacteristic(gatt, service, characteristic)
            ?: return AngularLynxBridge.respondError(callback, "not_found", "Characteristic not found")

        val localOk = runCatching { gatt.setCharacteristicNotification(target, enable) }.getOrDefault(false)
        if (!localOk) {
            AngularLynxBridge.respondError(callback, "subscribe_failed", "Failed to toggle characteristic notifications")
            return
        }
        val cccd = target.getDescriptor(CCCD_UUID)
        if (cccd == null) {
            AngularLynxBridge.respond(callback, mapOf("subscribed" to enable))
            return
        }
        val value = when {
            !enable -> BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE
            (target.properties and BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0 ->
                BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
            else -> BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
        }
        val opKey = opKey(id, target.service.uuid, target.uuid)
        pendingDescriptor[opKey] = callback
        val written = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                gatt.writeDescriptor(cccd, value) == android.bluetooth.BluetoothStatusCodes.SUCCESS
            } else {
                @Suppress("DEPRECATION")
                cccd.value = value
                @Suppress("DEPRECATION")
                gatt.writeDescriptor(cccd)
            }
        }.getOrDefault(false)
        if (!written) {
            pendingDescriptor.remove(opKey)
            AngularLynxBridge.respondError(callback, "subscribe_failed", "Failed to write CCCD descriptor")
        }
    }

    override fun destroy() {
        AngularLynxContextRegistry.unregister(mLynxContext, cleanupAction)
        teardown()
        super.destroy()
    }

    @SuppressLint("MissingPermission")
    private fun teardown() {
        if (!destroyed.compareAndSet(false, true)) return
        stopScanInternal()
        val canClose = hasConnectPermission()
        gattMap.values.forEach { gatt ->
            if (canClose) {
                runCatching { gatt.disconnect() }
                runCatching { gatt.close() }
            }
        }
        gattMap.clear()
        pendingConnect.clear()
        pendingDiscover.clear()
        pendingRead.clear()
        pendingWrite.clear()
        pendingDescriptor.clear()
    }

    @SuppressLint("MissingPermission")
    private fun stopScanInternal() {
        val cb = activeScanCallback ?: return
        activeScanCallback = null
        val scanner = activeScanner
        activeScanner = null
        if (scanner != null && hasScanPermission()) {
            runCatching { scanner.stopScan(cb) }
        }
    }

    private fun createGattCallback(id: String): BluetoothGattCallback = object : BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
            if (destroyed.get()) return
            if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                pendingConnect.remove(id)?.let {
                    AngularLynxBridge.respond(it, mapOf("id" to id, "connected" to true))
                }
                AngularLynxBridge.emitEvent(mLynxContext, EVENT, mapOf("type" to "connected", "id" to id))
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                gattMap.remove(id, gatt)
                if (hasConnectPermission()) {
                    runCatching { gatt.close() }
                }
                pendingConnect.remove(id)?.let {
                    AngularLynxBridge.respondError(it, "connect_failed", "GATT disconnected (status=$status)")
                }
                pendingDiscover.remove(id)?.let {
                    AngularLynxBridge.respondError(it, "disconnected", "Device disconnected during discovery")
                }
                AngularLynxBridge.emitEvent(
                    mLynxContext,
                    EVENT,
                    mapOf("type" to "disconnected", "id" to id, "status" to status),
                )
            }
        }

        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            val cb = pendingDiscover.remove(id) ?: return
            if (status != BluetoothGatt.GATT_SUCCESS) {
                AngularLynxBridge.respondError(cb, "discover_failed", "Service discovery failed (status=$status)")
                return
            }
            val services = gatt.services.orEmpty().map { svc ->
                mapOf(
                    "uuid" to svc.uuid.toString(),
                    "characteristics" to svc.characteristics.orEmpty().map { ch ->
                        mapOf(
                            "uuid" to ch.uuid.toString(),
                            "properties" to characteristicProperties(ch.properties),
                        )
                    },
                )
            }
            AngularLynxBridge.respond(cb, mapOf("id" to id, "services" to services))
        }

        override fun onCharacteristicRead(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray,
            status: Int,
        ) {
            handleReadResult(id, characteristic, value, status)
        }

        @Deprecated("Deprecated in API 33")
        @Suppress("DEPRECATION")
        override fun onCharacteristicRead(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            status: Int,
        ) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                handleReadResult(id, characteristic, characteristic.value ?: ByteArray(0), status)
            }
        }

        override fun onCharacteristicWrite(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            status: Int,
        ) {
            val cb = pendingWrite.remove(opKey(id, characteristic.service.uuid, characteristic.uuid)) ?: return
            if (status == BluetoothGatt.GATT_SUCCESS) {
                AngularLynxBridge.respond(cb, mapOf("written" to true))
            } else {
                AngularLynxBridge.respondError(cb, "write_failed", "Write failed (status=$status)")
            }
        }

        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray,
        ) {
            emitCharacteristicValue(id, characteristic, value)
        }

        @Deprecated("Deprecated in API 33")
        @Suppress("DEPRECATION")
        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
        ) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                emitCharacteristicValue(id, characteristic, characteristic.value ?: ByteArray(0))
            }
        }

        override fun onDescriptorWrite(
            gatt: BluetoothGatt,
            descriptor: BluetoothGattDescriptor,
            status: Int,
        ) {
            val ch = descriptor.characteristic ?: return
            val cb = pendingDescriptor.remove(opKey(id, ch.service.uuid, ch.uuid)) ?: return
            if (status == BluetoothGatt.GATT_SUCCESS) {
                AngularLynxBridge.respond(cb, mapOf("subscribed" to true))
            } else {
                AngularLynxBridge.respondError(cb, "subscribe_failed", "Descriptor write failed (status=$status)")
            }
        }
    }

    private fun handleReadResult(
        id: String,
        characteristic: BluetoothGattCharacteristic,
        value: ByteArray,
        status: Int,
    ) {
        val cb = pendingRead.remove(opKey(id, characteristic.service.uuid, characteristic.uuid)) ?: return
        if (status == BluetoothGatt.GATT_SUCCESS) {
            AngularLynxBridge.respond(
                cb,
                mapOf("value" to Base64.getEncoder().encodeToString(value)),
            )
        } else {
            AngularLynxBridge.respondError(cb, "read_failed", "Characteristic read failed (status=$status)")
        }
    }

    private fun emitCharacteristicValue(
        id: String,
        characteristic: BluetoothGattCharacteristic,
        value: ByteArray,
    ) {
        if (destroyed.get()) return
        AngularLynxBridge.emitEvent(
            mLynxContext,
            EVENT,
            mapOf(
                "type" to "characteristicValue",
                "id" to id,
                "service" to characteristic.service.uuid.toString(),
                "characteristic" to characteristic.uuid.toString(),
                "value" to Base64.getEncoder().encodeToString(value),
            ),
        )
    }

    private fun findCharacteristic(
        gatt: BluetoothGatt,
        serviceUuid: String,
        characteristicUuid: String,
    ): BluetoothGattCharacteristic? {
        val svcUuid = runCatching { parseUuid(serviceUuid) }.getOrNull() ?: return null
        val chUuid = runCatching { parseUuid(characteristicUuid) }.getOrNull() ?: return null
        return gatt.getService(svcUuid)?.getCharacteristic(chUuid)
    }

    private fun characteristicProperties(props: Int): List<String> = buildList {
        if ((props and BluetoothGattCharacteristic.PROPERTY_READ) != 0) add("read")
        if ((props and BluetoothGattCharacteristic.PROPERTY_WRITE) != 0) add("write")
        if ((props and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0) add("writeWithoutResponse")
        if ((props and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0) add("notify")
        if ((props and BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0) add("indicate")
    }

    private fun parseUuid(raw: String): UUID {
        val trimmed = raw.trim()
        val expanded = when (trimmed.length) {
            4 -> "0000$trimmed-0000-1000-8000-00805f9b34fb"
            8 -> "$trimmed-0000-1000-8000-00805f9b34fb"
            else -> trimmed
        }
        return UUID.fromString(expanded)
    }

    private fun opKey(id: String, service: UUID, characteristic: UUID): String =
        "$id|$service|$characteristic"

    private fun requiredPermissions(): Array<String> =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
        } else {
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }

    private fun hasScanPermission(): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AngularLynxBridge.hasPermission(mLynxContext.applicationContext, Manifest.permission.BLUETOOTH_SCAN)
        } else {
            AngularLynxBridge.hasPermission(mLynxContext.applicationContext, Manifest.permission.ACCESS_FINE_LOCATION) ||
                AngularLynxBridge.hasPermission(mLynxContext.applicationContext, Manifest.permission.ACCESS_COARSE_LOCATION)
        }

    private fun hasConnectPermission(): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AngularLynxBridge.hasPermission(mLynxContext.applicationContext, Manifest.permission.BLUETOOTH_CONNECT)
        } else {
            true
        }

    companion object {
        const val NAME = "AngularLynxBluetooth"
        const val EVENT = "angularLynxBluetooth"
        private val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    }
}
