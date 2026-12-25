/**
 * @aloka-lynx/mcp - Canonical v1.2.0 SDK Knowledge Base & Zero-Drift Catalog.
 *
 * Mirrors:
 * - `packages/lynx-capabilities/src/index.ts` (38 `AngularLynx*` NativeModules)
 * - `packages/lynx-bridge/src/capacitor.ts` (40 domains / 146 methods in `LynxCapacitorModule`)
 * - `packages/create-aloka-lynx/src/scaffold.mjs` & `ios/LynxCapacitorKit.podspec` & `ios/LynxShellKit.podspec`
 * - `packages/lynx-canvas`, `packages/lynx-map`, `packages/lynx-ui`, `packages/lynx-web-standards`
 */

export const SDK_VERSION = '1.2.0'
export const PEER_NATIVE_SDK_RANGE = '>=1.2.0 <2.0.0'
export const MCP_PROTOCOL_VERSION = '2024-11-05'

export const SUPPORTED_FEATURES = [
  'core',
  'map',
  'webgl',
  'media',
  'location',
  'biometrics',
  'bluetooth',
  'nfc',
  'contacts',
  'accounts',
  'tracking',
]

export const CAPABILITY_FEATURES = [
  'media',
  'location',
  'biometrics',
  'bluetooth',
  'nfc',
  'contacts',
  'accounts',
  'tracking',
]

export const FEATURE_DESCRIPTIONS = {
  core: 'Core Lynx Shell runtime, Router, OTA Store v3, Storage & Locale (always enabled)',
  map: 'AMap native map element (<LynxMap>, <LynxMapMarker>), POI/route search & location (@aloka-lynx/map)',
  webgl: 'Canvas 2D & WebGL2 / ANGLE Metal runtime (@aloka-lynx/canvas)',
  media: 'Camera, microphone, barcode scanner, photo library & file picker (LynxCapacitorKit/Media)',
  location: 'Geolocation & motion/pedometer sensors (LynxCapacitorKit/Location)',
  biometrics: 'Face ID / Touch ID / BiometricPrompt (LynxCapacitorKit/Biometrics)',
  bluetooth: 'Bluetooth Low Energy scanning & GATT client (LynxCapacitorKit/Bluetooth)',
  nfc: 'NFC NDEF tag reading & Wi-Fi network join (LynxCapacitorKit/NFC)',
  contacts: 'Contacts, Contact Picker & Calendar EventKit access (LynxCapacitorKit/ContactsCalendar)',
  accounts: 'WebAuth, Apple/Google Sign-In, StoreKit2 In-App Purchases & StoreReview (LynxCapacitorKit/Accounts)',
  tracking: 'App Tracking Transparency (ATT) & Advertising ID (LynxCapacitorKit/Tracking)',
}

export const IOS_USAGE_DESCRIPTIONS = {
  NSCameraUsageDescription: '用于拍照、扫码与上传图片/视频内容。',
  NSMicrophoneUsageDescription: '用于录制语音与视频声音。',
  NSPhotoLibraryUsageDescription: '用于从相册选择图片或视频。',
  NSPhotoLibraryAddUsageDescription: '用于将图片或视频保存到系统相册。',
  NSLocationWhenInUseUsageDescription: '用于在使用期间提供地图展示与定位服务。',
  NSMotionUsageDescription: '用于读取设备运动姿态与计步器数据。',
  NSFaceIDUsageDescription: '用于面容 ID 身份校验与快捷登录。',
  NSBluetoothAlwaysUsageDescription: '用于扫描和连接附近的蓝牙外设。',
  NFCReaderUsageDescription: '用于读取附近的 NFC 标签信息。',
  NSContactsUsageDescription: '用于选择或保存联系人信息。',
  NSCalendarsUsageDescription: '用于读取和创建日程提醒。',
  NSCalendarsWriteOnlyAccessUsageDescription: '用于将活动日程写入系统日历。',
  NSUserTrackingUsageDescription: '用于经您授权后提供归因分析与个性化体验。',
}

export const IOS_CAPACITOR_SUBSPEC_BY_FEATURE = {
  media: 'Media',
  location: 'Location',
  biometrics: 'Biometrics',
  bluetooth: 'Bluetooth',
  nfc: 'NFC',
  contacts: 'ContactsCalendar',
  accounts: 'Accounts',
  tracking: 'Tracking',
}

export const IOS_KEYS_BY_FEATURE = {
  core: [],
  webgl: [],
  map: ['NSLocationWhenInUseUsageDescription'],
  media: [
    'NSCameraUsageDescription',
    'NSMicrophoneUsageDescription',
    'NSPhotoLibraryUsageDescription',
    'NSPhotoLibraryAddUsageDescription',
  ],
  location: ['NSLocationWhenInUseUsageDescription', 'NSMotionUsageDescription'],
  biometrics: ['NSFaceIDUsageDescription'],
  bluetooth: ['NSBluetoothAlwaysUsageDescription'],
  nfc: ['NFCReaderUsageDescription'],
  contacts: [
    'NSContactsUsageDescription',
    'NSCalendarsUsageDescription',
    'NSCalendarsWriteOnlyAccessUsageDescription',
  ],
  accounts: [],
  tracking: ['NSUserTrackingUsageDescription'],
}

export const ANDROID_PERMISSIONS_BY_FEATURE = {
  core: ['android.permission.INTERNET'],
  webgl: [],
  map: [
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.ACCESS_FINE_LOCATION',
  ],
  location: [
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.ACTIVITY_RECOGNITION',
  ],
  media: [
    'android.permission.CAMERA',
    'android.permission.RECORD_AUDIO',
    'android.permission.READ_MEDIA_IMAGES',
    'android.permission.READ_MEDIA_VIDEO',
  ],
  biometrics: ['android.permission.USE_BIOMETRIC'],
  bluetooth: [
    'android.permission.BLUETOOTH_SCAN',
    'android.permission.BLUETOOTH_CONNECT',
  ],
  nfc: ['android.permission.NFC'],
  contacts: [
    'android.permission.READ_CONTACTS',
    'android.permission.WRITE_CONTACTS',
    'android.permission.READ_CALENDAR',
    'android.permission.WRITE_CALENDAR',
  ],
  accounts: [],
  tracking: ['com.google.android.gms.permission.AD_ID'],
}

function plistEntries(keys) {
  return keys.map((key) => ({
    key,
    description: IOS_USAGE_DESCRIPTIONS[key] ?? '',
  }))
}

/**
 * Exact 38 `AngularLynx*` NativeModules catalog aligned 1:1 with
 * `packages/lynx-capabilities/src/index.ts` and `ios/LynxCapacitorKit.podspec`.
 */
