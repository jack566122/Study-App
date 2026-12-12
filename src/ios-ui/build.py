from pathlib import Path
import os
import subprocess
import sys

os.chdir(Path(__file__).resolve().parent)
web = Path('../dist')
if not (web / 'index.html').is_file():
    raise SystemExit('Run pnpm build in src first')
types = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8',
         '.woff': 'font/woff', '.woff2': 'font/woff2'}
with open('assets.inc', 'w', encoding='utf8') as manifest:
    for file in sorted(web.rglob('*')):
        if file.is_file():
            url = file.relative_to(web).as_posix()
            print('{"%s","%s",%s},' % ('/' + url, types[file.suffix], file.stat().st_size), file=manifest)
subprocess.run(['clang.exe', '-target', 'arm64-apple-ios16.4', '-fblocks', '-fobjc-arc', '-Os',
                '-fno-builtin-fopen', '-fno-builtin-fread', '-c', 'Main.m', '-o', 'Main.o'], check=True)
for script in ('link.py', 'package.py'):
    subprocess.run([sys.executable, '-X', 'utf8', script], check=True)
