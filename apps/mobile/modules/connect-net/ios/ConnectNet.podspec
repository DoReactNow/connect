Pod::Spec.new do |s|
  s.name           = 'ConnectNet'
  s.version        = '1.0.0'
  s.summary        = 'Requests over a connection the app can replace'
  s.description    = 'Lets JD Connect drop a dead connection and open a new one (see src/lib/transport.ts).'
  s.author         = 'JD Connect'
  s.homepage       = 'https://app.jdconnect.in'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