export const ANGULAR_LYNX_CAPABILITIES = [
  // Web Standards & Host (4)
  {
    moduleName: 'AngularLynxCrypto',
    exportName: 'cryptoBridge',
    category: 'Web Standards & Host',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { cryptoBridge } from '@aloka-lynx/capabilities'",
    alternativeImport: "import { crypto } from '@aloka-lynx/web-standards'",
    methods: ['isAvailable', 'randomBytes'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'Cryptographically secure random byte generation backing Web Crypto getRandomValues/randomUUID.',
  },
  {
    moduleName: 'AngularLynxWebSocket',
    exportName: 'webSocketBridge',
    category: 'Web Standards & Host',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { webSocketBridge } from '@aloka-lynx/capabilities'",
    alternativeImport: "import { LynxWebSocket } from '@aloka-lynx/web-standards'",
    methods: ['isAvailable', 'connect', 'send', 'close', 'onEvent'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.INTERNET'],
    description: 'Full-duplex native WebSocket transport for text and binary frames.',
  },
  {
    moduleName: 'AngularLynxHttpStream',
    exportName: 'httpStreamBridge',
    category: 'Web Standards & Host',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { httpStreamBridge } from '@aloka-lynx/capabilities'",
    alternativeImport: "import { streamFetch, LynxEventSource } from '@aloka-lynx/web-standards'",
    methods: ['isAvailable', 'start', 'cancel', 'onEvent'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.INTERNET'],
    description: 'Chunked HTTP streaming transport powering ReadableStream, streamFetch, and SSE EventSource.',
  },
  {
    moduleName: 'AngularLynxShell',
    exportName: 'angularShell',
    category: 'Web Standards & Host',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { angularShell } from '@aloka-lynx/capabilities'",
    methods: [
      'isAvailable',
      'collectGarbage',
      'hideSplashScreen',
      'reportFullyDrawn',
      'setBackHandlerEnabled',
      'setColorScheme',
      'markEvent',
      'onBack',
      'onBackGesture',
    ],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'Host shell lifecycle controls: splash screen, color scheme, back gesture interception, and performance markers.',
  },

  // Storage (3)
  {
    moduleName: 'AngularLynxSecureStorage',
    exportName: 'secureStorage',
    category: 'Storage',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { secureStorage } from '@aloka-lynx/capabilities'",
    methods: ['getItem', 'setItem', 'removeItem', 'clear'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'Hardware-backed encrypted key-value storage (iOS Keychain / Android EncryptedSharedPreferences).',
  },
  {
    moduleName: 'AngularLynxLocalStorage',
    exportName: 'localStorageBridge',
    category: 'Storage',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { localStorageBridge } from '@aloka-lynx/capabilities'",
    methods: ['getItem', 'setItem', 'removeItem', 'clear'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'Persistent asynchronous local key-value storage isolated per host app.',
  },
  {
    moduleName: 'AngularLynxSessionStorage',
    exportName: 'sessionStorageBridge',
    category: 'Storage',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { sessionStorageBridge } from '@aloka-lynx/capabilities'",
    methods: ['getItem', 'setItem', 'removeItem', 'clear'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'In-memory session-scoped key-value storage cleared on process exit.',
  },

  // Hardware (10)
  {
    moduleName: 'AngularLynxBluetooth',
    exportName: 'bluetooth',
    category: 'Hardware',
    feature: 'bluetooth',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { bluetooth } from '@aloka-lynx/capabilities'",
    methods: [
      'state',
      'requestPermission',
      'startScan',
      'stopScan',
      'connect',
      'disconnect',
      'discoverServices',
      'read',
      'write',
      'subscribe',
      'unsubscribe',
      'onEvent',
    ],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Bluetooth',
    iosInfoPlistKeys: plistEntries(['NSBluetoothAlwaysUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [
      'android.permission.BLUETOOTH_SCAN',
      'android.permission.BLUETOOTH_CONNECT',
    ],
    description: 'Bluetooth Low Energy (BLE) central scanning, peripheral connection, and GATT read/write/notify.',
  },
  {
    moduleName: 'AngularLynxNfc',
    exportName: 'nfc',
    category: 'Hardware',
    feature: 'nfc',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { nfc } from '@aloka-lynx/capabilities'",
    methods: ['state', 'start', 'next', 'stop'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/NFC',
    iosInfoPlistKeys: plistEntries(['NFCReaderUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.NFC'],
    description: 'Near-Field Communication (NFC) NDEF tag reader session management.',
  },
  {
    moduleName: 'AngularLynxWifi',
    exportName: 'wifi',
    category: 'Hardware',
    feature: 'nfc',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { wifi } from '@aloka-lynx/capabilities'",
    methods: ['currentNetwork', 'join', 'leave'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/NFC',
    iosInfoPlistKeys: plistEntries(['NSLocationWhenInUseUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.ACCESS_FINE_LOCATION'],
    description: 'Current Wi-Fi SSID/BSSID inspection and programmatic hotspot join/leave (NEHotspotConfiguration / WifiNetworkSpecifier).',
  },
  {
    moduleName: 'AngularLynxGeolocation',
    exportName: 'geolocation',
    category: 'Hardware',
    feature: 'location',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { geolocation } from '@aloka-lynx/capabilities'",
    methods: [
      'permission',
      'requestPermission',
      'getCurrentPosition',
      'watchPosition',
      'clearWatch',
      'watchRegion',
      'clearRegionWatch',
      'onEvent',
    ],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Location',
    iosInfoPlistKeys: plistEntries(['NSLocationWhenInUseUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
    ],
    description: 'Device GPS/network geolocation fixes, continuous position watches, and geofencing region monitoring.',
  },
  {
    moduleName: 'AngularLynxMotion',
    exportName: 'motion',
    category: 'Hardware',
    feature: 'location',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { motion } from '@aloka-lynx/capabilities'",
    methods: ['availability', 'start', 'stop', 'onEvent'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Location',
    iosInfoPlistKeys: plistEntries(['NSMotionUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'Accelerometer, gyroscope, magnetometer, compass, and shake gesture sensor streams.',
  },
  {
    moduleName: 'AngularLynxPedometer',
    exportName: 'pedometer',
    category: 'Hardware',
    feature: 'location',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { pedometer } from '@aloka-lynx/capabilities'",
    methods: [
      'availability',
      'permission',
      'requestPermission',
      'steps',
      'start',
      'stop',
      'stepsBetween',
      'onEvent',
    ],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Location',
    iosInfoPlistKeys: plistEntries(['NSMotionUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.ACTIVITY_RECOGNITION'],
    description: 'Hardware step counter and historical pedometer query client.',
  },
  {
    moduleName: 'AngularLynxBiometrics',
    exportName: 'biometrics',
    category: 'Hardware',
    feature: 'biometrics',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { biometrics } from '@aloka-lynx/capabilities'",
    methods: ['availability', 'authenticate'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Biometrics',
    iosInfoPlistKeys: plistEntries(['NSFaceIDUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.USE_BIOMETRIC'],
    description: 'Face ID, Touch ID, and Android BiometricPrompt hardware user authentication.',
  },
  {
    moduleName: 'AngularLynxBarcodeScanner',
    exportName: 'barcodeScanner',
    category: 'Hardware',
    feature: 'media',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { barcodeScanner } from '@aloka-lynx/capabilities'",
    methods: ['scan'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Media',
    iosInfoPlistKeys: plistEntries(['NSCameraUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.CAMERA'],
    description: 'Native camera QR code and 1D/2D barcode scanner sheet.',
  },
  {
    moduleName: 'AngularLynxAudioPlayer',
    exportName: 'audioPlayer',
    category: 'Hardware',
    feature: 'media',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { audioPlayer } from '@aloka-lynx/capabilities'",
    methods: [
      'load',
      'play',
      'pause',
      'stop',
      'seek',
      'setRate',
      'setVolume',
      'setMetadata',
      'state',
      'onEvent',
    ],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Media',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.INTERNET'],
    description: 'Native audio streaming/file playback with Now Playing metadata and rate/volume control.',
  },
  {
    moduleName: 'AngularLynxAudioRecorder',
    exportName: 'audioRecorder',
    category: 'Hardware',
    feature: 'media',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { audioRecorder } from '@aloka-lynx/capabilities'",
    methods: ['permission', 'requestPermission', 'start', 'pause', 'resume', 'stop', 'onEvent'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Media',
    iosInfoPlistKeys: plistEntries(['NSMicrophoneUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.RECORD_AUDIO'],
    description: 'Microphone audio recording with configurable sampleRate, bitRate, and level metering.',
  },

  // Device (5)
  {
    moduleName: 'AngularLynxNetwork',
    exportName: 'networkStatus',
    category: 'Device',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { networkStatus } from '@aloka-lynx/capabilities'",
    methods: ['status', 'onEvent'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.ACCESS_NETWORK_STATE'],
    description: 'Real-time network connectivity status (wifi/cellular/none/expensive) via NWPathMonitor / ConnectivityManager.',
  },
  {
    moduleName: 'AngularLynxHaptics',
    exportName: 'haptics',
    category: 'Device',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { haptics } from '@aloka-lynx/capabilities'",
    methods: ['impact', 'notification', 'selection'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.VIBRATE'],
    description: 'Tactile haptic feedback (impact light/medium/heavy/rigid/soft, notification success/warning/error, selection).',
  },
  {
    moduleName: 'AngularLynxClipboard',
    exportName: 'clipboard',
    category: 'Device',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { clipboard } from '@aloka-lynx/capabilities'",
    methods: ['getText', 'setText', 'hasText'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'System pasteboard / clipboard text read, write, and presence check.',
  },
  {
    moduleName: 'AngularLynxNotifications',
    exportName: 'notifications',
    category: 'Device',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { notifications } from '@aloka-lynx/capabilities'",
    methods: [
      'permission',
      'requestPermission',
      'schedule',
      'cancel',
      'cancelAll',
      'pending',
      'onTap',
    ],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.POST_NOTIFICATIONS'],
    description: 'Local notification permission, delayed/timestamp scheduling, cancellation, and tap events.',
  },
  {
    moduleName: 'AngularLynxPush',
    exportName: 'pushNotifications',
    category: 'Device',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { pushNotifications } from '@aloka-lynx/capabilities'",
    methods: ['permission', 'register', 'unregister', 'takeNotifications', 'onEvent'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.POST_NOTIFICATIONS'],
    description: 'Remote push notification registration (APNs / FCM host token forwarding) and notification queue draining.',
  },

  // Media (6)
  {
    moduleName: 'AngularLynxImagePicker',
    exportName: 'imagePicker',
    category: 'Media',
    feature: 'media',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { imagePicker } from '@aloka-lynx/capabilities'",
    methods: ['pick', 'takePhoto', 'recover'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Media',
    iosInfoPlistKeys: plistEntries(['NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.CAMERA', 'android.permission.READ_MEDIA_IMAGES'],
    description: 'System PHPicker / Photo Picker gallery selection, camera capture, and process-death result recovery.',
  },
  {
    moduleName: 'AngularLynxPhotoLibrary',
    exportName: 'photoLibrary',
    category: 'Media',
    feature: 'media',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { photoLibrary } from '@aloka-lynx/capabilities'",
    methods: ['permission', 'save'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Media',
    iosInfoPlistKeys: plistEntries([
      'NSPhotoLibraryUsageDescription',
      'NSPhotoLibraryAddUsageDescription',
    ]),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.READ_MEDIA_IMAGES'],
    description: 'Save images/media from local URI, file path, or Base64 into the system photo album.',
  },
  {
    moduleName: 'AngularLynxFilePicker',
    exportName: 'filePicker',
    category: 'Media',
    feature: 'media',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { filePicker } from '@aloka-lynx/capabilities'",
    methods: ['pick', 'save', 'recover'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Media',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'UIDocumentPicker / Android SAF document picker and file export dialog.',
  },
  {
    moduleName: 'AngularLynxContacts',
    exportName: 'contacts',
    category: 'Media',
    feature: 'contacts',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { contacts } from '@aloka-lynx/capabilities'",
    methods: ['permission', 'requestPermission', 'getAll', 'save'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/ContactsCalendar',
    iosInfoPlistKeys: plistEntries(['NSContactsUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [
      'android.permission.READ_CONTACTS',
      'android.permission.WRITE_CONTACTS',
    ],
    description: 'Address book contact search, listing, and contact creation.',
  },
  {
    moduleName: 'AngularLynxContactPicker',
    exportName: 'contactPicker',
    category: 'Media',
    feature: 'contacts',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { contactPicker } from '@aloka-lynx/capabilities'",
    methods: ['pick'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/ContactsCalendar',
    iosInfoPlistKeys: plistEntries(['NSContactsUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.READ_CONTACTS'],
    description: 'System out-of-process single contact / phone / email picker UI.',
  },
  {
    moduleName: 'AngularLynxCalendar',
    exportName: 'calendar',
    category: 'Media',
    feature: 'contacts',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { calendar } from '@aloka-lynx/capabilities'",
    methods: [
      'permission',
      'requestPermission',
      'addEvent',
      'events',
      'saveEvent',
      'deleteEvent',
    ],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/ContactsCalendar',
    iosInfoPlistKeys: plistEntries([
      'NSCalendarsUsageDescription',
      'NSCalendarsWriteOnlyAccessUsageDescription',
    ]),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [
      'android.permission.READ_CALENDAR',
      'android.permission.WRITE_CALENDAR',
    ],
    description: 'System calendar event query, creation, modification, and deletion (EventKit / CalendarContract).',
  },

  // Sharing & Links (4)
  {
    moduleName: 'AngularLynxShare',
    exportName: 'share',
    category: 'Sharing & Links',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { share } from '@aloka-lynx/capabilities'",
    methods: ['share'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'Native share sheet (UIActivityViewController / Android Intent.ACTION_SEND) for text, URLs, and files.',
  },
  {
    moduleName: 'AngularLynxShareTarget',
    exportName: 'shareTarget',
    category: 'Sharing & Links',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { shareTarget } from '@aloka-lynx/capabilities'",
    methods: ['take', 'onEvent'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'Receive inbound shared items routed from iOS Share Extension or Android SEND intents.',
  },
  {
    moduleName: 'AngularLynxLinking',
    exportName: 'linking',
    category: 'Sharing & Links',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { linking } from '@aloka-lynx/capabilities'",
    methods: [
      'openURL',
      'openInApp',
      'canOpenURL',
      'openAppSettings',
      'openMailApp',
      'takeURLs',
      'onURL',
    ],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'Deep link handling, SFSafariViewController / Custom Tabs in-app browser, and system settings launcher.',
  },
  {
    moduleName: 'AngularLynxShortcuts',
    exportName: 'shortcuts',
    category: 'Sharing & Links',
    feature: 'core',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { shortcuts } from '@aloka-lynx/capabilities'",
    methods: ['setDynamic', 'take', 'onShortcut'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'Home screen dynamic quick actions / app shortcuts registration and launch handling.',
  },

  // Accounts (6)
  {
    moduleName: 'AngularLynxWebAuth',
    exportName: 'webAuth',
    category: 'Accounts',
    feature: 'accounts',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { webAuth } from '@aloka-lynx/capabilities'",
    methods: ['start'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Accounts',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.INTERNET'],
    description: 'OAuth / OIDC browser authentication session (ASWebAuthenticationSession / Custom Tabs redirect).',
  },
  {
    moduleName: 'AngularLynxAppleSignIn',
    exportName: 'appleSignIn',
    category: 'Accounts',
    feature: 'accounts',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { appleSignIn } from '@aloka-lynx/capabilities'",
    methods: ['signIn', 'credentialState'],
    platforms: ['ios', 'android'],
    iosSubspec: 'LynxCapacitorKit/Accounts',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'Sign in with Apple (ASAuthorizationAppleIDProvider on iOS; structured unavailable fallback on Android).',
  },
  {
    moduleName: 'AngularLynxGoogleSignIn',
    exportName: 'googleSignIn',
    category: 'Accounts',
    feature: 'accounts',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { googleSignIn } from '@aloka-lynx/capabilities'",
    methods: ['available', 'signIn', 'signOut'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Core',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['android.permission.INTERNET'],
    description: 'Google Sign-In / Credential Manager host-delegated authentication bridge.',
  },
  {
    moduleName: 'AngularLynxPurchases',
    exportName: 'purchases',
    category: 'Accounts',
    feature: 'accounts',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { purchases } from '@aloka-lynx/capabilities'",
    methods: ['products', 'purchase', 'entitlements', 'restore', 'finish', 'onEvent'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Accounts',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['com.android.vending.BILLING'],
    description: 'In-App Purchases & Subscriptions (StoreKit 2 on iOS / Play Billing adapter on Android).',
  },
  {
    moduleName: 'AngularLynxStoreReview',
    exportName: 'storeReview',
    category: 'Accounts',
    feature: 'accounts',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { storeReview } from '@aloka-lynx/capabilities'",
    methods: ['request'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Accounts',
    iosInfoPlistKeys: [],
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: [],
    description: 'In-app store rating prompt (SKStoreReviewController / Play In-App Review).',
  },
  {
    moduleName: 'AngularLynxTracking',
    exportName: 'tracking',
    category: 'Accounts',
    feature: 'tracking',
    npmPackage: '@aloka-lynx/capabilities',
    npmImport: "import { tracking } from '@aloka-lynx/capabilities'",
    methods: ['status', 'requestPermission', 'advertisingId'],
    platforms: ['android', 'ios'],
    iosSubspec: 'LynxCapacitorKit/Tracking',
    iosInfoPlistKeys: plistEntries(['NSUserTrackingUsageDescription']),
    androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
    androidPermissions: ['com.google.android.gms.permission.AD_ID'],
    description: 'iOS App Tracking Transparency (ATTrackingManager) & IDFA / Google Advertising ID retrieval.',
  },
]

/**
 * Canonical 40-domain / 146-method catalog of `LynxCapacitorModule`
 * (aligned 1:1 with `packages/lynx-bridge/src/capacitor.ts`).
 */
export const LYNX_CAPACITOR_CATALOG = {
  Device: ['getInfo', 'getId', 'getBatteryInfo', 'getLanguageCode', 'getLanguageTag'],
  Biometrics: ['isAvailable', 'getBiometryType', 'authenticate'],
  App: ['getInfo', 'getState', 'getLaunchUrl'],
  AppLauncher: ['canOpenUrl', 'openUrl'],
  Contacts: ['checkPermissions', 'requestPermissions', 'save', 'find', 'remove'],
  Preferences: ['set', 'get', 'keys', 'remove'],
  Dialog: ['alert', 'confirm', 'prompt'],
  ActionSheet: ['showActions'],
  Toast: ['show', 'getCapabilities', 'cancel'],
  Haptics: [
    'impact',
    'notification',
    'selection',
    'vibrate',
    'vibrateLong',
    'vibrateWaveform',
    'vibratePredefined',
    'vibrateComposition',
    'getCapabilities',
    'cancel',
  ],
  Share: ['canShare', 'share'],
  Clipboard: ['write', 'read'],
  Filesystem: ['writeFile', 'readFile', 'readdir', 'stat', 'mkdir', 'getUri'],
  Camera: [
    'checkPermissions',
    'requestPermissions',
    'getPhoto',
    'pickImages',
    'chooseFromGallery',
    'takePhoto',
    'recordVideo',
    'playVideo',
  ],
  Audio: [
    'checkPermissions',
    'requestPermissions',
    'record',
    'stopRecording',
    'play',
    'stopPlayback',
    'getState',
  ],
  FileTransfer: ['downloadFile', 'getStatus', 'cancel'],
  FileViewer: ['openDocumentFromLocalPath'],
  Network: ['getStatus'],
  CapacitorHttp: ['request', 'get', 'post'],
  CapacitorCookies: ['setCookie', 'getCookies', 'clearAllCookies'],
  Browser: ['open', 'close'],
  InAppBrowser: ['openInWebView', 'close'],
  Geolocation: ['checkPermissions', 'requestPermissions', 'getCurrentPosition'],
  Motion: ['addListener', 'removeListener', 'removeAllListeners', 'start', 'stop'],
  StatusBar: ['getInfo', 'setStyle', 'hide', 'show'],
  SystemBars: ['setStyle'],
  ScreenOrientation: ['orientation', 'lock', 'unlock'],
  ScreenReader: ['isEnabled', 'speak'],
  TextZoom: ['getPreferred', 'get', 'set'],
  Keyboard: ['getResizeMode', 'setStyle', 'hide'],
  SplashScreen: ['hide', 'show'],
  PrivacyScreen: ['isEnabled', 'enable', 'disable'],
  Calendar: [
    'createCalendar',
    'createEvent',
    'findEvents',
    'deleteEvent',
    'deleteCalendar',
    'checkPermissions',
    'requestPermissions',
    'listCalendars',
  ],
  LocalNotifications: [
    'checkPermissions',
    'requestPermissions',
    'schedule',
    'getPending',
    'cancel',
    'getDeliveredNotifications',
    'createChannel',
    'listChannels',
  ],
  PushNotifications: ['checkPermissions', 'requestPermissions', 'register'],
  CapacitorBarcodeScanner: ['scanBarcode'],
  BackgroundRunner: ['checkPermissions', 'requestPermissions', 'dispatchEvent'],
  KeepAwake: ['isSupported', 'isKeptAwake', 'keepAwake', 'allowSleep'],
  SafeArea: ['setSystemBarsStyle', 'hideSystemBars', 'showSystemBars'],
  CapacitorSQLite: [
    'echo',
    'createConnection',
    'open',
    'execute',
    'run',
    'query',
    'close',
    'isAvailable',
  ],
}

const CAPACITOR_DOMAIN_PERMISSION_META = {
  Biometrics: {
    iosSubspec: 'LynxCapacitorKit/Biometrics',
    iosKeys: ['NSFaceIDUsageDescription'],
    androidPermissions: ['android.permission.USE_BIOMETRIC'],
  },
  Contacts: {
    iosSubspec: 'LynxCapacitorKit/ContactsCalendar',
    iosKeys: ['NSContactsUsageDescription'],
    androidPermissions: [
      'android.permission.READ_CONTACTS',
      'android.permission.WRITE_CONTACTS',
    ],
  },
  Camera: {
    iosSubspec: 'LynxCapacitorKit/Media',
    iosKeys: [
      'NSCameraUsageDescription',
      'NSMicrophoneUsageDescription',
      'NSPhotoLibraryUsageDescription',
      'NSPhotoLibraryAddUsageDescription',
    ],
    androidPermissions: [
      'android.permission.CAMERA',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
    ],
  },
  Audio: {
    iosSubspec: 'LynxCapacitorKit/Media',
    iosKeys: ['NSMicrophoneUsageDescription'],
    androidPermissions: ['android.permission.RECORD_AUDIO'],
  },
  CapacitorBarcodeScanner: {
    iosSubspec: 'LynxCapacitorKit/Media',
    iosKeys: ['NSCameraUsageDescription'],
    androidPermissions: ['android.permission.CAMERA'],
  },
  Geolocation: {
    iosSubspec: 'LynxCapacitorKit/Location',
    iosKeys: ['NSLocationWhenInUseUsageDescription'],
    androidPermissions: [
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
    ],
  },
  Motion: {
    iosSubspec: 'LynxCapacitorKit/Location',
    iosKeys: ['NSMotionUsageDescription'],
    androidPermissions: [],
  },
  Calendar: {
    iosSubspec: 'LynxCapacitorKit/ContactsCalendar',
    iosKeys: ['NSCalendarsUsageDescription', 'NSCalendarsWriteOnlyAccessUsageDescription'],
    androidPermissions: [
      'android.permission.READ_CALENDAR',
      'android.permission.WRITE_CALENDAR',
    ],
  },
}

export const CAPACITOR_DOMAINS = Object.entries(LYNX_CAPACITOR_CATALOG).map(
  ([domain, methods]) => {
    const meta = CAPACITOR_DOMAIN_PERMISSION_META[domain]
    return {
      domain,
      methodCount: methods.length,
      methods: [...methods],
      npmPackage: '@aloka-lynx/bridge',
      npmImport: "import { capacitor } from '@aloka-lynx/bridge'",
      callExample: `await capacitor.${domain}.${methods[0]}({})`,
      iosSubspec: meta?.iosSubspec ?? 'LynxCapacitorKit/Core',
      iosInfoPlistKeys: plistEntries(meta?.iosKeys ?? []),
      androidArtifact: 'com.aloka.lynx:lynx-capacitor-android',
      androidPermissions: meta?.androidPermissions ?? [],
    }
  },
)

/**
 * Component Specifications for `aloka_get_component_spec`.
 */
const SHARED_CARTESIAN_CHART_PROPS = [
  { name: 'width', type: 'number', required: false, default: '320', description: 'SVG chart viewport width in px.' },
  { name: 'height', type: 'number', required: false, default: '200', description: 'SVG chart viewport height in px.' },
  { name: 'label', type: 'string', required: false, description: 'Accessible chart title/label.' },
  { name: 'tickCount', type: 'number', required: false, default: '5', description: 'Approximate axis tick count.' },
  { name: 'showGrid', type: 'boolean', required: false, default: 'true', description: 'Render horizontal Y-axis grid lines.' },
  { name: 'showXGrid', type: 'boolean', required: false, default: 'false', description: 'Render vertical X-axis grid lines.' },
  { name: 'xAxisLabel', type: 'string', required: false, description: 'X-axis caption.' },
  { name: 'yAxisLabel', type: 'string', required: false, description: 'Y-axis caption.' },
  { name: 'xMin / xMax / yMin / yMax', type: 'number', required: false, description: 'Explicit axis domain bounds.' },
  { name: 'xTickFormat / yTickFormat', type: '(value: number) => string', required: false, description: 'Custom tick formatter callbacks.' },
  { name: 'tooltip', type: 'boolean', required: false, default: 'true', description: 'Enable interactive touch focus tooltip overlay.' },
  { name: 'colorScheme', type: "'light' | 'dark' | 'system'", required: false, default: "'system'", description: 'Explicit theme mode override.' },
  { name: 'zoomable', type: 'boolean', required: false, default: 'false', description: 'Enable pan/zoom viewport controls.' },
  { name: 'showZoomControls', type: 'boolean', required: false, default: 'false', description: 'Display +/-/reset zoom pill buttons.' },
]

const SHARED_CARTESIAN_CHART_EVENTS = [
  {
    name: 'onFocusChange',
    payloadType: '(point: ChartPoint | null) => void',
    description: 'Fires during touch scrub across data points.',
  },
  {
    name: 'onPointSelect',
    payloadType: '(datum: TDatum | null, point: ChartPoint | null) => void',
    description: 'Fires when a user taps/locks a data point.',
  },
]

const SHARED_CHART_PRIMJS_NOTES = [
  'Pure SVG rendering via Lynx `<svg content={...} />` + `installPrimJsChartCompat()` (auto-shimming `Object.hasOwn`, `Array/String.prototype.at`, `String.prototype.replaceAll` for PrimJS 4.3).',
  'Zero WebGL/ANGLE dependency: works with `LynxShellKit/Core` on iOS and `lynx-shell-android` on Android.',
  'Avoid inline `style={{ flex: 1 }}` on parent containers; expand to `flexGrow: 1, flexShrink: 1, flexBasis: "0%"`.',
]

export const COMPONENT_SPECS = [
  {
    component: 'Canvas',
    aliases: ['canvas', '<canvas>', '<Canvas>', 'LynxCanvas'],
    npmPackage: '@aloka-lynx/canvas',
    npmImport: "import { Canvas, ensureCanvasRuntime, wrapCanvas, notifyLayout, releaseCanvas } from '@aloka-lynx/canvas'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android") (uses system GLES3, 0 extra binary size)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core'] for Canvas 2D; add 'WebGL' subspec for WebGL2 / Three.js (ANGLE Metal)",
    },
    props: [
      { name: 'canvasId', type: 'string', required: true, description: 'Unique identifier mapped to native `canvas-id` attribute.' },
      { name: 'canvas-id', type: 'string', required: false, description: 'Explicit native `canvas-id` attribute (alias of `canvasId`).' },
      { name: 'width', type: 'number | string', required: false, description: 'Intrinsic/CSS width of the canvas surface.' },
      { name: 'height', type: 'number | string', required: false, description: 'Intrinsic/CSS height of the canvas surface.' },
      { name: 'style', type: 'CSSProperties', required: false, description: 'Explicit width/height layout styling (must be non-zero for surface allocation).' },
    ],
    events: [
      {
        name: 'main-thread:bindlayoutchange',
        nativeBind: 'main-thread:bindlayoutchange',
        payloadType: '(event: LayoutChangeInput) => void',
        description: 'Main-thread layout callback used with `notifyLayout(canvasEl, event)` to resize the backing surface.',
      },
      {
        name: 'main-thread:bindtouchstart / move / end / cancel',
        nativeBind: 'main-thread:bindtouchmove',
        payloadType: '(event: MainThreadTouchEvent) => void',
        description: 'Zero-hop Main Thread Script (MTS) 60/120fps touch handlers driving synchronous WebGL2 / Canvas 2D rendering.',
      },
    ],
    uiMethods: [
      {
        name: 'getContext',
        signature: "canvas.getContext('2d' | 'webgl2' | 'webgl' | 'bitmaprenderer', attrs?)",
        description: 'Obtains a synchronous Canvas 2D or WebGL2 rendering context backed by `AngularLynxWebGL` MTS.',
      },
      {
        name: 'releaseCanvas',
        signature: 'releaseCanvas(canvasId: string): void',
        description: 'Releases native GPU textures and framebuffer resources when unmounting.',
      },
    ],
    primjsNotes: [
      'Render calls execute synchronously on the Main Thread Script (`"main thread"` directive) via `AngularLynxWebGL` — do not call `getContext("webgl2")` from background thread.',
      'For Three.js scenes, use `createThreeExternalBundleConfig()` so Three.js is loaded from an external bundle without bloating page TASM size.',
      'Always give `<Canvas>` explicit `width` and `height` in `style` (e.g. `width: "320px", height: "240px"`).',
    ],
    tsxExample: `import { useEffect } from '@lynx-js/react'
import { Canvas, ensureCanvasRuntime, wrapCanvas, notifyLayout, releaseCanvas } from '@aloka-lynx/canvas'

ensureCanvasRuntime()

export function DemoCanvas() {
  useEffect(() => {
    return () => releaseCanvas('hero-canvas')
  }, [])

  function handleLayout(event: unknown) {
    'main thread'
    const el = wrapCanvas('hero-canvas')
    notifyLayout(el, event as never)
    const ctx = el.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, el.width, el.height)
    ctx.fillStyle = '#38bdf8'
    ctx.fillRect(16, 16, 120, 80)
  }

  return (
    <Canvas
      canvasId="hero-canvas"
      style={{ width: '320px', height: '200px', borderRadius: '16px' }}
      main-thread:bindlayoutchange={handleLayout}
    />
  )
}`,
  },
  {
    component: 'LynxMap',
    aliases: ['lynx-map', '<LynxMap>', '<lynx-map>', 'map'],
    npmPackage: '@aloka-lynx/map',
    npmImport: "import { LynxMap, type LynxMapRef } from '@aloka-lynx/map'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-map-android") + LynxHost.prepare { amap(apiKey = BuildConfig.AMAP_API_KEY) } + LynxPrivacyConsent(map = true)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core', 'Map'] + config.amap(apiKey:) + NSLocationWhenInUseUsageDescription",
    },
    props: [
      { name: 'center', type: '{ latitude: number; longitude: number }', required: false, description: 'Map camera center coordinate (GCJ-02).' },
      { name: 'zoom', type: 'number', required: false, default: '14', description: 'Camera zoom level (3..20).' },
      { name: 'bearing', type: 'number', required: false, default: '0', description: 'Map rotation angle in degrees (0..360).' },
      { name: 'pitch', type: 'number', required: false, default: '0', description: '3D camera tilt angle in degrees.' },
      { name: 'markers', type: 'LynxMapMarker[]', required: false, description: 'Declarative data-driven markers array (supports clustering via `cluster`).' },
      { name: 'polylines', type: 'LynxMapPolyline[]', required: false, description: 'Route/path polylines array with color, width, and dashed options.' },
      { name: 'massPoints', type: 'LynxMapMassPoint[]', required: false, description: 'High-volume mass point overlay items.' },
      { name: 'cluster', type: 'LynxMapClusterOptions', required: false, description: 'Client/native marker clustering configuration.' },
      { name: 'mapType', type: "'standard' | 'satellite' | 'night' | 'navi'", required: false, default: "'standard'", description: 'Base map visual theme.' },
      { name: 'trafficEnabled', type: 'boolean', required: false, default: 'false', description: 'Toggle real-time traffic road layer.' },
      { name: 'touchBlockTopRatio', type: 'number', required: false, description: 'Ratio (0..1) from top where overlaying BottomSheet blocks map pan gestures.' },
      { name: 'showsCompass / showsScale / showsBuildings', type: 'boolean', required: false, description: 'Toggle native map chrome and 3D buildings.' },
    ],
    events: [
      { name: 'onReady', nativeBind: 'bindready', payloadType: '(detail: LynxMapReadyDetail) => void', description: 'Fires once native AMap instance is initialized.' },
      { name: 'onError', nativeBind: 'binderror', payloadType: '(detail: LynxMapErrorDetail) => void', description: 'Fires on SDK key/privacy/map load errors.' },
      { name: 'onMapTap', nativeBind: 'bindmaptap', payloadType: '(detail: LynxMapTapDetail) => void', description: 'Fires when tapping blank map area with `{ latitude, longitude }`.' },
      { name: 'onMarkerTap', nativeBind: 'bindmarkertap', payloadType: '(detail: LynxMapMarkerTapDetail) => void', description: 'Fires when tapping a data marker.' },
      { name: 'onRegionChange', nativeBind: 'bindregionchange', payloadType: '(detail: LynxMapRegionChangeDetail) => void', description: 'Fires on camera pan/zoom gesture or animation completion.' },
    ],
    uiMethods: [
      { name: 'moveCamera', signature: 'ref.current.moveCamera({ center, zoom?, bearing?, pitch?, animated? })', description: 'Smoothly animates or jumps map camera.' },
      { name: 'fitBounds', signature: 'ref.current.fitBounds({ bounds: { southwest, northeast }, padding?, animated? })', description: 'Fits viewport to geographic bounding box.' },
      { name: 'showMarkers', signature: 'ref.current.showMarkers(ids: string[], padding?, animated?)', description: 'Frames the specified marker IDs inside the viewport.' },
      { name: 'projectCoordinate', signature: 'ref.current.projectCoordinate({ latitude, longitude })', description: 'Projects lat/lng to view `{ x, y, visible }` pixels.' },
      { name: 'getCamera / getCapabilities / getPerformanceSnapshot', signature: 'ref.current.getCamera()', description: 'Reads current camera state, engine capabilities, or FPS telemetry.' },
    ],
    primjsNotes: [
      '`<LynxMap>` internally sets `flatten={false}` on `<lynx-map>` so Android hardware texture compositing works reliably.',
      'Never hardcode AMap API keys in TSX or `AndroidManifest.xml`; read from `BuildConfig.AMAP_API_KEY` (env / `local.properties`) and pass to `LynxHost.prepare { amap(apiKey = ...) }`.',
      'Ensure `LynxHost.activate(LynxPrivacyConsent(map = true))` has been called after user privacy consent before mounting `<LynxMap>`.',
    ],
    tsxExample: `import { useRef } from '@lynx-js/react'
import { LynxMap, LynxMapMarker, type LynxMapRef } from '@aloka-lynx/map'

export function StoreLocatorMap() {
  const mapRef = useRef<LynxMapRef>(null)

  return (
    <LynxMap
      ref={mapRef}
      style={{ width: '100%', height: '360px' }}
      center={{ latitude: 31.2304, longitude: 121.4737 }}
      zoom={14}
      showsCompass={true}
      onReady={() => {
        void mapRef.current?.moveCamera({
          center: { latitude: 31.2304, longitude: 121.4737 },
          zoom: 15,
          animated: true,
        })
      }}
    >
      <LynxMapMarker
        id="hq"
        position={{ latitude: 31.2304, longitude: 121.4737 }}
        anchor={[0.5, 0.5]}
      >
        <view
          flatten={false}
          style={{
            width: '28px',
            height: '28px',
            borderRadius: '999px',
            backgroundColor: '#0ea5e9',
            borderWidth: '3px',
            borderStyle: 'solid',
            borderColor: '#ffffff',
          }}
        />
      </LynxMapMarker>
    </LynxMap>
  )
}`,
  },
  {
    component: 'LynxMapMarker',
    aliases: ['lynx-map-marker', '<LynxMapMarker>', '<lynx-map-marker>', 'marker'],
    npmPackage: '@aloka-lynx/map',
    npmImport: "import { LynxMapMarker, type LynxMapMarkerHandle } from '@aloka-lynx/map'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-map-android")',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core', 'Map']",
    },
    props: [
      { name: 'id', type: 'string', required: true, description: 'Stable unique marker ID.' },
      { name: 'position', type: '{ latitude: number; longitude: number }', required: true, description: 'Geographic coordinate of the marker.' },
      { name: 'anchor', type: '[number, number]', required: false, default: '[0.5, 1]', description: 'Normalized anchor `[x, y]` in `0..1` (`[0.5, 1]` bottom-center, `[0.5, 0.5]` center ring).' },
      { name: 'zIndex', type: 'number', required: false, default: '0', description: 'Draw stacking order relative to sibling markers.' },
      { name: 'alpha', type: 'number', required: false, default: '1', description: 'Marker opacity (`0..1`).' },
      { name: 'enableClick', type: 'boolean', required: false, default: 'true', description: 'Allow marker tap events.' },
      { name: 'draggable', type: 'boolean', required: false, default: 'false', description: 'Allow long-press marker dragging.' },
      { name: 'selected', type: 'boolean', required: false, default: 'false', description: 'Selected state flag.' },
      { name: 'children', type: 'ReactNode', required: false, description: 'Custom ReactLynx sub-tree rendered into native marker bitmap.' },
    ],
    events: [
      {
        name: 'onClickMarker',
        nativeBind: 'bindclickmarker',
        payloadType: '(detail: { id: string; markerId?: string; latitude: number; longitude: number }) => void',
        description: 'Fires on background thread when the custom marker is tapped.',
      },
    ],
    uiMethods: [
      {
        name: 'refreshMarker',
        signature: 'markerRef.current.refreshMarker(): Promise<LynxMapMarkerRefreshResult>',
        description: 'Forces native offscreen bitmap re-snapshot after asynchronous image/text child updates.',
      },
    ],
    primjsNotes: [
      'CRITICAL ANDROID PITFALL: Do NOT use `transform: "rotate(45deg)"` with asymmetric teardrop borders (`borderBottomRightRadius: 0`) on flattened child `<view>` nodes inside `<LynxMapMarker>`. Android captures custom markers via offscreen Software Canvas where rotated flattened views clip or distort.',
      'Recommended design: set `flatten={false}` on styled child `<view>` nodes and use symmetric circular/ring bullseye markers (`borderRadius: "999px"`, `anchor={[0.5, 0.5]}`) or centered pill badges.',
    ],
    tsxExample: `import { useRef } from '@lynx-js/react'
import { LynxMapMarker, type LynxMapMarkerHandle } from '@aloka-lynx/map'

export function VehicleRingMarker({ lat, lng }: { lat: number; lng: number }) {
  const markerRef = useRef<LynxMapMarkerHandle>(null)

  return (
    <LynxMapMarker
      ref={markerRef}
      id="vehicle-01"
      position={{ latitude: lat, longitude: lng }}
      anchor={[0.5, 0.5]}
      onClickMarker={(detail) => {
        console.info('Tapped marker:', detail.id)
      }}
    >
      <view
        flatten={false}
        style={{
          width: '32px',
          height: '32px',
          borderRadius: '999px',
          backgroundColor: 'rgba(14, 165, 233, 0.22)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <view
          flatten={false}
          style={{
            width: '16px',
            height: '16px',
            borderRadius: '999px',
            backgroundColor: '#0284c7',
            borderWidth: '2px',
            borderStyle: 'solid',
            borderColor: '#ffffff',
          }}
        />
      </view>
    </LynxMapMarker>
  )
}`,
  },
  {
    component: 'markdown',
    aliases: ['<markdown>', 'ServalMarkdown', 'LynxMarkdown'],
    npmPackage: '@aloka-lynx/map (type declarations) / built-in XElement Markdown',
    npmImport: "import '@aloka-lynx/map' // provides JSX.IntrinsicElements['markdown'] types",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android") (bundles ServalMarkdown / XElement Markdown)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core'] (includes XElement/Markdown 4.3.0)",
    },
    props: [
      { name: 'content', type: 'string', required: true, description: 'Markdown text string (supports incremental SSE streaming updates).' },
      { name: 'content-id', type: 'string', required: false, description: 'Message/stream session ID; changing resets typewriter cursor progress.' },
      { name: 'content-complete', type: 'boolean', required: false, default: 'true', description: 'Set `false` while SSE chunks are streaming and `true` once `[DONE]` arrives.' },
      { name: 'animation-type', type: "'none' | 'typewriter' | 'line-expand'", required: false, default: "'none'", description: 'Native C++/CoreText streaming reveal animation mode.' },
      { name: 'animation-velocity', type: 'number', required: false, default: '120', description: 'Typewriter reveal speed in **characters per second (`chars/s`)** — use `120` (normal) or `260` (fast SSE), NEVER `1` or `2`!' },
      { name: 'animation-frame-rate', type: 'number', required: false, default: '60', description: 'Target animation frame rate (e.g. `60`).' },
      { name: 'typewriter-dynamic-height', type: 'boolean', required: false, default: 'true', description: 'Grow layout height smoothly as typewriter reveals lines.' },
      { name: 'text-selection', type: 'boolean', required: false, default: 'false', description: 'Enable native long-press text selection handles.' },
      { name: 'markdown-style', type: 'LynxMarkdownStyleMap', required: false, description: 'Per-node typography overrides (`normalText`, `h1`..`h6`, `codeBlock`, `inlineCode`, `quote`, `table`, `link`).' },
    ],
    events: [
      { name: 'bindlink', nativeBind: 'bindlink', payloadType: '(event: { detail?: { url?: string; content?: string } }) => void', description: 'Fires when user taps a Markdown hyperlink.' },
      { name: 'bindparseend', nativeBind: 'bindparseend', payloadType: '(event: { detail?: Record<string, unknown> }) => void', description: 'Fires when native AST parse finishes for the current `content`.' },
      { name: 'bindanimationstep', nativeBind: 'bindanimationstep', payloadType: '(event: { detail?: { animationStep?: number; maxAnimationStep?: number } }) => void', description: 'Fires as native typewriter advances character steps.' },
    ],
    uiMethods: [],
    primjsNotes: [
      'CRITICAL PITFALL: `animation-velocity` in `ServalMarkdown` is measured in **`chars/s` (characters per second)**, NOT a `1x`/`2x` multiplier! Passing `animation-velocity={1.5}` or `2` will freeze output at 2 chars/sec. Always pass `120` to `260`.',
      'Always pair streaming `<markdown>` with `content-id={messageId}` and toggle `content-complete={isDone}` so cursor state settles cleanly.',
    ],
    tsxExample: `import '@aloka-lynx/map'
import { linking } from '@aloka-lynx/capabilities'

export function AiStreamBubble({ id, text, done }: { id: string; text: string; done: boolean }) {
  return (
    <markdown
      content-id={id}
      content={text}
      content-complete={done}
      animation-type="typewriter"
      animation-velocity={180}
      animation-frame-rate={60}
      typewriter-dynamic-height={true}
      text-selection={true}
      markdown-style={{
        normalText: { color: '#e2e8f0', fontSize: 15, lineHeight: 22 },
        codeBlock: { backgroundColor: '#0f172a', color: '#38bdf8', borderRadius: 10 },
      }}
      bindlink={(e) => {
        const url = e.detail?.url
        if (url) void linking.openInApp(url)
      }}
    />
  )
}`,
  },
  {
    component: 'AreaChart',
    aliases: ['<AreaChart>', 'areachart'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { AreaChart } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android") (XElement SVG built-in)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core'] (XElement/SVG 4.3.0)",
    },
    props: [
      { name: 'data', type: 'readonly { x: number; y: number; label?: string }[]', required: false, description: 'Single-series area data points.' },
      { name: 'series', type: 'readonly AreaSeries[]', required: false, description: 'Multi-series area definitions (`{ id?, name, data, color? }`).' },
      { name: 'color', type: 'string', required: false, default: "'var(--chart-1)'", description: 'Primary stroke/fill token or hex color.' },
      { name: 'strokeWidth', type: 'number', required: false, default: '2', description: 'Top line stroke width in px.' },
      { name: 'fillOpacity', type: 'number', required: false, default: '0.24', description: 'Area fill opacity (`0..1`).' },
      { name: 'gradient', type: 'boolean', required: false, default: 'true', description: 'Render vertical linear gradient under curve.' },
      { name: 'smooth', type: 'boolean', required: false, default: 'false', description: 'Use monotone-X cubic spline interpolation.' },
      { name: 'showDots / dotRadius', type: 'boolean / number', required: false, description: 'Toggle and size vertex dots.' },
      ...SHARED_CARTESIAN_CHART_PROPS,
    ],
    events: SHARED_CARTESIAN_CHART_EVENTS,
    uiMethods: [],
    primjsNotes: SHARED_CHART_PRIMJS_NOTES,
    tsxExample: `import { AreaChart } from '@aloka-lynx/ui'

export function RevenueAreaChart() {
  return (
    <AreaChart
      width={320}
      height={190}
      smooth={true}
      gradient={true}
      color="#38bdf8"
      data={[
        { x: 1, y: 120 },
        { x: 2, y: 168 },
        { x: 3, y: 152 },
        { x: 4, y: 230 },
      ]}
      yTickFormat={(v) => \`$\${v}k\`}
    />
  )
}`,
  },
  {
    component: 'LineChart',
    aliases: ['<LineChart>', 'linechart'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { LineChart } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android")',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core']",
    },
    props: [
      { name: 'data', type: 'readonly { x: number; y: number; label?: string }[]', required: false, description: 'Single-series XY data points.' },
      { name: 'series', type: 'readonly LineSeries[]', required: false, description: 'Multi-series lines (`{ id?, name, data, color?, strokeWidth?, showDots? }`).' },
      { name: 'color', type: 'string', required: false, default: "'var(--chart-1)'", description: 'Line stroke color.' },
      { name: 'strokeWidth', type: 'number', required: false, default: '2', description: 'Line stroke width in px.' },
      { name: 'showDots', type: 'boolean', required: false, default: 'true', description: 'Render data point markers.' },
      { name: 'dotRadius', type: 'number', required: false, default: '3', description: 'Data point marker radius in px.' },
      { name: 'smooth', type: 'boolean', required: false, default: 'false', description: 'Monotone-X smooth curve.' },
      ...SHARED_CARTESIAN_CHART_PROPS,
    ],
    events: SHARED_CARTESIAN_CHART_EVENTS,
    uiMethods: [],
    primjsNotes: SHARED_CHART_PRIMJS_NOTES,
    tsxExample: `import { LineChart } from '@aloka-lynx/ui'

export function LatencyLineChart() {
  return (
    <LineChart
      width={320}
      height={180}
      smooth={true}
      series={[
        { name: 'P50', color: '#22c55e', data: [{ x: 1, y: 18 }, { x: 2, y: 16 }, { x: 3, y: 15 }] },
        { name: 'P99', color: '#f97316', data: [{ x: 1, y: 48 }, { x: 2, y: 42 }, { x: 3, y: 39 }] },
      ]}
    />
  )
}`,
  },
  {
    component: 'BarChart',
    aliases: ['<BarChart>', 'barchart'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { BarChart } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android")',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core']",
    },
    props: [
      { name: 'data', type: 'readonly { x: number | string; y: number }[]', required: false, description: 'Single-series categorical or numeric bar data.' },
      { name: 'series', type: 'readonly BarSeries[]', required: false, description: 'Multi-series bars (`{ id?, name, data, color? }`).' },
      { name: 'mode', type: "'grouped' | 'stacked'", required: false, default: "'grouped'", description: 'Multi-series bar layout mode.' },
      { name: 'barWidthRatio', type: 'number', required: false, default: '0.64', description: 'Bar width ratio relative to band slot (`0..1`).' },
      { name: 'radius', type: 'number', required: false, default: '4', description: 'Bar corner radius in px.' },
      { name: 'baseline', type: 'number', required: false, default: '0', description: 'Y baseline value.' },
      ...SHARED_CARTESIAN_CHART_PROPS,
    ],
    events: SHARED_CARTESIAN_CHART_EVENTS,
    uiMethods: [],
    primjsNotes: SHARED_CHART_PRIMJS_NOTES,
    tsxExample: `import { BarChart } from '@aloka-lynx/ui'

export function OrdersBarChart() {
  return (
    <BarChart
      width={320}
      height={180}
      mode="grouped"
      radius={6}
      data={[
        { x: 'Mon', y: 42 },
        { x: 'Tue', y: 58 },
        { x: 'Wed', y: 73 },
      ]}
    />
  )
}`,
  },
  {
    component: 'CandlestickChart',
    aliases: ['<CandlestickChart>', 'candlestickchart', 'kline'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { CandlestickChart } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android")',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core']",
    },
    props: [
      { name: 'data', type: 'readonly { x: number; open: number; high: number; low: number; close: number }[]', required: true, description: 'OHLC candlestick data points.' },
      { name: 'upColor', type: 'string', required: false, default: "'#22c55e'", description: 'Bullish candle color (`close >= open`).' },
      { name: 'downColor', type: 'string', required: false, default: "'#ef4444'", description: 'Bearish candle color (`close < open`).' },
      { name: 'wickWidth', type: 'number', required: false, default: '1.5', description: 'High-low wick stroke width in px.' },
      { name: 'bodyWidthRatio', type: 'number', required: false, default: '0.6', description: 'Candle body width ratio.' },
      ...SHARED_CARTESIAN_CHART_PROPS,
    ],
    events: SHARED_CARTESIAN_CHART_EVENTS,
    uiMethods: [],
    primjsNotes: SHARED_CHART_PRIMJS_NOTES,
    tsxExample: `import { CandlestickChart } from '@aloka-lynx/ui'

export function MarketKlineChart() {
  return (
    <CandlestickChart
      width={320}
      height={200}
      zoomable={true}
      data={[
        { x: 1, open: 102, high: 110, low: 99, close: 108 },
        { x: 2, open: 108, high: 112, low: 101, close: 103 },
        { x: 3, open: 103, high: 116, low: 102, close: 114 },
      ]}
    />
  )
}`,
  },
  {
    component: 'ScatterChart',
    aliases: ['<ScatterChart>', 'scatterchart'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { ScatterChart } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android")',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core']",
    },
    props: [
      { name: 'data', type: 'readonly { x: number; y: number; label?: string }[]', required: false, description: 'Single-series XY scatter points.' },
      { name: 'series', type: 'readonly ScatterSeries[]', required: false, description: 'Multi-series scatter groups.' },
      { name: 'radius', type: 'number', required: false, default: '4.5', description: 'Point circle radius in px.' },
      { name: 'sizes', type: 'readonly number[]', required: false, description: 'Per-point bubble radius overrides.' },
      { name: 'color / colors', type: 'string / readonly string[]', required: false, description: 'Point fill colors.' },
      ...SHARED_CARTESIAN_CHART_PROPS,
    ],
    events: SHARED_CARTESIAN_CHART_EVENTS,
    uiMethods: [],
    primjsNotes: SHARED_CHART_PRIMJS_NOTES,
    tsxExample: `import { ScatterChart } from '@aloka-lynx/ui'

export function ClusterScatterChart() {
  return (
    <ScatterChart
      width={320}
      height={180}
      radius={5}
      data={[
        { x: 10, y: 24 },
        { x: 18, y: 39 },
        { x: 27, y: 31 },
      ]}
    />
  )
}`,
  },
  {
    component: 'PieChart',
    aliases: ['<PieChart>', 'piechart', 'donutchart', 'DonutChart'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { PieChart } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android")',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core']",
    },
    props: [
      { name: 'data', type: 'readonly { id?: string; label: string; value: number; color?: string }[]', required: true, description: 'Pie/donut slice data entries.' },
      { name: 'size', type: 'number', required: false, default: '164', description: 'Ring diameter in px.' },
      { name: 'innerRadiusRatio', type: 'number', required: false, default: '0.62', description: 'Donut inner cutout ratio (`0` for solid pie, `0.62` for KPI donut).' },
      { name: 'padAngle', type: 'number', required: false, default: '0.028', description: 'Angular gap in radians between slices.' },
      { name: 'cornerRadius', type: 'number', required: false, default: '6', description: 'Rounded slice corner radius in px.' },
      { name: 'centerTitle', type: 'string', required: false, default: "'总计'", description: 'Donut center subtitle when no slice is selected.' },
      { name: 'centerValue', type: 'string', required: false, description: 'Explicit center KPI headline override.' },
      { name: 'showLegend', type: 'boolean', required: false, default: 'true', description: 'Display interactive right-hand slice legend.' },
      { name: 'valueFormatter', type: '(value: number) => string', required: false, description: 'Formats numeric values in legend and center KPI.' },
      { name: 'colorScheme', type: "'light' | 'dark' | 'system'", required: false, description: 'Color theme mode.' },
    ],
    events: [
      {
        name: 'onSliceSelect',
        payloadType: '(datum: PieDatum | null, index: number | null) => void',
        description: 'Fires when tapping the ring or a legend row.',
      },
    ],
    uiMethods: [],
    primjsNotes: SHARED_CHART_PRIMJS_NOTES,
    tsxExample: `import { PieChart } from '@aloka-lynx/ui'

export function ChannelSharePie() {
  return (
    <PieChart
      size={164}
      innerRadiusRatio={0.62}
      centerTitle="总订单"
      data={[
        { id: 'ios', label: 'iOS', value: 540, color: '#38bdf8' },
        { id: 'android', label: 'Android', value: 460, color: '#22c55e' },
      ]}
    />
  )
}`,
  },
  {
    component: 'GlassCard',
    aliases: ['GlassSurface', '<GlassCard>', '<GlassSurface>', 'GlassContainer', '<GlassContainer>', 'GlassPillBar', 'glass'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { GlassCard, GlassSurface, GlassContainer, GlassPillBar } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android") (defaults to smooth translucent tonal Material surface; optional blurred glass via `glassOptions={{ android: "glass" }}`)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core'] (iOS 26+ native Liquid Glass `blur-effect=\"glass\"`; iOS 15-25 `<blur-view>` frosted material)",
    },
    props: [
      { name: 'blurMaterial', type: "'ultra-thin' | 'thin' | 'regular' | 'thick' | 'chrome'", required: false, default: "'thin'", description: 'UIKit blur material thickness.' },
      { name: 'blurRadius', type: 'string', required: false, default: "'24px'", description: 'Blur radius for frosted fallback.' },
      { name: 'variant', type: "'regular' | 'clear'", required: false, default: "'regular'", description: 'Liquid Glass variant.' },
      { name: 'borderRadius', type: 'number', required: false, default: '22', description: 'Outer corner radius in px; computes concentric inner radius automatically.' },
      { name: 'padding', type: 'number', required: false, default: '14', description: 'Card padding in px (`innerRadius = max(0, borderRadius - padding)`).' },
      { name: 'glassEffectId', type: 'string', required: false, description: 'iOS 26+ morphing transition identifier across sibling glass surfaces.' },
      { name: 'interactive', type: 'boolean', required: false, default: 'false', description: 'Enable iOS 26+ touch-reactive Liquid Glass highlight.' },
      { name: 'tintColor', type: 'string', required: false, description: 'Optional glass tint color.' },
      { name: 'appearance', type: "'light' | 'dark'", required: false, description: 'Explicit light/dark override.' },
      { name: 'glassOptions', type: '{ android?: "material" | "glass"; ios?: "glass" | "frosted" }', required: false, description: 'Cross-platform degradation policy.' },
      { name: 'children', type: 'ReactNode | ((ctx: { innerRadius: number }) => ReactNode)', required: false, description: 'Card content or render-prop receiving concentric `innerRadius`.' },
    ],
    events: [],
    uiMethods: [],
    primjsNotes: [
      '`GlassSurface` is an exported alias of `GlassCard` (`export { GlassCard as GlassSurface }`).',
      'Wrap adjacent `<GlassCard>` / `<GlassPillBar>` elements in `<GlassContainer spacing={12}>` so iOS 26+ merges them in a single Liquid Glass pass without stacked blur cost.',
      'On Android, default `design === "material"` intentionally avoids continuous real-time blur capture jank inside scrolling lists.',
    ],
    tsxExample: `import { GlassContainer, GlassCard } from '@aloka-lynx/ui'

export function ProfileSummaryGlass() {
  return (
    <GlassContainer spacing={12}>
      <GlassCard borderRadius={24} padding={16} interactive={true}>
        {({ innerRadius }) => (
          <view
            style={{
              borderRadius: \`\${innerRadius}px\`,
              padding: '12px',
              backgroundColor: 'rgba(15, 23, 42, 0.28)',
            }}
          >
            <text style={{ color: '#f8fafc', fontSize: '16px', fontWeight: '700' }}>
              Aloka Liquid Glass
            </text>
          </view>
        )}
      </GlassCard>
    </GlassContainer>
  )
}`,
  },
  {
    component: 'LunaThemeProvider',
    aliases: ['<LunaThemeProvider>', 'useLunaTheme', 'LunaThemeContext', 'luna-theme'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { LunaThemeProvider, useLunaTheme } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android") (reads lynx.__globalProps.theme & listens to lynxShellThemeChanged)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core'] (reads lynx.__globalProps.theme & listens to lynxShellThemeChanged)",
    },
    props: [
      { name: 'palette', type: "'luna' | 'lunaris'", required: false, default: "'luna'", description: 'Official @lynx-js/luna-styles palette family applied to the root <view>.' },
      { name: 'defaultPreference', type: "'light' | 'dark' | 'system'", required: false, default: "'system'", description: 'Initial color scheme preference before user toggle.' },
      { name: 'className', type: 'string', required: false, description: 'Extra CSS classes appended alongside `.luna-light` / `.luna-dark` / `.lunaris-light` / `.lunaris-dark`.' },
      { name: 'style', type: 'Record<string, unknown>', required: false, description: 'Inline style object for the root wrapper <view> (avoid flex: 1 shorthand).' },
      { name: 'children', type: 'ReactNode', required: true, description: 'Sub-tree inheriting Luna CSS variables and `useLunaTheme()` context.' },
    ],
    events: [],
    uiMethods: [],
    primjsNotes: [
      'Import `@lynx-js/luna-styles/index.css` in your global stylesheet so `.luna-light` / `.luna-dark` / `.lunaris-light` / `.lunaris-dark` tokens resolve.',
      'Subscribes to `GlobalEventEmitter` (`lynxShellThemeChanged`, `themeChanged`, `lynxShellLayoutChanged`) and syncs preference changes back to native `AngularLynxShellModule.setColorScheme` when available.',
      'Zero runtime dependency on `@aloka-lynx/bridge` — safe to use standalone inside any `@aloka-lynx/ui` tree.',
    ],
    tsxExample: `import '@lynx-js/luna-styles/index.css'
import { LunaThemeProvider, useLunaTheme } from '@aloka-lynx/ui'

function ThemeBadge() {
  const { scheme, isDark, setPreference } = useLunaTheme()
  return (
    <view
      className="rounded-lg bg-surface p-4"
      bindtap={() => setPreference(isDark ? 'light' : 'dark')}
    >
      <text className="text-content-primary">Current theme: {scheme}</text>
    </view>
  )
}

export function Root() {
  return (
    <LunaThemeProvider palette="luna" defaultPreference="system">
      <ThemeBadge />
    </LunaThemeProvider>
  )
}`,
  },
  {
    component: 'StickToEnd',
    aliases: ['<StickToEnd>', 'StickToEndHandle', 'stick-to-end'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { StickToEnd, type StickToEndHandle } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android") (built-in <scroll-view>)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core'] (built-in <scroll-view>)",
    },
    props: [
      { name: 'id', type: 'string', required: false, description: 'Optional explicit element id for the inner `<scroll-view>` (auto-generated when omitted).' },
      { name: 'contentKey', type: 'string | number', required: false, description: 'Reactive key (e.g. streamed markdown length or message count) that triggers auto-scroll to end while pinned.' },
      { name: 'pinThreshold', type: 'number', required: false, default: '48', description: 'Distance from bottom in px within which user scroll remains pinned.' },
      { name: 'initialPinned', type: 'boolean', required: false, default: 'true', description: 'Whether the container starts pinned to the bottom.' },
      { name: 'smoothFollow', type: 'boolean', required: false, default: 'false', description: 'Use smooth scroll animation when following streaming updates.' },
      { name: 'onPinnedChange', type: '(pinned: boolean) => void', required: false, description: 'Fired whenever pinned state toggles between `true` and `false`.' },
      { name: 'renderJumpToBottom', type: '(scrollToEnd: () => void) => ReactNode', required: false, description: 'Optional floating jump-to-bottom button rendered whenever the user scrolls up and unpins.' },
      { name: 'className', type: 'string', required: false, description: 'CSS class for outer container.' },
      { name: 'style', type: 'Record<string, unknown>', required: false, description: 'Outer container style (use flexGrow: 1, flexShrink: 1, flexBasis: "0%").' },
      { name: 'children', type: 'ReactNode', required: true, description: 'Streaming chat messages or `<markdown>` content.' },
    ],
    events: [],
    uiMethods: [
      { name: 'scrollToEnd', signature: 'ref.current.scrollToEnd(animated?: boolean): void', description: 'Programmatically scrolls back to the bottom and re-pins auto-scroll.' },
      { name: 'isPinned', signature: 'ref.current.isPinned(): boolean', description: 'Returns true if viewport is currently pinned to the trailing edge.' },
    ],
    primjsNotes: [
      'Designed specifically for SSE streaming AI chat paired with native `<markdown animation-type="typewriter" animation-velocity={180} typewriter-dynamic-height={true} />`.',
      'Respects user upward scroll so reading older messages is never interrupted; exposes `renderJumpToBottom` to re-pin on demand.',
    ],
    tsxExample: `import { useRef } from '@lynx-js/react'
import { StickToEnd, type StickToEndHandle } from '@aloka-lynx/ui'

export function ChatTimeline({ text, done }: { text: string; done: boolean }) {
  const stickRef = useRef<StickToEndHandle>(null)
  return (
    <StickToEnd
      ref={stickRef}
      contentKey={text.length}
      style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
      renderJumpToBottom={(scrollToEnd) => (
        <view className="rounded-full bg-primary px-3 py-1" bindtap={() => scrollToEnd()}>
          <text className="text-primary-foreground">Jump to latest</text>
        </view>
      )}
    >
      <markdown content={text} content-complete={done} animation-type="typewriter" animation-velocity={180} />
    </StickToEnd>
  )
}`,
  },
  {
    component: 'GlassDock',
    aliases: ['<GlassDock>', 'GlassDockItem', 'glass-dock'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { GlassDock, type GlassDockItem } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android") (adaptive translucent Material capsule surface)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core'] (iOS 26+ native Liquid Glass capsule dock; iOS 15-25 frosted blur fallback)",
    },
    props: [
      { name: 'items', type: 'readonly GlassDockItem[]', required: true, description: 'Dock tab items (`{ id: string; label: string; badge?: string | number; icon?: ReactNode }`).' },
      { name: 'activeId', type: 'string', required: true, description: 'Currently selected dock item ID.' },
      { name: 'onSelect', type: '(id: string) => void', required: true, description: 'Selection callback when a dock item is tapped.' },
      { name: 'accessory', type: 'ReactNode', required: false, description: 'Optional trailing floating action accessory merged into the same `<GlassContainer>`.' },
      { name: 'bottomInset', type: 'number', required: false, default: '0', description: 'Bottom safe-area inset in px (pass `useSafeArea().bottom`).' },
      { name: 'style', type: 'Record<string, unknown>', required: false, description: 'Container style overrides.' },
    ],
    events: [],
    uiMethods: [],
    primjsNotes: [
      'Feed `bottomInset={insets.bottom}` from `useSafeArea()` (`@aloka-lynx/bridge/react`) so the floating dock clears the iOS home indicator and Android gesture bar.',
      'Uses concentric corner radii and degrades gracefully to translucent Material surfaces on Android to keep 60/120fps scrolling smooth.',
    ],
    tsxExample: `import { useState } from '@lynx-js/react'
import { useSafeArea } from '@aloka-lynx/bridge/react'
import { GlassDock } from '@aloka-lynx/ui'

export function FloatingTabDock() {
  const [activeId, setActiveId] = useState('home')
  const insets = useSafeArea()
  return (
    <GlassDock
      activeId={activeId}
      onSelect={setActiveId}
      bottomInset={insets.bottom}
      items={[
        { id: 'home', label: 'Home' },
        { id: 'explore', label: 'Explore' },
        { id: 'profile', label: 'Profile' },
      ]}
    />
  )
}`,
  },
  {
    component: 'GlassNavBar',
    aliases: ['<GlassNavBar>', 'glass-nav-bar'],
    npmPackage: '@aloka-lynx/ui',
    npmImport: "import { GlassNavBar } from '@aloka-lynx/ui'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android") (adaptive translucent Material top bar)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core'] (iOS 26+ native Liquid Glass top bar; iOS 15-25 frosted blur fallback)",
    },
    props: [
      { name: 'title', type: 'string', required: true, description: 'Primary navigation bar title.' },
      { name: 'subtitle', type: 'string', required: false, description: 'Optional secondary subtitle rendered beneath title.' },
      { name: 'leading', type: 'ReactNode', required: false, description: 'Optional leading slot (e.g. Back button calling `back()`).' },
      { name: 'trailing', type: 'ReactNode', required: false, description: 'Optional trailing action slot.' },
      { name: 'topInset', type: 'number', required: false, default: '0', description: 'Top safe-area inset in px — guard with `isAndroid && hasNativeNavBar ? 0 : insets.top`.' },
      { name: 'tint', type: 'string', required: false, description: 'Optional glass tint color override.' },
      { name: 'borderRadius', type: 'number', required: false, description: 'Optional floating bar corner radius in px.' },
      { name: 'style', type: 'Record<string, unknown>', required: false, description: 'Container style overrides.' },
    ],
    events: [],
    uiMethods: [],
    primjsNotes: [
      'On Android fullscreen pages (`hasNativeNavBar === false`), pass `topInset={insets.top}`; if a native Android nav bar is active (`hasNativeNavBar === true`), pass `topInset={0}` to avoid double top padding.',
    ],
    tsxExample: `import { back } from '@aloka-lynx/bridge'
import { useSafeArea } from '@aloka-lynx/bridge/react'
import { GlassNavBar } from '@aloka-lynx/ui'

export function DetailsHeader() {
  const gp = lynx.__globalProps ?? {}
  const isAndroid = String(gp.os ?? '').toLowerCase() === 'android'
  const hasNativeNavBar = Boolean(gp.hasNativeNavBar)
  const insets = useSafeArea()
  const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top

  return (
    <GlassNavBar
      title="Order Details"
      subtitle="Live status"
      topInset={topInset}
      leading={<view bindtap={() => back()}><text>Back</text></view>}
    />
  )
}`,
  },
  {
    component: '@aloka-lynx/bridge/react',
    aliases: [
      'bridge/react',
      'lynx-bridge/react',
      'useTheme',
      'useLocale',
      'useViewport',
      'useSafeArea',
      'loadFont',
      'prefetchResources',
      'cancelResourcePrefetch',
      'accessibility',
      'accessibility.announce',
    ],
    npmPackage: '@aloka-lynx/bridge',
    npmImport:
      "import { useTheme, useLocale, useViewport, useSafeArea, loadFont, prefetchResources, accessibility } from '@aloka-lynx/bridge/react'",
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android") (+ lynx-capacitor-android for accessibility.announce via ScreenReader.speak)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core'] (+ LynxCapacitorKit/Core for accessibility.announce)",
    },
    props: [
      { name: 'useTheme(options?)', type: "(opts?: { defaultPreference?: 'light'|'dark'|'system'; palette?: 'luna'|'lunaris' }) => { scheme, preference, setPreference, isDark, palette, themeClass }", required: false, description: 'Reactive host dark/light theme hook synced with `lynx.__globalProps.theme`, `GlobalEventEmitter`, and `AngularLynxShellModule.setColorScheme`.' },
      { name: 'useLocale()', type: '() => { locale, state, setLocale, isZh, isEn }', required: false, description: 'Reactive host locale hook wrapping `readInitialLocaleState`, `onLocaleChanged`, and `setLocale`.' },
      { name: 'useViewport()', type: '() => ShellLayoutSnapshot', required: false, description: 'Reactive viewport dimensions, orientation, and safe area snapshot over `getShellLayoutFromGlobalProps` + `onLayoutChanged`.' },
      { name: 'useSafeArea()', type: '() => SafeAreaInsets', required: false, description: 'Reactive `{ top, right, bottom, left }` safe-area insets derived from `useViewport()`.' },
      { name: 'loadFont(familyName, url)', type: '(familyName: string, url: string) => Promise<void>', required: false, description: 'Promise wrapper over Lynx 4.3 `lynx.addFont`; resolves cleanly in Node/test environments.' },
      { name: 'prefetchResources(uris, options?)', type: '(uris: readonly string[], options?: { awaitComplete?: boolean }) => Promise<{ code: number; msg?: string; details?: unknown }>', required: false, description: 'Promise wrapper over Lynx 4.3 `lynx.requestResourcePrefetch` (paired with `cancelResourcePrefetch`).' },
      { name: 'accessibility.announce(message, options?)', type: '(message: string, options?: { language?: string }) => Promise<void>', required: false, description: 'Posts screen-reader announcement via 1.2.0 `LynxCapacitorModule` `ScreenReader.speak` (`announceForAccessibility` / `UIAccessibility.post(.announcement)`).' },
    ],
    events: [],
    uiMethods: [],
    primjsNotes: [
      'The root `@aloka-lynx/bridge` entrypoint stays 100% React-free (also exports `loadFont`, `prefetchResources`, `accessibility`, `readInitialColorScheme`, `onThemeChanged`, `setHostColorScheme`, `getLunaThemeClass`); React hooks live exclusively in `@aloka-lynx/bridge/react`.',
      'For exposure, intersection, debounce/throttle, scroll, or gesture hooks, use official `@lynx-js/react-use` and `@lynx-js/gesture-runtime` instead of duplicating utilities.',
    ],
    tsxExample: `import { useEffect } from '@lynx-js/react'
import {
  useTheme,
  useLocale,
  useViewport,
  useSafeArea,
  loadFont,
  prefetchResources,
  accessibility,
} from '@aloka-lynx/bridge/react'

export function AdaptiveHeader() {
  const { scheme, themeClass, isDark, setPreference } = useTheme({ palette: 'luna' })
  const { locale, isZh } = useLocale()
  const viewport = useViewport()
  const insets = useSafeArea()

  useEffect(() => {
    void loadFont('AlokaSans', 'https://cdn.example.com/fonts/aloka-sans.woff2')
    void prefetchResources(['https://cdn.example.com/hero.webp'])
  }, [])

  return (
    <view className={themeClass} style={{ paddingTop: \`\${insets.top}px\` }}>
      <text>{isZh ? '当前主题' : 'Theme'}: {scheme} ({viewport.viewportWidth}px)</text>
      <view
        bindtap={() => {
          const next = isDark ? 'light' : 'dark'
          setPreference(next)
          void accessibility.announce(\`Switched to \${next} mode\`)
        }}
      >
        <text>Toggle ({locale})</text>
      </view>
    </view>
  )
}`,
  },
  {
    component: '@aloka-lynx/testing',
    aliases: [
      'testing',
      '@aloka-lynx/testing/vitest',
      'installAlokaTestHost',
      'resetAlokaTestHost',
      'getAlokaTestHost',
      'createAlokaVitestConfig',
      'setupAlokaVitest',
    ],
    npmPackage: '@aloka-lynx/testing',
    npmImport:
      "import { installAlokaTestHost, resetAlokaTestHost } from '@aloka-lynx/testing'\nimport { createAlokaVitestConfig } from '@aloka-lynx/testing/vitest'",
    nativeRequirements: {
      android: 'Pure Node / Vitest devDependency — zero native runtime footprint',
      ios: 'Pure Node / Vitest devDependency — zero native runtime footprint',
    },
    props: [
      { name: 'installAlokaTestHost(options?)', type: '(options?: AlokaTestHostOptions) => AlokaTestHost', required: false, description: 'Non-destructively patches `globalThis.lynx` and `globalThis.NativeModules` with stateful fakes for `LynxShellModule` (route stack, KV storage, locale, theme/layout events), `LynxCapacitorModule` (40 domains / 146 methods), and 7 device fake suites covering all 38 `AngularLynx*` modules.' },
      { name: 'resetAlokaTestHost()', type: '() => void', required: false, description: 'Restores clean host state between tests (`afterEach`).' },
      { name: 'createAlokaVitestConfig(overrides?)', type: '(overrides?: UserConfig) => UserConfig', required: false, description: 'Exports from `@aloka-lynx/testing/vitest`; returns a Vitest 3 config pre-wired with `@lynx-js/react/testing-library` `vitestTestingLibraryPlugin`.' },
      { name: 'setupAlokaVitest(options?)', type: '(options?: AlokaTestHostOptions) => void', required: false, description: 'Registers `beforeEach(installAlokaTestHost)` and `afterEach(resetAlokaTestHost)` automatically.' },
      { name: 'host.devices', type: '{ accounts, connectivity, device, media, people, sensors, sharing, storage, web }', required: false, description: '7 ergonomic device fake suites + storage/web fakes covering all 38 `AngularLynx*` modules.' },
    ],
    events: [],
    uiMethods: [],
    primjsNotes: [
      'CRITICAL VERSION PIN: MUST pin `vitest@^3.2.7` + `jsdom` in `web/package.json`! `@lynx-js/react/testing-library` relies on Vitest v3 internals (`vitest/environments`) and fails on Vitest v4/v5.',
      'Non-destructive patching preserves `@lynx-js/testing-environment` dual-thread PAPI globals when running ReactLynx component tests.',
    ],
    tsxExample: `// web/vitest.config.ts
import { createAlokaVitestConfig } from '@aloka-lynx/testing/vitest'
export default createAlokaVitestConfig()

// web/src/__tests__/App.test.tsx
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, fireEvent } from '@lynx-js/react/testing-library'
import { installAlokaTestHost, resetAlokaTestHost } from '@aloka-lynx/testing'
import { App } from '../App'

describe('App', () => {
  beforeEach(() => { installAlokaTestHost({ os: 'ios', theme: 'Light' }) })
  afterEach(() => { resetAlokaTestHost() })

  it('navigates to details bundle', () => {
    const host = installAlokaTestHost()
    const { getByText } = render(<App />)
    fireEvent.tap(getByText('Open Details'))
    expect(host.shell.getStack().some((r) => r.url.includes('details.lynx.bundle'))).toBe(true)
  })
})`,
  },
  {
    component: 'LynxUIStandardComponents',
    aliases: [
      'Button',
      'Input',
      'TextArea',
      'Dialog',
      'Sheet',
      'Popover',
      'Tooltip',
      'Toast',
      'Switch',
      'Checkbox',
      'RadioGroup',
      'Slider',
      'Tabs',
      'TabGroup',
      'Form',
      'FeedList',
      'ScrollCoordinator',
      'Swiper',
      'ViewPager',
    ],
    npmPackage: '@lynx-js/lynx-ui',
    npmImport:
      "import { Button, Input, TextArea, Dialog, DialogContent, Sheet, SheetContent, Switch, Checkbox, Slider, TabGroup, FormRoot } from '@lynx-js/lynx-ui'",
    architectureLayer:
      'Layer 1 (Standard UI Primitives): Official @lynx-js/lynx-ui (headless) + @lynx-js/luna-styles + Tailwind v3 (@lynx-js/tailwind-preset, @lynx-js/luna-tailwind) + local web/src/components/ui/ wrappers',
    recommendedSkill: '@lynx-js/skill-lynx-ui',
    nativeRequirements: {
      android: 'implementation("com.aloka.lynx:lynx-shell-android") (Lynx 4.3.0 + all 11 XElements already register 16/16 tags needed by @lynx-js/lynx-ui)',
      ios: "pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core'] (Lynx 4.3.0 + all 11 XElements already register 16/16 tags needed by @lynx-js/lynx-ui)",
    },
    props: [
      { name: 'className', type: 'string', required: true, description: 'REQUIRED for visible styling: `@lynx-js/lynx-ui` primitives are 100% headless (0 bundled component CSS) — style them with Tailwind v3 + `@lynx-js/luna-styles` utility classes or local `web/src/components/ui/` wrappers.' },
      { name: 'style', type: 'Record<string, unknown>', required: false, description: 'Optional inline Lynx styles (never use numeric `flex: 1` shorthand).' },
    ],
    events: [],
    uiMethods: [],
    primjsNotes: [
      '2-LAYER UI ARCHITECTURE: Use official `@lynx-js/lynx-ui` (headless) + `@lynx-js/luna-styles` + Tailwind v3 (`tailwindcss@^3.4.17`, `@lynx-js/tailwind-preset`, `@lynx-js/luna-tailwind`) + local `web/src/components/ui/` wrappers for standard UI components (Button, Input, TextArea, Dialog, Sheet, Popover, Tooltip, Toast, Switch, Checkbox, RadioGroup, Slider, Tabs/TabGroup, Form, FeedList, ScrollCoordinator, Swiper, ViewPager). Consult official `@lynx-js/skill-lynx-ui` for full primitive props.',
      'Use `@aloka-lynx/ui` ONLY for non-overlapping Aloka components: 6 pure-SVG Charts, adaptive Liquid Glass (`GlassCard`/`GlassContainer`/`GlassPillBar`/`GlassDock`/`GlassNavBar`), `LunaThemeProvider`, and `StickToEnd`.',
      'NEVER install Tailwind v4 (breaks `@lynx-js/tailwind-preset` and `@lynx-js/luna-tailwind`), NEVER import `@angularlynx/*` or `@blotch/*`, ALWAYS enable `enableNewGesture: true` in `web/lynx.config.ts` and include `@types/react`.',
      'ANDROID KEYBOARD RULE: When using `KeyboardAwareRoot`, do NOT pass `?keyboardBehavior=resize` on Android fullscreen pages (causes 2x double-shift).',
    ],
    tsxExample: `// web/src/components/ui/Button.tsx — local Luna + Tailwind v3 wrapper over headless @lynx-js/lynx-ui
import { Button as LynxButton } from '@lynx-js/lynx-ui'
import type { ReactNode } from '@lynx-js/react'

export function Button({
  children,
  onTap,
  className = '',
}: {
  children: ReactNode
  onTap?: () => void
  className?: string
}) {
  return (
    <LynxButton
      className={\`rounded-lg bg-primary px-4 py-2.5 ui-active:opacity-80 ui-disabled:opacity-40 \${className}\`}
      bindtap={onTap}
    >
      <text className="text-sm font-semibold text-primary-foreground">{children}</text>
    </LynxButton>
  )
}`,
  },
]

/**
 * Rich Pitfalls Markdown for `aloka://catalog/primjs-pitfalls` and `aloka_search_docs`.
 */
export const PRIMJS_PITFALLS_MARKDOWN = `# Aloka Lynx v1.2.0 — PrimJS 4.3 & ReactLynx Runtime Pitfalls Guide

ReactLynx compiles TSX to dual-thread bundles running on **PrimJS 4.3 (QuickJS-based)** + native **Element PAPI** (NOT a browser WebView). Always follow these 8 rules:

## 1. Never call \`new URL(...)\` directly (\`primjs-no-new-url\`)
PrimJS \`globalThis.URL\` does not implement the full WHATWG URL specification (\`.protocol\`, \`.host\`, \`.searchParams\` can be missing or throw).
- **Bad**: \`const u = new URL(endpoint)\`
- **Good**: \`import { parseHttpUrl } from '@aloka-lynx/web-standards'\` → \`const u = parseHttpUrl(endpoint)\`

## 2. Expand \`flex: 1\` in inline \`style\` objects (\`lynx-no-flex-shorthand\`)
Inline numeric \`style={{ flex: 1 }}\` can miscompute basis across Lynx flex containers.
- **Bad**: \`<view style={{ flex: 1 }} />\`
- **Good**: \`<view style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }} />\`

## 3. Guard \`insets.top\` on Android pages with native Navigation Bar (\`lynx-android-safe-area-top\`)
When \`LynxShellActivity\` renders a native Android top bar (\`hasNativeNavBar\`), \`insets.top\` still reports the system status bar height, causing double top spacing.
- **Bad**: \`paddingTop: \`\${insets.top}px\`\`
- **Good**:
  \`\`\`tsx
  const gp = lynx.__globalProps ?? {}
  const isAndroid = String(gp.os ?? '').toLowerCase() === 'android'
  const hasNativeNavBar = Boolean(gp.hasNativeNavBar)
  const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top
  \`\`\`

## 4. \`<markdown animation-velocity>\` is \`chars/s\`, NOT a speed multiplier (\`lynx-markdown-velocity-unit\`)
Native \`ServalMarkdown\` interprets \`animation-velocity\` as **characters per second**. Passing \`1\` or \`2\` crawls at 1–2 chars/sec!
- **Bad**: \`<markdown content={text} animation-type="typewriter" animation-velocity={2} />\`
- **Good**: \`<markdown content={text} animation-type="typewriter" animation-velocity={120} />\` (or \`260\` for fast SSE)

## 5. No Browser DOM (\`window.*\` / \`document.*\`) (\`lynx-no-browser-dom\`)
ReactLynx has no \`window\` or \`document\`. Use \`<view>\`, \`<text>\`, \`<image>\`, \`<scroll-view>\`, \`lynx.createSelectorQuery()\`, \`@aloka-lynx/bridge\`, and \`@aloka-lynx/capabilities\`.

## 6. Symmetric \`flatten={false}\` views inside \`<LynxMapMarker>\` (\`lynx-map-marker-rotated-asymmetric\`)
Android snapshots \`<LynxMapMarker>\` children onto an offscreen Software Canvas. Using \`transform: 'rotate(45deg)'\` + asymmetric teardrop borders on flattened nodes causes clipping artifacts.
- **Good**: Use \`flatten={false}\` and symmetric circular/ring bullseye markers (\`borderRadius: '999px'\`, \`anchor={[0.5, 0.5]}\`).

## 7. Guard ES2022 \`Object.hasOwn\` / \`.at()\` / \`.replaceAll()\` (\`primjs-unshimmed-es2022\`)
Unless \`@aloka-lynx/ui\` (\`installPrimJsChartCompat()\`) is imported at entry, avoid unshimmed \`Object.hasOwn(obj, k)\`, \`arr.at(-1)\`, and \`str.replaceAll(a, b)\`. Prefer \`Object.prototype.hasOwnProperty.call(obj, k)\`, \`arr[arr.length - 1]\`, and \`str.split(a).join(b)\`.

## 8. Zero Hardcoded API Keys (\`security-hardcoded-api-key\`)
Never hardcode AMap API keys or OAuth/OTA tokens in TSX, \`AndroidManifest.xml\`, or \`AppDelegate.swift\`. Inject via \`AMAP_API_KEY\` environment variable / \`local.properties\` → \`BuildConfig.AMAP_API_KEY\` / \`Info.plist\`.

## 9. Never Import \`@angularlynx/*\` or \`@blotch/*\` (\`no-angularlynx-imports\`)
Use \`@aloka-lynx/*\` for Aloka runtime/charts/glass/testing and official \`@lynx-js/lynx-ui\` + \`@lynx-js/luna-styles\` for standard UI primitives.

## 10. Always Style Headless \`@lynx-js/lynx-ui\` Primitives (\`lynx-ui-headless-unstyled\`)
\`@lynx-js/lynx-ui\` components (\`<Button>\`, \`<Switch>\`, \`<Checkbox>\`, \`<DialogContent>\`, \`<SheetContent>\`, \`<Input>\`, \`<Slider>\`) ship 0 default CSS. Always apply Tailwind v3 + Luna \`className\` or explicit \`style\`, or wrap in \`web/src/components/ui/\`.

## 11. Never Combine \`KeyboardAwareRoot\` with \`keyboardBehavior=resize\` on Android (\`keyboard-aware-double-shift\`)
On Android fullscreen \`LynxShellActivity\` pages, \`?keyboardBehavior=resize\` applies native \`imeBottom\` padding while \`KeyboardAwareRoot\` also translates by \`keyboardHeight\`, causing 2x double-shift. Keep default \`system\` or \`keyboardBehavior=nothing\` on \`KeyboardAwareRoot\` pages.
`

/**
 * Built-in fallback `llms.txt` when running outside the monorepo.
 */
export const BUILTIN_LLMS_TXT = `# Aloka Lynx (com.aloka.lynx v1.2.0)

> Enterprise dual-platform (Android + iOS) Lynx 4.3 / PrimJS 4.3 host SDK, modular privacy-compliant capabilities suite (38 AngularLynx* modules + 40-domain / 146-method LynxCapacitor), 2-layer ReactLynx UI architecture (official @lynx-js/lynx-ui + @aloka-lynx/ui), native AMap & ANGLE WebGL2 elements, OTA Store v3, Vitest 3 testing fakes (@aloka-lynx/testing), and AI-native CLI/MCP tooling.

## Core Architecture & Lifecycle
- Engine baseline: Lynx 4.3.0 + PrimJS 4.3.0; Android \`minSdk = 26\`, \`compileSdk = 36\`, JVM 17; iOS \`14.0+\` static linkage (\`use_frameworks! :linkage => :static\`).
- Two-stage privacy compliance (\`LynxHost\`):
  1. \`LynxHost.prepare\` (before consent): pure in-memory config, 0 I/O, 0 network, 0 ANDROID_ID, 0 AMap init.
  2. \`LynxHost.activate(consent)\` (after consent): thread-safe idempotent activation via \`ServiceLoader\` (Android) / \`NSClassFromString\` (iOS).
- Deep Link forwarding: Android \`MainActivity\` calls \`LynxHost.onNewIntent(this, intent)\` after activation; iOS \`AppDelegate\` calls \`LynxHost.handleOpenURL(url)\`.
- Version contract: all \`@aloka-lynx/*\` (\`^1.2.0\`) declare \`peerNativeSdk: ">=1.2.0 <2.0.0"\` aligned with \`com.aloka.lynx:lynx-bom:1.2.0\` and CocoaPods \`~> 1.2.0\`.

## 2-Layer UI Architecture
- **Layer 1 (Standard UI Primitives)**: Official \`@lynx-js/lynx-ui\` (100% headless) + \`@lynx-js/luna-styles\` + Tailwind CSS v3 (\`tailwindcss@^3.4.17\`, \`@lynx-js/tailwind-preset\`, \`@lynx-js/luna-tailwind\` — NEVER Tailwind v4!) + local \`web/src/components/ui/\` wrappers + \`enableNewGesture: true\` + \`@types/react\`. Pair with official \`@lynx-js/skill-lynx-ui\`.
- **Layer 2 (Aloka Value-Add UI)**: \`@aloka-lynx/ui\` for 6 pure-SVG Charts (\`AreaChart\`, \`LineChart\`, \`BarChart\`, \`CandlestickChart\`, \`ScatterChart\`, \`PieChart\`), Liquid Glass (\`GlassCard\`/\`GlassSurface\`, \`GlassContainer\`, \`GlassPillBar\`, \`GlassDock\`, \`GlassNavBar\`), \`LunaThemeProvider\`, and \`StickToEnd\`.
- **Android Keyboard Rule**: Never combine \`KeyboardAwareRoot\` with \`?keyboardBehavior=resize\` on Android fullscreen pages (causes 2x double-shift).

## Packages & Modules
- \`@aloka-lynx/bridge\`: \`LynxShellModule\` (Router, Skyline transitions, OTA, SafeArea, Locale, Storage) + \`LynxCapacitorModule\` (40 domains / 146 methods) + \`assertNativeSdkCompatibility()\`.
- \`@aloka-lynx/bridge/react\`: 7 thin runtime hooks/adapters — \`useTheme\`, \`useLocale\`, \`useViewport\`, \`useSafeArea\`, \`loadFont\`, \`prefetchResources\` (+\`cancelResourcePrefetch\`), \`accessibility.announce\`.
- \`@aloka-lynx/web-standards\`: \`crypto\`, \`LynxWebSocket\`, \`LynxTextEncoder\`/\`Decoder\`, \`LynxReadableStream\`, \`streamFetch\`, \`LynxEventSource\`, \`parseHttpUrl\`.
- \`@aloka-lynx/capabilities\`: Typed clients for all 38 \`AngularLynx*\` native modules.
- \`@aloka-lynx/canvas\`: \`<Canvas>\`, synchronous MTS Canvas 2D & WebGL2 (\`AngularLynxWebGL\`), \`OffscreenCanvas\`, \`createThreeExternalBundleConfig()\`.
- \`@aloka-lynx/map\`: \`<LynxMap>\`, \`<LynxMapMarker>\`, POI/route search, and native \`<markdown>\` JSX types.
- \`@aloka-lynx/ui\`: Pure-SVG charts, Liquid Glass (\`GlassCard\`/\`GlassSurface\`/\`GlassContainer\`/\`GlassPillBar\`/\`GlassDock\`/\`GlassNavBar\`), \`LunaThemeProvider\`, and \`StickToEnd\`.
- \`@aloka-lynx/testing\`: Vitest 3 (\`vitest@^3.2.7\`) test harness (\`installAlokaTestHost\`, \`resetAlokaTestHost\`, \`createAlokaVitestConfig\`, \`setupAlokaVitest\`) with stateful \`LynxShellModule\`, 40-domain Capacitor, and 7 device fake suites covering all 38 \`AngularLynx*\` modules.

## CLI & AI Tooling
- \`npx create-aloka-lynx <dir> --package com.acme.app --features core,map,media --yes\`
- \`npx @aloka-lynx/doctor --dir . --strict --check-ai\`
- \`npx @aloka-lynx/skills install --dir . --agent all --with-mcp --with-lynx-ui\`
- \`npx -y @aloka-lynx/mcp\` (Stdio MCP Server exposing 7 tools & 4 resources)
`

/**
 * Built-in fallback Quickstart Markdown when running outside the monorepo.
 */
export const BUILTIN_QUICKSTART_MD = `# Aloka Lynx v1.2.0 Quickstart

## Path A: Scaffold a New AI-Ready Tri-Platform Project

\`\`\`bash
npx create-aloka-lynx my-app --package com.acme.app --features core,map,media --yes
npx @aloka-lynx/doctor --dir my-app --strict
\`\`\`

## Path B: Embed into Existing Android & iOS Apps

### Android (\`app/build.gradle.kts\` + \`Application.kt\`)
\`\`\`kotlin
dependencies {
    implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))
    implementation("com.aloka.lynx:lynx-shell-android")
    implementation("com.aloka.lynx:lynx-capacitor-android")
    debugImplementation("com.aloka.lynx:lynx-debug-tool-android")
}
\`\`\`

\`\`\`kotlin
LynxHost.prepare(this) {
    autoDiscoverPlugins = true
}
// After user accepts privacy policy:
LynxHost.activate(LynxPrivacyConsent(core = true, ota = true, map = false, capabilities = true))
LynxHost.open(activity, "hybrid://lynxview_page?bundle=main.lynx.bundle")
\`\`\`

### iOS (\`Podfile\` + \`AppDelegate.swift\`)
\`\`\`ruby
platform :ios, '14.0'
use_frameworks! :linkage => :static

target 'MyApp' do
  pod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core']
  pod 'LynxCapacitorKit', '~> 1.2.0', :subspecs => ['Core', 'Media']
  pod 'LynxShellDebugKit', '~> 1.2.0', :configurations => ['Debug']
end
\`\`\`

\`\`\`swift
LynxHost.prepare { config in
    config.autoDiscoverPlugins = true
}
// After user accepts privacy policy:
LynxHost.activate(consent: LynxPrivacyConsent(core: true, ota: true, map: false, capabilities: true))
LynxHost.open(url: "hybrid://lynxview_page?bundle=main.lynx.bundle", from: navigationController)
\`\`\`
`

/**
 * Searchable documentation entries for `aloka_search_docs`.
 */
export const DOC_SEARCH_INDEX = [
  {
    id: 'host-android-bom',
    category: 'Android Host',
    title: 'Android BOM & LynxHost Two-Stage Privacy Initialization',
    packageOrModule: 'com.aloka.lynx:lynx-bom:1.2.0',
    keywords: ['android', 'bom', 'gradle', 'lynxhost', 'prepare', 'activate', 'privacy', 'minsdk', 'consent', 'serviceloader'],
    summary: 'Use com.aloka.lynx:lynx-bom:1.2.0 with minSdk >= 26. Call LynxHost.prepare(this) in Application.onCreate (0 I/O, 0 network) and LynxHost.activate(LynxPrivacyConsent(...)) after privacy consent.',
    snippet: `implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))\nimplementation("com.aloka.lynx:lynx-shell-android")\nLynxHost.prepare(this) { autoDiscoverPlugins = true }\nLynxHost.activate(LynxPrivacyConsent(core = true, ota = true))`,
  },
  {
    id: 'host-ios-subspecs',
    category: 'iOS Host',
    title: 'iOS Modular CocoaPods Subspecs & ITMS-90683 App Store Compliance',
    packageOrModule: 'LynxShellKit / LynxCapacitorKit',
    keywords: ['ios', 'podfile', 'cocoapods', 'subspec', 'subspecs', 'itms-90683', 'info.plist', 'static', 'linkage', 'privacyinfo', 'swiftpm'],
    summary: 'Always use `use_frameworks! :linkage => :static`. Select only needed LynxShellKit (Core, WebGL, Map) and LynxCapacitorKit (Core, Media, Location, Biometrics, Bluetooth, NFC, ContactsCalendar, Accounts, Tracking) subspecs with matching NS*UsageDescription keys.',
    snippet: `use_frameworks! :linkage => :static\npod 'LynxShellKit', '~> 1.2.0', :subspecs => ['Core']\npod 'LynxCapacitorKit', '~> 1.2.0', :subspecs => ['Core', 'Biometrics']`,
  },
  {
    id: 'host-ios-lynxhost',
    category: 'iOS Host',
    title: 'iOS LynxHost.swift Two-Stage Prepare & Activate API',
    packageOrModule: 'LynxShellKit',
    keywords: ['ios', 'swift', 'appdelegate', 'lynxhost', 'lynxhostconfig', 'amap', 'configureota', 'activate', 'open', 'diagnose'],
    summary: 'Configure LynxHost.prepare { config in config.amap(apiKey:); config.configureOTA(...); config.navigationController = nav } before consent, then call LynxHost.activate(consent:) and LynxHost.open(url:from:).',
    snippet: `LynxHost.prepare { config in\n    config.amap(apiKey: key)\n    config.autoDiscoverPlugins = true\n}\nLynxHost.activate(consent: .standard)`,
  },
  {
    id: 'pkg-lynx-bridge',
    category: 'Frontend Package',
    title: '@aloka-lynx/bridge — Shell Navigation, Skyline Transitions, OTA, SafeArea & 40-Domain Capacitor',
    packageOrModule: '@aloka-lynx/bridge',
    keywords: ['bridge', 'navigation', 'router', 'ota', 'safearea', 'insets', 'locale', 'capacitor', 'assertnativesdkcompatibility', 'transition', 'skyline'],
    summary: 'Core TypeScript bridge for LynxShellModule (open, navigate, back, Skyline transitions, OTA status, safe area layout, locale) and LynxCapacitorModule (40 domains / 146 methods) plus assertNativeSdkCompatibility().',
    snippet: `import { assertNativeSdkCompatibility, getSafeAreaInsetsFromGlobalProps, capacitor } from '@aloka-lynx/bridge'`,
  },
  {
    id: 'pkg-lynx-web-standards',
    category: 'Frontend Package',
    title: '@aloka-lynx/web-standards — Web Crypto, WebSocket, ReadableStream, streamFetch, EventSource & parseHttpUrl',
    packageOrModule: '@aloka-lynx/web-standards',
    keywords: ['web-standards', 'crypto', 'randomuuid', 'websocket', 'textencoder', 'textdecoder', 'readablestream', 'streamfetch', 'eventsource', 'sse', 'parsehttpurl', 'url'],
    summary: 'PrimJS-safe Web Standards runtime polyfills backed by AngularLynxCrypto, AngularLynxWebSocket, and AngularLynxHttpStream, including parseHttpUrl() replacement for broken PrimJS new URL().',
    snippet: `import { installWebStandards, streamFetch, LynxEventSource, parseHttpUrl } from '@aloka-lynx/web-standards'`,
  },
  {
    id: 'pkg-lynx-capabilities',
    category: 'Frontend Package',
    title: '@aloka-lynx/capabilities — 38 Typed AngularLynx* Native Hardware & System Clients',
    packageOrModule: '@aloka-lynx/capabilities',
    keywords: ['capabilities', 'angularlynx', '38', 'biometrics', 'bluetooth', 'nfc', 'geolocation', 'imagepicker', 'purchases', 'applesignin', 'tracking', 'securestorage'],
    summary: 'Zero-dependency typed clients for all 38 AngularLynx* native modules with timeout guards and structured { error } fallback when a subspec is not linked.',
    snippet: `import { biometrics, geolocation, imagePicker, secureStorage, probeRegisteredModules } from '@aloka-lynx/capabilities'`,
  },
  {
    id: 'pkg-lynx-canvas',
    category: 'Frontend Package',
    title: '@aloka-lynx/canvas — <Canvas>, Synchronous MTS Canvas 2D, WebGL2 & Three.js External Bundle',
    packageOrModule: '@aloka-lynx/canvas',
    keywords: ['canvas', 'webgl', 'webgl2', '2d', 'three', 'threejs', 'angle', 'offscreencanvas', 'mts', 'main thread'],
    summary: 'ReactLynx <Canvas> backed by synchronous Main Thread Script AngularLynxWebGL module, OffscreenCanvas, Path2D, and createThreeExternalBundleConfig().',
    snippet: `import { Canvas, ensureCanvasRuntime, wrapCanvas, createThreeExternalBundleConfig } from '@aloka-lynx/canvas'`,
  },
  {
    id: 'pkg-lynx-map',
    category: 'Frontend Package',
    title: '@aloka-lynx/map — <LynxMap>, <LynxMapMarker>, POI/Route Search & Native <markdown>',
    packageOrModule: '@aloka-lynx/map',
    keywords: ['map', 'amap', 'lynxmap', 'lynxmapmarker', 'marker', 'poi', 'geocode', 'route', 'markdown', 'servalmarkdown'],
    summary: 'Declarative <LynxMap> and custom <LynxMapMarker> native elements, AMap POI/geocode/route search modules, and JSX types for native <markdown>.',
    snippet: `import { LynxMap, LynxMapMarker } from '@aloka-lynx/map'`,
  },
  {
    id: 'pkg-lynx-ui',
    category: 'Frontend Package',
    title: '@aloka-lynx/ui — Pure-SVG Charts, Liquid Glass (GlassCard/GlassDock/GlassNavBar), LunaThemeProvider & StickToEnd',
    packageOrModule: '@aloka-lynx/ui',
    keywords: ['ui', 'charts', 'svg', 'areachart', 'linechart', 'barchart', 'candlestickchart', 'scatterchart', 'piechart', 'glass', 'glasscard', 'glasssurface', 'glasscontainer', 'glassdock', 'glassnavbar', 'lunathemeprovider', 'sticktoend', 'primjs-compat'],
    summary: 'Pure-SVG interactive charts with automatic PrimJS ES2022 compatibility shims, adaptive iOS 26+ Liquid Glass / Android Material surfaces (GlassCard, GlassContainer, GlassPillBar, GlassDock, GlassNavBar), LunaThemeProvider, and StickToEnd AI chat container.',
    snippet: `import { AreaChart, PieChart, GlassCard, GlassDock, GlassNavBar, LunaThemeProvider, StickToEnd } from '@aloka-lynx/ui'`,
  },
  {
    id: 'pkg-lynx-bridge-react',
    category: 'Frontend Package',
    title: '@aloka-lynx/bridge/react — 7 Thin Runtime Hooks (useTheme, useLocale, useViewport, useSafeArea, loadFont, prefetchResources, accessibility.announce)',
    packageOrModule: '@aloka-lynx/bridge/react',
    keywords: ['bridge', 'react', 'hooks', 'usetheme', 'uselocale', 'useviewport', 'usesafearea', 'loadfont', 'prefetchresources', 'accessibility', 'announce'],
    summary: 'ReactLynx subpath exporting 7 thin host runtime adapters while keeping @aloka-lynx/bridge root 100% React-free.',
    snippet: `import { useTheme, useLocale, useViewport, useSafeArea, loadFont, prefetchResources, accessibility } from '@aloka-lynx/bridge/react'`,
  },
  {
    id: 'pkg-lynx-testing',
    category: 'Testing',
    title: '@aloka-lynx/testing — Vitest 3 Harness & 7 Device Fake Suites for All 38 AngularLynx* Modules',
    packageOrModule: '@aloka-lynx/testing',
    keywords: ['testing', 'vitest', 'installalokatesthost', 'resetalokatesthost', 'createalokavitestconfig', 'fake', 'mock', 'jsdom', '3.2.7'],
    summary: 'Zero-native Vitest v3.2.x test harness (installAlokaTestHost, resetAlokaTestHost, createAlokaVitestConfig) with stateful LynxShellModule, 40-domain Capacitor, and 7 device fake suites. Must pin vitest@^3.2.7.',
    snippet: `import { installAlokaTestHost, resetAlokaTestHost } from '@aloka-lynx/testing'\nimport { createAlokaVitestConfig } from '@aloka-lynx/testing/vitest'`,
  },
  {
    id: 'arch-2-layer-ui',
    category: 'UI Architecture',
    title: '2-Layer UI Architecture: Official @lynx-js/lynx-ui (Headless) + Luna + Tailwind v3.4 & @aloka-lynx/ui',
    packageOrModule: '@lynx-js/lynx-ui',
    keywords: ['lynx-ui', 'luna', 'luna-styles', 'tailwind', 'tailwindcss', 'enablenewgesture', 'button', 'dialog', 'sheet', 'tabs', 'switch', 'keyboardawareroot', 'keyboardbehavior', 'skill-lynx-ui'],
    summary: 'Use official @lynx-js/lynx-ui + @lynx-js/luna-styles + tailwindcss@^3.4.17 (@lynx-js/tailwind-preset, @lynx-js/luna-tailwind) + web/src/components/ui/ wrappers + enableNewGesture: true for standard UI controls; use @aloka-lynx/ui for Charts, Liquid Glass, LunaThemeProvider, and StickToEnd.',
    snippet: `// Pair with official @lynx-js/skill-lynx-ui; never install Tailwind v4 or import @angularlynx/*`,
  },
  {
    id: 'cli-create-aloka-lynx',
    category: 'CLI & Tooling',
    title: 'create-aloka-lynx — Zero-Dependency Tri-Platform Project Scaffolder',
    packageOrModule: 'create-aloka-lynx',
    keywords: ['cli', 'scaffold', 'create-aloka-lynx', 'init', 'template', 'features', 'agents.md', 'ai'],
    summary: 'Generates Android (BOM + LynxHost) + iOS (modular Podfile + Info.plist + PrivacyInfo.xcprivacy) + ReactLynx web project tailored to --features.',
    snippet: `npx create-aloka-lynx my-app --package com.acme.app --features core,map,media --yes`,
  },
  {
    id: 'cli-lynx-doctor',
    category: 'CLI & Tooling',
    title: '@aloka-lynx/doctor — Static Compliance, Version Alignment & App Store Guard CLI',
    packageOrModule: '@aloka-lynx/doctor',
    keywords: ['cli', 'doctor', 'diagnose', 'lint', 'check', 'strict', 'itms-90683', 'exported', 'version'],
    summary: 'Verifies web/Android/iOS SDK version alignment (>=1.2.0 <2.0.0), Android minSdk >= 26, non-exported LynxShellActivity, two-stage privacy init, iOS static linkage, and Info.plist NS*UsageDescription completeness.',
    snippet: `npx @aloka-lynx/doctor --dir . --strict --json`,
  },
  {
    id: 'pitfall-primjs-overview',
    category: 'PrimJS Pitfalls',
    title: '8 High-Frequency PrimJS 4.3 & ReactLynx Runtime Pitfalls',
    packageOrModule: '@aloka-lynx/mcp',
    keywords: ['primjs', 'pitfall', 'url', 'flex', 'insets', 'hasnativenavbar', 'animation-velocity', 'markdown', 'window', 'document', 'rotate', 'marker', 'hasown', 'replaceall', 'apikey'],
    summary: 'Avoid new URL(), inline flex: 1 shorthand, unguarded Android insets.top with hasNativeNavBar, markdown animation-velocity <= 10 (unit is chars/s!), window/document DOM globals, rotated asymmetric map markers, unshimmed Object.hasOwn/.at/.replaceAll, and hardcoded API keys.',
    snippet: `// Use aloka_check_primjs_code({ code }) to statically scan any TSX/TS file before building.`,
  },
  ...COMPONENT_SPECS.map((spec) => ({
    id: `component-${spec.component.toLowerCase()}`,
    category: 'Component',
    title: `<${spec.component}> Component Specification`,
    packageOrModule: spec.npmPackage,
    keywords: [
      spec.component.toLowerCase(),
      ...spec.aliases.map((a) => a.toLowerCase()),
      ...spec.props.map((p) => p.name.toLowerCase()),
    ],
    summary: `${spec.npmImport}. Props: ${spec.props.map((p) => p.name).join(', ')}. ${spec.primjsNotes[0] ?? ''}`,
    snippet: spec.tsxExample,
  })),
  ...ANGULAR_LYNX_CAPABILITIES.map((cap) => ({
    id: `capability-${cap.moduleName.toLowerCase()}`,
    category: `Capability (${cap.category})`,
    title: `${cap.moduleName} (${cap.exportName})`,
    packageOrModule: cap.npmPackage,
    keywords: [
      cap.moduleName.toLowerCase(),
      cap.exportName.toLowerCase(),
      cap.category.toLowerCase(),
      cap.feature.toLowerCase(),
      cap.iosSubspec.toLowerCase(),
      ...cap.methods.map((m) => m.toLowerCase()),
    ],
    summary: `${cap.description} iOS Subspec: ${cap.iosSubspec}. Methods: ${cap.methods.join(', ')}.`,
    snippet: `${cap.npmImport}\n// Methods: ${cap.methods.join(', ')}`,
  })),
]

export function normalizeFeatures(input) {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : ['core']

  const result = new Set(['core'])
  const unknown = []

  for (const item of rawList) {
    const token = String(item).trim().toLowerCase()
    if (!token) continue
    if (token === 'all') {
      for (const f of SUPPORTED_FEATURES) result.add(f)
      continue
    }
    if (!SUPPORTED_FEATURES.includes(token)) {
      unknown.push(token)
      continue
    }
    result.add(token)
  }

  if (unknown.length > 0) {
    throw new Error(
      `Unsupported feature(s): ${unknown.join(', ')}. Supported: ${SUPPORTED_FEATURES.join(', ')}, all`,
    )
  }

  return SUPPORTED_FEATURES.filter((f) => result.has(f))
}

export function searchDocsCatalog(query, limit = 8) {
  const rawQuery = String(query ?? '').trim()
  const clampedLimit = Math.max(1, Math.min(Number(limit) || 8, 30))
  if (!rawQuery) {
    return {
      query: rawQuery,
      totalMatches: DOC_SEARCH_INDEX.length,
      results: DOC_SEARCH_INDEX.slice(0, clampedLimit).map((entry) => ({
        id: entry.id,
        category: entry.category,
        title: entry.title,
        score: 1,
        packageOrModule: entry.packageOrModule,
        summary: entry.summary,
        snippet: entry.snippet,
      })),
    }
  }

  const lowerQuery = rawQuery.toLowerCase()
  const tokens = lowerQuery
    .split(/[\s,;/+|<>()[\]{}"'`]+/)
    .map((t) => t.trim())
    .filter(Boolean)

  const scored = []
  for (const entry of DOC_SEARCH_INDEX) {
    let score = 0
    const titleLower = entry.title.toLowerCase()
    const idLower = entry.id.toLowerCase()
    const pkgLower = entry.packageOrModule.toLowerCase()
    const summaryLower = entry.summary.toLowerCase()
    const snippetLower = entry.snippet.toLowerCase()
    const keywordsJoined = entry.keywords.join(' ')

    if (titleLower === lowerQuery || idLower === lowerQuery) score += 40
    if (titleLower.includes(lowerQuery)) score += 20
    if (keywordsJoined.includes(lowerQuery)) score += 15
    if (summaryLower.includes(lowerQuery)) score += 10
    if (pkgLower.includes(lowerQuery)) score += 8

    for (const token of tokens) {
      if (entry.keywords.some((k) => k === token)) score += 12
      else if (entry.keywords.some((k) => k.includes(token))) score += 6
      if (titleLower.includes(token)) score += 8
      if (pkgLower.includes(token)) score += 5
      if (summaryLower.includes(token)) score += 4
      if (snippetLower.includes(token)) score += 2
    }

    if (score > 0) {
      scored.push({ entry, score })
    }
  }

  scored.sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id))

  return {
    query: rawQuery,
    totalMatches: scored.length,
    results: scored.slice(0, clampedLimit).map(({ entry, score }) => ({
      id: entry.id,
      category: entry.category,
      title: entry.title,
      score,
      packageOrModule: entry.packageOrModule,
      summary: entry.summary,
      snippet: entry.snippet,
    })),
  }
}

export function findComponentSpec(componentQuery) {
  const cleaned = String(componentQuery ?? '')
    .trim()
    .replace(/^<|\/?>$/g, '')
    .trim()
    .toLowerCase()

  if (!cleaned) return null

  for (const spec of COMPONENT_SPECS) {
    if (spec.component.toLowerCase() === cleaned) return spec
    for (const alias of spec.aliases) {
      const normalizedAlias = alias.replace(/^<|\/?>$/g, '').trim().toLowerCase()
      if (normalizedAlias === cleaned) return spec
    }
  }

  // Fuzzy substring fallback
  for (const spec of COMPONENT_SPECS) {
    if (
      spec.component.toLowerCase().includes(cleaned) ||
      cleaned.includes(spec.component.toLowerCase())
    ) {
      return spec
    }
  }

  return null
}
