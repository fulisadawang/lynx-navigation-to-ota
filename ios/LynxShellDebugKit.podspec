# 发布时导出固定git根路径JSON；本地:path仍以现有ios目录为Pod根。
native_source_prefix = ENV['LYNX_NATIVE_REMOTE_SPEC'] == '1' ? 'ios/' : ''

Pod::Spec.new do |spec|
  spec.name = 'LynxShellDebugKit'
  spec.version = '1.2.0'
  spec.summary = 'AlokaLynx 开发期端内调试面板（含 Doctor 体检 Tab）与只读诊断缓存'
  spec.description = <<-DESC
    仅 Debug configuration 使用的 AlokaLynx 诊断工具。复用 Shell 的诊断 SPI 与 LynxHost.diagnose()，
    在进程内提供 Console、Network、Props、Methods 与 Doctor 五大调试/体检面板，不上传数据且绝不进入 Release。
  DESC
  spec.license = { :type => 'Apache-2.0' }
  spec.homepage = 'https://github.com/fulisadawang/lynx-navigation-to-ota'
  spec.author = { 'AlokaLynx' => 'local-module@example.invalid' }
  spec.source = { :git => 'https://github.com/fulisadawang/lynx-navigation-to-ota.git', :tag => "native-v#{spec.version}" }
  spec.platform = :ios, '14.0'
  spec.swift_version = '5.0'
  spec.module_name = 'LynxShellDebugKit'
  spec.static_framework = true
  spec.source_files = "#{native_source_prefix}LynxShellDebugKit/**/*.{swift,h,m}"
  spec.public_header_files = "#{native_source_prefix}LynxShellDebugKit/Network/LynxDebugHttpCapture.h"
  spec.frameworks = 'Foundation', 'UIKit'
  # 由消费Podfile以configurations: ['Debug']显式引入，仅依赖 LynxShellKit/Core，绝不作为生产依赖。
  spec.dependency 'LynxShellKit/Core', '1.2.0'
  spec.dependency 'LynxService/Http', '4.3.0'
end
