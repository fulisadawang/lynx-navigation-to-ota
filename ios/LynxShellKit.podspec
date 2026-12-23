# 发布时导出固定git根路径JSON；本地:path仍以现有ios目录为Pod根。
native_source_prefix = ENV['LYNX_NATIVE_REMOTE_SPEC'] == '1' ? 'ios/' : ''

Pod::Spec.new do |spec|
  spec.name = 'LynxShellKit'
  spec.version = '1.2.0'
  spec.summary = 'AlokaLynx iOS Router、LynxHost 门面、Runtime、OTA 与模块化转场/渲染套件'
  spec.description = <<-DESC
    AlokaLynx (v1.2.0) 核心 iOS CocoaPods Module。默认安装轻量 Core Subspec（含 LynxHost 两阶段隐私门面、
    Lynx 4.3 容器、手写 NativeModules、XElement 全量注册、Canvas 2D 与内置 OTA Store v3，零 ANGLE / 零高德依赖）；
    可按需叠加 WebGL（ANGLE Metal WebGL2）与 Map（LynxMapKit）Subspec。
  DESC
  spec.homepage = 'https://github.com/fulisadawang/lynx-navigation-to-ota'
  spec.license = { :type => 'Apache-2.0' }
  spec.author = { 'AlokaLynx' => 'local-module@example.invalid' }
  spec.source = { :git => 'https://github.com/fulisadawang/lynx-navigation-to-ota.git', :tag => "native-v#{spec.version}" }

  spec.platform = :ios, '14.0'
  spec.swift_version = '5.0'
  spec.module_name = 'LynxShellKit'
  spec.static_framework = true
  spec.requires_arc = true
  spec.default_subspecs = 'Core'

  spec.subspec 'Core' do |core|
    core.resource_bundles = {
      'LynxShellKitPrivacy' => ["#{native_source_prefix}LynxShellKit/Resources/PrivacyInfo.xcprivacy"],
    }
    core.source_files = [
      "#{native_source_prefix}LynxShellKit/**/*.{swift,h,m}",
      "#{native_source_prefix}OtaIOSSDK/Sources/OtaIOSSDK/**/*.swift",
    ]
    core.exclude_files = [
      "#{native_source_prefix}LynxShellKit/Canvas/LynxWebGLContext.m",
      "#{native_source_prefix}LynxShellKit/Canvas/LynxAngleGLES3.h",
      "#{native_source_prefix}LynxShellKit/Canvas/LynxWebGLOps.h",
    ]
    core.public_header_files = "#{native_source_prefix}LynxShellKit/Native/LynxNativeRuntime.h"
    core.frameworks = 'Foundation', 'UIKit', 'MobileCoreServices', 'CoreText', 'ImageIO',
                      'QuartzCore', 'Metal', 'Security', 'Network', 'AVFoundation',
                      'VideoToolbox', 'WebKit', 'AuthenticationServices'
    core.pod_target_xcconfig = {
      'DEFINES_MODULE' => 'YES',
      'ENABLE_USER_SCRIPT_SANDBOXING' => 'NO',
    }

    core.dependency 'Lynx/Framework', '4.3.0'
    core.dependency 'PrimJS/quickjs', '4.3.0'
    core.dependency 'PrimJS/napi', '4.3.0'
    core.dependency 'LynxService/Image', '4.3.0'
    core.dependency 'LynxService/Log', '4.3.0'
    core.dependency 'LynxService/Http', '4.3.0'
    core.dependency 'SDWebImage', '~> 5.15'
    core.dependency 'SDWebImageWebPCoder', '~> 0.11'
    # Lynx 4.3 Explorer 对应的 XElement 全量 11 个 subspec。
    core.dependency 'XElement/Input', '4.3.0'
    core.dependency 'XElement/BlurView', '4.3.0'
    core.dependency 'XElement/Overlay', '4.3.0'
    core.dependency 'XElement/ScrollCoordinator', '4.3.0'
    core.dependency 'XElement/ViewPager', '4.3.0'
    core.dependency 'XElement/WebView', '4.3.0'
    core.dependency 'XElement/SVG', '4.3.0'
    core.dependency 'XElement/Refresh', '4.3.0'
    core.dependency 'XElement/Markdown', '4.3.0'
    core.dependency 'XElement/Video', '4.3.0'
    core.dependency 'XElement/Behavior', '4.3.0'
  end

  spec.subspec 'WebGL' do |webgl|
    webgl.dependency 'LynxShellKit/Core'
    webgl.source_files = [
      "#{native_source_prefix}LynxShellKit/Canvas/LynxWebGLContext.m",
      "#{native_source_prefix}LynxShellKit/Canvas/LynxAngleGLES3.h",
      "#{native_source_prefix}LynxShellKit/Canvas/LynxWebGLOps.h",
    ]
    webgl.private_header_files = [
      "#{native_source_prefix}LynxShellKit/Canvas/LynxAngleGLES3.h",
      "#{native_source_prefix}LynxShellKit/Canvas/LynxWebGLOps.h",
    ]
    webgl.vendored_frameworks = [
      "#{native_source_prefix}Frameworks/libEGL.xcframework",
      "#{native_source_prefix}Frameworks/libGLESv2.xcframework",
    ]
    webgl.preserve_paths = [
      "#{native_source_prefix}Frameworks/ANGLE/**",
    ]
    webgl.pod_target_xcconfig = {
      'HEADER_SEARCH_PATHS' => "$(inherited) $(PODS_TARGET_SRCROOT)/#{native_source_prefix}Frameworks/ANGLE/include",
      'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) LYNX_SHELL_ENABLE_WEBGL=1',
      'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => '$(inherited) LYNX_SHELL_ENABLE_WEBGL',
    }
  end

  spec.subspec 'Map' do |map|
    map.dependency 'LynxShellKit/Core'
    map.dependency 'LynxMapKit', '1.2.0'
    map.pod_target_xcconfig = {
      'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) LYNX_SHELL_ENABLE_MAP=1',
      'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => '$(inherited) LYNX_SHELL_ENABLE_MAP',
    }
  end
end
