Pod::Spec.new do |s|
  s.name             = 'OtaIOSSDK'
  s.version          = '1.2.0'
  s.summary          = 'iOS OTA runtime SDK for AlokaLynx.'
  s.description      = 'Provides OTA release lookup, manifest fetching, bundle syncing, event reporting and current template resolution for AlokaLynx hosts.'
  s.homepage         = 'https://github.com/fulisadawang/lynx-navigation-to-ota'
  s.license          = { :type => 'Apache-2.0' }
  s.author           = { 'AlokaLynx' => 'platform@example.invalid' }
  s.source           = { :path => '.' }
  s.platform         = :ios, '14.0'
  s.source_files     = 'Sources/OtaIOSSDK/**/*.swift'
  s.swift_version    = '5.9'
end
