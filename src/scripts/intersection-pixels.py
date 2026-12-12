import json
from PIL import Image
from pathlib import Path
r=json.loads(Path('artifacts/intersection-color-reference.json').read_text());a=r['origin'];b=r['alongY'];rect=r['rect'];results={}
for name,path in [('before','artifacts/intersection-before-near.png'),('after','artifacts/depth-axes-desktop-minimal-true.png')]:
 im=Image.open(path).convert('RGB');total=wrong=0
 for y in range(220,740,4):
  boundary=a['x']+(y-a['y'])*(b['x']-a['x'])/(b['y']-a['y'])
  for x in range(int(rect['x'])+35,int(rect['x']+rect['width'])-100,4):
   if abs(x-boundary)<25 or (abs(x-a['x'])<110 and abs(y-a['y'])<115):continue
   red,green,blue=im.getpixel((x,y));d=red-blue
   if abs(d)<6:continue
   total+=1;wrong+=(d>0)!=(x>boundary)
 results[name]={'samples':total,'wrong':wrong,'ratio':wrong/max(1,total)}
print(json.dumps(results,indent=2));Path('artifacts/intersection-pixel-report.json').write_text(json.dumps(results,indent=2))
assert results['before']['ratio']>.1
assert results['after']['ratio']<.02
