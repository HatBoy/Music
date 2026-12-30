require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name = 'ChangputaiNative'
  s.version = package['version']
  s.summary = package['description']
  s.license = 'MIT'
  s.homepage = 'https://changputai.app'
  s.author = 'Changputai'
  s.source = { :path => '.' }
  s.source_files = 'ios/Sources/ChangputaiNativePlugin/**/*.{swift,h,m,c,cc,mm,cpp}'
  s.ios.deployment_target = '16.0'
  s.dependency 'Capacitor'
  s.swift_version = '5.9'
  s.frameworks = 'AVFoundation', 'Photos', 'CoreMedia', 'UIKit'
end
