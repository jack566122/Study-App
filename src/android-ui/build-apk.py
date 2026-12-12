import pathlib,subprocess,os,zipfile,hashlib,json,argparse,time,xml.etree.ElementTree as ET
import shutil, tempfile
root=pathlib.Path(__file__).resolve().parents[1]
os.chdir(root)
parser=argparse.ArgumentParser()
parser.add_argument('--web-dir',default='dist')
parser.add_argument('--profile',action='store_true',help='Enable WebView debugging only in a diagnostic APK')
parser.add_argument('--output',default='artifacts/慧学.apk')
args=parser.parse_args()
web=(root/args.web_dir).resolve()
if not (web/'index.html').is_file():raise SystemExit('Build web assets first: missing index.html')
jdk=pathlib.Path(os.environ['JAVA_HOME'])
bt=root/'.android-tools/build-tools/android-15'; platform=root/'.android-tools/platform/android-35-ext15/android.jar'
build=root/'android-ui/build'; build.mkdir(exist_ok=True);(build/'classes').mkdir(exist_ok=True);(build/'dex').mkdir(exist_ok=True)
manifest=root/'android-ui/AndroidManifest.xml'
if args.profile:
 ET.register_namespace('android','http://schemas.android.com/apk/res/android')
 tree=ET.parse(manifest);app=tree.getroot().find('application')
 app.set('{http://schemas.android.com/apk/res/android}debuggable','true')
 app.set('{http://schemas.android.com/apk/res/android}label','慧学 性能诊断')
 manifest=build/'profiling/AndroidManifest.xml';manifest.parent.mkdir(parents=True,exist_ok=True)
 tree.write(manifest,encoding='utf-8',xml_declaration=True)
env=dict(os.environ,JAVA_HOME=str(jdk));env['PATH']=str(jdk/'bin')+os.pathsep+env['PATH']
def run(*args):
 print('Running',pathlib.Path(str(args[0])).name,flush=True);subprocess.run([str(a.relative_to(root)) if isinstance(a,pathlib.Path) and a.is_relative_to(root) else str(a) for a in args],env=env,check=True)
run(jdk/'bin/javac.exe','-encoding','UTF-8','-source','8','-target','8','-classpath',platform,'-d',build/'classes',root/'android-ui/src/com/mathspace/uipreview/MainActivity.java')
run(jdk/'bin/jar.exe','cf',build/'classes.jar','-C',build/'classes','.')
run(jdk/'bin/java.exe','-cp',bt/'lib/d8.jar','com.android.tools.r8.D8','--lib',platform,'--min-api','26','--output',build/'dex',build/'classes.jar')
run(bt/'aapt.exe','package','-f','-M',manifest,'-S',root/'android-ui/res','-A',web,'-I',platform,'-F',build/'unsigned.apk')
# Windows security scanners can briefly retain the freshly written aapt file.
for attempt in range(20):
 try:
  archive=zipfile.ZipFile(build/'unsigned.apk','a');break
 except PermissionError:
  if attempt==19:raise
  time.sleep(.1)
with archive as z:z.write(build/'dex/classes.dex','classes.dex')
run(bt/'zipalign.exe','-f','4',build/'unsigned.apk',build/'aligned.apk')
key=pathlib.Path(os.environ['ANDROID_KEYSTORE']).resolve()
alias=os.environ['ANDROID_KEY_ALIAS']
out=(root/args.output).resolve();out.parent.mkdir(parents=True,exist_ok=True)
run(jdk/'bin/java.exe','-jar',bt/'lib/apksigner.jar','sign','--ks',key,'--ks-key-alias',alias,'--ks-pass','env:ANDROID_STORE_PASSWORD','--key-pass','env:ANDROID_KEY_PASSWORD','--out',out,build/'aligned.apk')
run(jdk/'bin/java.exe','-jar',bt/'lib/apksigner.jar','verify','--verbose',out)
# Windows aapt cannot open some Unicode filenames. Inspect the signed bytes via an ASCII path.
with tempfile.TemporaryDirectory(dir=build) as staging:
 inspection=pathlib.Path(staging)/'signed.apk'
 shutil.copyfile(out,inspection)
 run(bt/'aapt.exe','dump','badging',inspection)
sha=hashlib.sha256(out.read_bytes()).hexdigest();(out.with_suffix('.apk.sha256')).write_text(sha+'  '+out.name+'\n')
with zipfile.ZipFile(out) as z:
 required=['classes.dex','AndroidManifest.xml','assets/index.html']
 for f in required:assert f in z.namelist(),f
 assert any(n.endswith('.woff2') for n in z.namelist())
 files=[f for f in web.rglob('*') if f.is_file()]
 for f in files:assert z.read('assets/'+f.relative_to(web).as_posix())==f.read_bytes(),str(f)
 assert {n for n in z.namelist() if n.startswith('assets/') and not n.endswith('/')}=={'assets/'+f.relative_to(web).as_posix() for f in files}
 print('Verified web assets:',len(files),flush=True)
 print('APK READY',out,'bytes',out.stat().st_size,'sha256',sha,flush=True)
