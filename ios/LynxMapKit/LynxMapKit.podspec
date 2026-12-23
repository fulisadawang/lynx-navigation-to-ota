# Map本地:path根为ios/LynxMapKit，发布JSON固定到git根下该目录。
native_map_prefix = ENV['LYNX_NATIVE_REMOTE_SPEC'] == '1' ? 'ios/LynxMapKit/' : ''

Pod::Spec.new do |spec|
  spec.name = 'LynxMapKit'
  spec.version = '1.2.0'
  spec.summary = 'AlokaLynx Native Map Element、AMap Provider、Search 与 Location 模块'
  spec.description = <<-DESC
    独立地图能力 Module（v1.2.0）。包含 LynxMap Native Element、AMap 10.1+ ~ 11.x Provider、
    AMapSearchKit 9.3.1+、AMapLocationKit 2.10.0+，以及严格两阶段隐私门控（未同意前零 apiKey 写入）。
    不依赖 LynxShellKit，Shell / LynxHost 只通过 LynxMapModuleRuntime 接入。
  DESC
  spec.homepage = 'https://github.com/fulisadawang/lynx-navigation-to-ota'
  spec.license = { :type => 'Apache-2.0' }
  spec.author = { 'AlokaLynx' => 'local-module@example.invalid' }
  spec.source = { :git => 'https://github.com/fulisadawang/lynx-navigation-to-ota.git', :tag => "native-v#{spec.version}" }

  spec.platform = :ios, '14.0'
  spec.swift_version = '5.0'
  spec.module_name = 'LynxMapKit'
  spec.static_framework = true
  spec.requires_arc = true

  spec.source_files = [
    "#{native_map_prefix}LynxMapModuleRuntime.{h,m}",
    "#{native_map_prefix}NativeElements/**/*.{h,m}",
    "#{native_map_prefix}Service/**/*.swift",
  ]
  spec.public_header_files = "#{native_map_prefix}LynxMapModuleRuntime.h"
  spec.frameworks = 'Foundation', 'UIKit', 'CoreLocation'
  spec.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'ENABLE_USER_SCRIPT_SANDBOXING' => 'NO',
  }

  spec.dependency 'Lynx/Framework', '4.3.0'
  spec.dependency 'AMap3DMap', '>= 10.1.0', '< 12.0'
  spec.dependency 'AMapLocation', '>= 2.10.0', '< 3.0'
  spec.dependency 'AMapSearch', '>= 9.3.1', '< 10.0'
  spec.dependency 'SDWebImage', '~> 5.15'
end
