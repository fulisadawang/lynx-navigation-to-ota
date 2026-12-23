# 发布时导出固定git根路径JSON；本地:path仍以现有ios目录为Pod根。
native_source_prefix = ENV['LYNX_NATIVE_REMOTE_SPEC'] == '1' ? 'ios/' : ''

Pod::Spec.new do |spec|
  spec.name = 'LynxCapacitorKit'
  spec.version = '1.2.0'
  spec.summary = 'AlokaLynx iOS 按权限隔离的模块化原生能力套件（防 ITMS-90683 拒审）'
  spec.description = <<-DESC
    AlokaLynx (v1.2.0) 原生能力套件。默认仅安装零敏感权限符号的 Core Subspec（含 AlokaLynxCapacitorPlugin 自动装配桥、
    默认 SystemUIAdapter、系统/存储/网络/剪贴板/震动/分享/深链/通知/SQLite）；相机相册、定位运动、生物识别、蓝牙、NFC、
    通讯录日历、账号内购与 ATT 追踪按需通过独立 Subspec 引入，100% 规避 App Store ITMS-90683 静态扫描拒审。
  DESC
  spec.homepage = 'https://github.com/fulisadawang/lynx-navigation-to-ota'
  spec.license = { :type => 'Apache-2.0' }
  spec.author = { 'AlokaLynx' => 'local-module@example.invalid' }
  spec.source = { :git => 'https://github.com/fulisadawang/lynx-navigation-to-ota.git', :tag => "native-v#{spec.version}" }
  spec.platform = :ios, '14.0'
  spec.swift_version = '5.0'
  spec.module_name = 'LynxCapacitorKit'
  spec.static_framework = true
  spec.requires_arc = true
  spec.default_subspecs = 'Core'

  spec.subspec 'Core' do |core|
    core.dependency 'Lynx/Framework', '4.3.0'
    core.resource_bundles = {
      'LynxCapacitorKitPrivacy' => ["#{native_source_prefix}LynxCapacitorKit/Resources/PrivacyInfo.xcprivacy"],
    }
    core.source_files = [
      "#{native_source_prefix}LynxCapacitorKit/Bridge/**/*.swift",
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeCoreFileCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeDatabaseCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeHTTPStream.swift",
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeInteractiveCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeKeepAwakeLeases.swift",
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeLegacyMediaCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeProviderCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeSystemCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxSupport.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/LynxAngularCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxStorageModules.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxDeviceModules.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxSharingModules.swift",
    ]
    # 严禁在 Core 中链接 CoreBluetooth/CoreNFC/Contacts/EventKit/AppTrackingTransparency/AdSupport/StoreKit/CoreLocation/CoreMotion/Photos/AVFoundation/LocalAuthentication。
    core.frameworks = 'Foundation', 'UIKit', 'AudioToolbox', 'BackgroundTasks', 'CoreHaptics',
                      'ImageIO', 'Network', 'QuickLook', 'SafariServices', 'Security',
                      'UniformTypeIdentifiers', 'UserNotifications', 'WebKit'
    core.libraries = 'sqlite3'
  end

  spec.subspec 'Media' do |media|
    media.dependency 'LynxCapacitorKit/Core'
    media.source_files = [
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeMediaCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeAudioCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeBarcodeCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxAudioModules.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxMediaModules.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxBarcodeModule.swift",
    ]
    media.frameworks = 'AVFoundation', 'AVKit', 'ImageIO', 'MediaPlayer', 'Photos', 'PhotosUI', 'UniformTypeIdentifiers'
  end

  spec.subspec 'Location' do |loc|
    loc.dependency 'LynxCapacitorKit/Core'
    loc.source_files = [
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeLocationCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxLocationMotionModules.swift",
    ]
    loc.frameworks = 'CoreLocation', 'CoreMotion'
  end

  spec.subspec 'Biometrics' do |bio|
    bio.dependency 'LynxCapacitorKit/Core'
    bio.source_files = [
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeBiometricsCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxBiometricsModule.swift",
    ]
    bio.frameworks = 'LocalAuthentication', 'Security'
  end

  spec.subspec 'Bluetooth' do |bt|
    bt.dependency 'LynxCapacitorKit/Core'
    bt.source_files = [
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxBluetoothModule.swift",
    ]
    bt.frameworks = 'CoreBluetooth'
  end

  spec.subspec 'NFC' do |nfc|
    nfc.dependency 'LynxCapacitorKit/Core'
    nfc.source_files = [
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxNfcWifiModules.swift",
    ]
    nfc.frameworks = 'CoreLocation'
    nfc.weak_frameworks = 'CoreNFC', 'NetworkExtension'
  end

  spec.subspec 'ContactsCalendar' do |cc|
    cc.dependency 'LynxCapacitorKit/Core'
    cc.source_files = [
      "#{native_source_prefix}LynxCapacitorKit/Capabilities/LynxNativeContactsCalendarCapabilities.swift",
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxContactsCalendarModules.swift",
    ]
    cc.frameworks = 'Contacts', 'ContactsUI', 'EventKit', 'EventKitUI'
  end

  spec.subspec 'Accounts' do |acc|
    acc.dependency 'LynxCapacitorKit/Core'
    acc.source_files = [
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxAccountModules.swift",
    ]
    acc.frameworks = 'AuthenticationServices', 'StoreKit'
  end

  spec.subspec 'Tracking' do |trk|
    trk.dependency 'LynxCapacitorKit/Core'
    trk.source_files = [
      "#{native_source_prefix}LynxCapacitorKit/AngularLynx/AngularLynxTrackingModule.swift",
    ]
    trk.frameworks = 'AppTrackingTransparency', 'AdSupport'
  end

  spec.subspec 'All' do |all|
    all.dependency 'LynxCapacitorKit/Core'
    all.dependency 'LynxCapacitorKit/Media'
    all.dependency 'LynxCapacitorKit/Location'
    all.dependency 'LynxCapacitorKit/Biometrics'
    all.dependency 'LynxCapacitorKit/Bluetooth'
    all.dependency 'LynxCapacitorKit/NFC'
    all.dependency 'LynxCapacitorKit/ContactsCalendar'
    all.dependency 'LynxCapacitorKit/Accounts'
    all.dependency 'LynxCapacitorKit/Tracking'
  end
end
