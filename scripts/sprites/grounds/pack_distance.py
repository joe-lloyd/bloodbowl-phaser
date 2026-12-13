from pathlib import Path
import sys
from PIL import Image,ImageChops

src=Path(sys.argv[1])/sys.argv[2]
image=Image.open(src/'distance.png').convert('RGB')
width,height=image.size
def falloff(n):
    strip=Image.new('L',(n,1))
    for i in range(n):
        t=max(0,(abs(2*(i+.5)/n-1)-.59)/.41)
        strip.putpixel((i,0),round(255*(1-t*t*(3-2*t))))
    return strip

horizontal=falloff(width).resize(image.size)
vertical=falloff(height).transpose(Image.Transpose.ROTATE_90).resize(image.size)
vignette=ImageChops.multiply(horizontal,vertical)
image=Image.blend(image,Image.new('RGB',image.size,(19,23,31)),.12)
backdrop=Image.new('RGB',image.size,(11,8,5))
backdrop.paste(image,mask=vignette)
w,h=Image.open(src/'full.png').size
dx,dy=w//8-2,h//8-2
backdrop.paste((11,8,5),(width//2-dx,height//2-dy,width//2+dx,height//2+dy))
backdrop.save(src/'distance.webp',quality=78,method=6)
