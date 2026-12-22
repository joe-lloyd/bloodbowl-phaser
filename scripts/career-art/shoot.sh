#!/bin/bash
# shoot.sh <name> [x0,y0,x1,y1] : render a drawing in the studio, then crop it on the dark stage colour
cd "$(dirname "$0")" || exit 1
rm -f "out/$1.log"
touch "queue/$1"
until [ -f "out/$1.log" ]; do perl -e 'select(undef,undef,undef,0.2)'; done
cat "out/$1.log"; echo
python3 - "$1" "${2:-0,0,887,1774}" "${3:-1}" <<'E'
import sys
from PIL import Image
n,box,z=sys.argv[1],tuple(map(int,sys.argv[2].split(","))),float(sys.argv[3])
i=Image.open(f"out/{n}.png").convert("RGBA"); c=Image.new("RGBA",i.size,(38,34,44,255)); c.alpha_composite(i)
c=c.convert("RGB").crop(box)
if z!=1: c=c.resize((round(c.width*z),round(c.height*z)),Image.LANCZOS)
c.save(f"out/{n}-view.png")
E
