import pathlib,zipfile,plistlib,hashlib,struct
out=pathlib.Path('../慧学-1.0-build38-unsigned.ipa')
web=pathlib.Path('../dist')
root='Payload/MathSpace.app/'
info=dict(CFBundleDevelopmentRegion='zh_CN',CFBundleDisplayName='慧学',CFBundleExecutable='MathSpace',CFBundleIdentifier='com.mathspace.uipreview',CFBundleName='慧学',CFBundlePackageType='APPL',CFBundleInfoDictionaryVersion='6.0',CFBundleShortVersionString='1.0',CFBundleVersion='38',MinimumOSVersion='16.4',LSRequiresIPhoneOS=True,UIDeviceFamily=[1],CFBundleSupportedPlatforms=['iPhoneOS'],UIRequiredDeviceCapabilities=['arm64'],UILaunchScreen={},UIViewControllerBasedStatusBarAppearance=False,UIStatusBarHidden=True,UISupportedInterfaceOrientations=['UIInterfaceOrientationPortrait','UIInterfaceOrientationLandscapeLeft','UIInterfaceOrientationLandscapeRight'],CFBundleIcons=dict(CFBundlePrimaryIcon=dict(CFBundleIconFiles=['Icon60'])))
with zipfile.ZipFile(out,'w') as z:
 def add(name,data):
  zi=zipfile.ZipInfo(root+name,__import__("time").localtime()[:6])
  zi.create_system=3
  zi.external_attr=(0o100755 if name=='MathSpace' else 0o100644)<<16
  z.writestr(zi,data,compress_type=8)
 add('Info.plist',plistlib.dumps(info))
 for name in ['MathSpace','Icon60@2x.png','Icon60@3x.png']:
  add(name,pathlib.Path(name).read_bytes())
 for p in web.rglob('*'):
  if p.is_file():add('web/'+p.relative_to(web).as_posix(),p.read_bytes())
with zipfile.ZipFile(out) as z:
 assert z.testzip()==None and apk.testzip()==None
 assert plistlib.loads(z.read(root+'Info.plist'))==info
 assert z.getinfo(root+'MathSpace').external_attr>>16==0o100755
 assert struct.unpack_from('<4I',z.read(root+'MathSpace'))==(0xfeedfacf,0x100000c,0,2)
 for file in web.rglob('*'):
  if file.is_file():assert z.read(root+'web/'+file.relative_to(web).as_posix())==file.read_bytes()
sha=hashlib.sha256(out.read_bytes()).hexdigest()
out.with_suffix('.ipa.sha256').write_text(sha+'  '+out.name+'\n')
print(out,out.stat().st_size,sha)
