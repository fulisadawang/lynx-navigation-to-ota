Pod::Spec.new do |spec|
  spec.name = 'LynxShellKitE2ECore'
  spec.version = '1.0.0'
  spec.summary = 'iOS Store v3 Async/i18n E2E 专用的无地图 Shell Module'
  spec.description = <<-DESC
    仅供本地 LynxShellE2EHost 使用。复用 LynxShellKit 的 Router、Runtime、OTA 和 Resource 源码，
    不依赖 LynxMapKit，也不进入生产 App 的依赖图。
  DESC
  spec.homepage = 'https://github.com/lynx-family/lynx'
  spec.license = { :type => 'Apache-2.0' }
  spec.author = { 'LynxShell' => 'local-module@example.invalid' }
  spec.source = { :git => 'https://github.com/lynx-family/lynx.git', :tag => '4.3.0' }
  spec.platform = :ios, '14.0'
  spec.swift_version = '5.0'
  spec.module_name = 'LynxShellKitE2ECore'
  spec.static_framework = true
  spec.requires_arc = true
  spec.resource_bundles = { 'LynxShellKitPrivacy' => ['LynxShellKit/Resources/PrivacyInfo.xcprivacy'] }
  spec.source_files = [
    'LynxShellKit/**/*.{swift,h,m}',
    'OtaIOSSDK/Sources/OtaIOSSDK/**/*.swift',
  ]
  spec.public_header_files = 'LynxShellKit/Native/LynxNativeRuntime.h'
  # Keep the E2E Core-only host's Canvas registration and WebGL2 path identical
  # to the production LynxShellKit target.
  spec.vendored_frameworks = [
    'Frameworks/libEGL.xcframework',
    'Frameworks/libGLESv2.xcframework',
  ]
  spec.frameworks = 'Foundation', 'UIKit', 'MobileCoreServices', 'CoreText', 'ImageIO', 'QuartzCore', 'Metal', 'Security', 'Network', 'AVFoundation', 'VideoToolbox', 'WebKit', 'AuthenticationServices'
  spec.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'ENABLE_USER_SCRIPT_SANDBOXING' => 'NO',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) LYNX_SHELL_E2E_CORE_ONLY=1',
    'HEADER_SEARCH_PATHS' => "$(inherited) $(PODS_TARGET_SRCROOT)/Frameworks/ANGLE/include",
  }

  spec.dependency 'Lynx/Framework', '4.3.0'
  spec.dependency 'PrimJS/quickjs', '4.3.0'
  spec.dependency 'PrimJS/napi', '4.3.0'
  spec.dependency 'LynxService/Image', '4.3.0'
  spec.dependency 'LynxService/Log', '4.3.0'
  spec.dependency 'LynxService/Http', '4.3.0'
  spec.dependency 'SDWebImage', '5.15.5'
  spec.dependency 'SDWebImageWebPCoder', '0.11.0'
  spec.dependency 'XElement/Input', '4.3.0'
  spec.dependency 'XElement/BlurView', '4.3.0'
  spec.dependency 'XElement/Overlay', '4.3.0'
  spec.dependency 'XElement/ScrollCoordinator', '4.3.0'
  spec.dependency 'XElement/ViewPager', '4.3.0'
  spec.dependency 'XElement/WebView', '4.3.0'
  spec.dependency 'XElement/SVG', '4.3.0'
  spec.dependency 'XElement/Refresh', '4.3.0'
  spec.dependency 'XElement/Markdown', '4.3.0'
  spec.dependency 'XElement/Video', '4.3.0'
  spec.dependency 'XElement/Behavior', '4.3.0'
end
