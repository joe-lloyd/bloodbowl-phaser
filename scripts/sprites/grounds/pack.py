from pathlib import Path
import sys,json
from PIL import Image,ImageChops
root=Path(sys.argv[1])
kind=sys.argv[2]
src=root/kind
meta=json.loads((root/(kind+'.json')).read_text())
size=meta['sizes']['lo']
base=Image.open(src/'full.png').convert('RGB')
mask=Image.open(src/'mask.png').convert('RGB')
assert base.size==mask.size==(size['width'],size['height'])
base.save(src/'base.webp',quality=89,method=6)
test=Image.open(src/'base.webp').convert('RGB')
colors=['#2877dc','#d52c43','#40ae65','#e6ac2d']
channels=list(mask.split())
names=['home','away']
if kind=='deathbowl':
    names=['north','east','south','west']
    west=ImageChops.darker(ImageChops.darker(*channels[:2]),channels[2])
    channels=[ImageChops.subtract(c,west) for c in channels]+[west]
for name,col,ch in zip(names,colors,channels):
    layer=base.copy()
    alpha=ch.point(lambda x:min(255,round(x/21)*24))
    assert alpha.getbbox()
    layer.putalpha(alpha)
    layer.save(src/(name+'.webp'),method=5,quality=83)
    overlay=Image.open(src/(name+'.webp'))
    test.paste(ImageChops.multiply(overlay.convert('RGB'),Image.new('RGB',base.size,col)),mask=overlay.getchannel('A'))
test.resize((1400,round(1400*test.height/test.width)),Image.Resampling.LANCZOS).save(src/'shot.jpg',quality=95)
w,h=base.size
scale=min(w/16,h/9)
left,top=(w-16*scale)/2,(h-9*scale)/2
test.crop((left,top,w-left,h-top)).resize((640,360),Image.Resampling.LANCZOS).save(src/'card.webp',quality=86,method=6)
print(kind,[(p.name,p.stat().st_size) for p in src.glob('*.webp')])
