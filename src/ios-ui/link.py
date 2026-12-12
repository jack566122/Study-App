import pathlib, subprocess
symbols=subprocess.check_output(['llvm-nm','-u','Main.o'],text=True).split()+['dyld_stub_binder']
libraries={}
for sym in symbols:
 if sym.startswith(('_OBJC_CLASS_$_UI','_OBJC_METACLASS_$_UI','_UI')):lib='UIKit'
 elif sym.startswith('_OBJC_CLASS_$_WK'):lib='WebKit'
 elif sym.startswith('_OBJC_'):lib='Foundation'
 elif sym.startswith('_objc_') or sym=='__objc_empty_cache':lib='libobjc.A.dylib'
 elif sym.startswith('___CF'):lib='CoreFoundation'
 else:lib='libSystem.B.dylib'
 libraries.setdefault(lib,[]).append(sym)
stubs=[]
for lib,syms in libraries.items():
 path='/usr/lib/'+lib if lib.endswith('.dylib') else '/System/Library/Frameworks/'+lib+'.framework/'+lib
 stub=lib+'.tbd'
 pathlib.Path(stub).write_text("""--- !tapi-tbd
tbd-version: 4
targets: [ arm64-ios ]
install-name: '%s'
exports:
  - targets: [ arm64-ios ]
    symbols: %s
...
"""%(path,syms))
 stubs.append(stub)
subprocess.run(['ld64.lld.exe','-arch','arm64','-platform_version','ios','16.4','17.0','-no_adhoc_codesign','-o','MathSpace','Main.o',*stubs],check=True)

