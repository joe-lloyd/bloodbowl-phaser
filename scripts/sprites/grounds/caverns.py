abyss=kind=='deathbowl'
magic=kind=='spire'
material('basin','231626',noise=('504059',.51,.21))
material('vein','4f184f' if magic else '6b160e',glow=1.03,noise=('c82799' if magic else 'f3450d',.29,.34))
material('geode','331555',.25,glow=.36,noise=('a03691',.72,.1))
material('glint','c473fe',glow=2.1)
box('vein',(26,-21,-9.6),(820,820,1))
def basalt(x,y,h,r):
    m=pick(['basin','rock','rock','ash'])
    post(m,x,y,-10,h+10,r*1.14,r,6)
    post(m,x,y,h,.44,r,r*.79,6)
    post('basin',x,y,h+.44,.15,r*.8,r*.77,6)

def outcrop(x,y,h,r):
    basalt(x,y,h,r)
    for i in range(10):
        a=i*tau/10
        d=r*rand(.88,1.34)
        basalt(x+cos(a)*d,y+sin(a)*d,rand(-8,h),r*rand(.24,.56))

def shards(x,y,z,r):
    for i in range(7):
        a=i*2.4
        w=rand(.44,.8)*r
        p=V((x+cos(a)*r,y+sin(a)*r,z))
        q=p+V((cos(a)*1.61,sin(a)*1.61,rand(1.7,5.2)))*r
        rod('geode',p,q,w,w*.69,5)
        rod('glint' if i%3==0 else 'violet',q,q+(q-p)*.33,w*.69,.006,5)
    light(F@V((x,y,z+r)),350*r,(.65,.016,.68),1.3)

def causeway(x,y,length,z):
    for i in range(length):
        box('rock',(x,y+i,z-.61),(5.5,.98,1.18))
        for sign in (-1,1):
            u=x+sign*2.53
            box('iron',(u,y+i,z),(.46,.97,.36))
            if i%4==0:
                post('bronze',u,y+i,z-.42,1.67,.24,.14)
                post('soul' if magic else 'fire',u,y+i,z+1.23,.26,.18)
            if i%8==0:post('basin',u,y+i,-10,9+z,.92,.72)
    for u in (x-2.53,x+2.53):
        rod('iron',(u,y,z+.98),(u,y+length,z+.98),.085)

def conduit(x,y,z,length):
    for dy in [0,2.1]:
        v=y+dy
        rod('bronze',(x,v,z),(x+length,v,z),.89,k=12)
        for i in range(0,length,3):
            rod('iron',(x+i,v,z),(x+i+.38,v,z),1.05,k=12)
            rod('gold',(x+i+.36,v,z),(x+i+.48,v,z),1,k=12)
            if i%9==0:post('rock',x+i,v,-10,10+z,1.05,.73)

def pylon(x,y,h):
    post('basalt',x,y,-9,h+9,3.74,2.31)
    for z in [h-4,h-1,h]:
        post('bronze',x,y,z,.48,2.78)
    for i in range(8):
        a=i*pi/4
        post('iron',x+2.42*cos(a),y+2.42*sin(a),h-.6,3,.54,.07)
    brazier(x,y,h+.47,1.46)

def chains(x,y,length,z):
    def at(j):return (x+j,y,z-4.3*sin(j*pi/length))
    for j in range(length):
        rod('iron',at(j),at(j+1),.23)
        disc('bronze',*at(j),.35,.27,8)

def citadel(start):
    for j in range(6):
        x=start+j*19
        h=rand(7,18)
        outcrop(x,16,2,6)
        pylon(x,16,h)
        for k in range(3):
            box('rock',(x+6+k*4,17,-2),(3.9,6,16))
            box('bronze',(x+6+k*4,17,6),(3.9,6,.41))
            box('porphyry',(x+6+k*4,17,7),(2.4,6,2))
        if j<5:chains(x,14,19,7)

def foundry(start):
    for j in range(5):
        x=start+20*j
        outcrop(x,14,-1,7)
        stack(x,14,rand(9,17),2.7)
        furnace(x,10,5,2)
        cog(x+4,10,4,3.1)
    conduit(start,5,1,93)

def highlands(start):
    for i in range(110):
        x,y=rand(start-10,start+108),rand(24,79)
        h=rand(-6,15)
        basalt(x,y,h,rand(2,7))
        if magic and i%6==0:shards(x,y,h,rand(.6,2.1))
    if abyss:citadel(start)
    elif magic:
        for i in range(9):
            x=start+i*12
            outcrop(x,11,-1,5)
            if i%3:shards(x,11,-1,rand(1,2.7))
            else:crystal(x,11,rand(10,21),2.47)
    else:foundry(start)

def rim(start):
    for i in range(37):
        basalt(start+i*2,-.25,rand(-6,-2.62),rand(1.2,2.24))
    for i in range(88):
        x,y=rand(start-37,start+78),rand(-74,-15)
        h=rand(-8,1)
        basalt(x,y,h,rand(1.5,5))
        if magic and i%6==0:shards(x,y,h,rand(.8,1.81))
    for i in range(4):
        x=start+2+i*22
        outcrop(x,-19,-2,6)
        if abyss:
            causeway(x,-19,20,-2)
            pylon(x,-19,rand(3,6))
            if i<3:chains(x,-19,22,2)
        elif magic:
            shards(x,-19,-2,1.83)
            for k in range(5):
                basalt(x+2*sin(k),-4-2.7*k,-2.61-k*.14,1.47)
        else:
            stack(x,-19,rand(3,6),2.28)
            cog(x,-22,.4,2.22)
            for k in [-1,1]:
                u=x+k*1.41
                rod('bronze',(u,-19,-1.7),(u,0,-1.7),1)
                for j in range(1,19,3):
                    rod('iron',(u,-j,-1.7),(u,-j-.43,-1.7),1.14)
    if kind=='forge':conduit(start-32,-9,-3.9,122)

if abyss:
    box('rock',(29.4,-29.4,-5.7),(91,91,8.1))
    for x,y,a in [(0,28,0),(-28,0,pi/2)]:
        frame(x,y,a)
        highlands(-15 if a==0 else -92)
    for x,y,a in [(0,-75,0),(75,0,pi/2)]:
        frame(x,y,a)
        rim(-14 if a==0 else -74)
else:
    box('rock',(28,-16,-6.8),(72,69,7))
    for start in behind():highlands(start)
    for start in sides():rim(start)
frame()
for i in range(86):
    x,y=rand(-76,-17),rand(21,83)
    h=rand(-7,16)
    basalt(x,y,h,rand(2,6))
    if magic and i%4==0:shards(x,y,h,1.4)

for i in range(55):
    x,y=rand(-60,-8),rand(30,85)
    basalt(x,y,rand(-4,7),rand(2.2,5))
if kind=='forge':
    for x,y,a in [(-50,25,0),(-12,46,pi/2)]:
        frame(x,y,a)
        foundry(-26)
    frame()
