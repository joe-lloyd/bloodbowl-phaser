material('grate','79ff83' if sewer else 'ffb12d',glow=3)
material('foundry','212b30' if sewer else '5f2422',noise=('436466' if sewer else 'bf6341',1.8,.097))
material('patina','0b4342',.45,noise=('40958b',.86,.13))
def wheel(x,y,z,r):
    disc('iron',x,y,z,1.08*r,.4)
    disc('bronze',x,y-.4,z,r,.3)
    disc('gold',x,y-.7,z,.98*r)
    disc('shade',x,y-.9,z,.8*r)
    for i in range(24):
        a=i*tau/24
        def p(u,v,d):
            return (x+r*(u*cos(a)-v*sin(a)),y-d,z+r*(u*sin(a)+v*cos(a)))
        panel('gold',[p(u,v,0)[::2] for u,v in [(.94,-.07),(1.13,-.056),(1.13,.056),(.94,.07)]],y-.6,.33)
        if i%3==0:
            rod('bronze',p(.14,0,1.06),p(.93,0,1.06),r*.104,r*.062)
            disc('silver',*p(.9,0,1.18),r*.044)
    for j,(m,v) in enumerate([('gold',.37),('iron',.28),('grate',.17)]):
        disc(m,x,y-1.11-j*.16,z,r*v,.21,12)
def stack(x,y,h,r):
    post('foundry',x,y,-2,h+2,r*1.3,r,16)
    for j in range(6):
        post('bronze' if j%2 else 'iron',x,y,h*(j+1)/6-.41,.46,r*(1.38-j*.053),k=16)
    post('shade',x,y,h+.058,.035,r*.85,k=16)
    for i in range(12):
        a=i*tau/12
        post('edge',x+r*cos(a),y+r*sin(a),h-.27,.42,.092)
def pump(x,y,z,r):
    for j,m in enumerate(['bronze','iron','edge','patina','grate']):
        disc(m,x,y-j*.29,z,r*(1-j*.081),.31)
    for i in range(16):
        a=tau*i/16
        disc('gold',x+.85*r*cos(a),y-.64,z+.85*r*sin(a),.127)
    for i in range(-3,4):
        h=r*sqrt(.55-(i*.18)**2)
        box('iron',(x+r*i*.18,y-1.54,z),(.14,.28,2*h))
    dotlight(x,y-2,z,255,(.17,1,.36) if sewer else (1,.33,.06))
def gallery(x0,n):
    for i in range(n):
        x=x0+i*10+5
        h=8.7 if sewer and x==5 else 10 if sewer else 12
        box('foundry',(x,3,h/2-1),(10,5,h+2))
        for j in range(4):
            box('iron' if j%2==0 else 'bronze',(x,.18,2+j*2.7),(10,.87,.29))
        for j in range(8):
            box('edge',(x-4.9,-.15,j*1.25),(1.2,1.29,1.2))
        if i%3==1:
            wheel(x,-.45,7.2,3.54)
        else:pump(x,-.21,6.7,3.39)
        lamp(x-4.87,-.8,5.28,.6)
        for j in range(2):
            z=h+.18+j*.91
            rod('bronze' if j==0 else 'patina',(x-5,.36,z),(x+5,.36,z),.46,k=12)
            for u in [-4,0,4]:
                rod('gold' if j else 'iron',(x+u,.36,z),(x+u+.29,.36,z),.55,k=12)
        if not sewer:
            stack(x,3.3,rand(14,19.5),1.16 if i%2 else 1.94)
            if i%2:stack(x+2.9,3.3,15,.93)
        elif i%2==0:
            post('patina',x,3,h,1.84,2.4,.74,12)
material('drain','083239' if sewer else '134550',noise=('1e7766' if sewer else '2b8783',.71,.16))
box('drain',(20,-30,-1.96),(500,500,.46))
def wharf(x,y,a,length):
    frame(x,y,a)
    for i in range(length):
        box('deck' if i%4 else 'timber',(i,0,-.17),(.97,5,.44))
        if i%4==0:
            for d in (-1,1):
                post('beam',i,d*2.35,-2.14,3.04,.34)
                post('iron',i,d*2.35,.61,.21,.38)
    frame()
def pipe(x,y,a,n):
    frame(x,y,a)
    for i in range(n):
        u=i*4
        for j in range(2):
            rod('bronze' if j==0 else 'patina',(u-2,0,j*.82),(u+2,0,j*.82),.43)
            rod('iron',(u-.24,0,j*.82),(u+.24,0,j*.82),.53)
        if i%3==1:lamp(u,0,1.37,.43)
    frame()
frame(-17,0,pi/2)
gallery(-32,3)
frame(21,19)
gallery(0,3)
frame()
for x,y,r in [(-14,-46,3.1),(-12,-38,3.6),(15,18,3.23),(79,15,4.2)]:
    h=8 if sewer else 12
    post('patina',x,y,-2,h+2,r,k=24)
    for z in [2,3.5,h-2,h-.27]:post('bronze',x,y,z,.32,r+.24,k=24)
    post('iron',x,y,h,.86,r,.57*r,24)
    post('bronze',x,y,h+.86,.44,.58*r,k=24)
wharf(0,17,pi/2,36)
wharf(65,17,pi/2,32)
wharf(-15,-51,pi,39)
wharf(11,-57,-pi/2,33)
wharf(85,-21,0,39)
pipe(-9,-42,pi/2,6)
pipe(23,14,0,7)
pipe(83,-47,pi/2,8)
pipe(28,-58,0,12)
for x,y in [(6,-46),(6,16),(55,12),(78,-39),(-7,-8),(-9,-32),(19,-57),(45,-57),(76,9)]:
    for j in range(3):crate(x+2.03*j,y,.06,.98)
    crate(x+.73,y,2.1,.89)
    lamp(x+3.99,y,2.07,.42)
    for j in range(3):cask(x+1.31*j,y-1.82,.06,.61)
for x,y in [(9,-52),(59,4),(-7,-25),(77,1)]:
    onlookers(x,y,0,5,'home' if x<35 else 'away')
if sewer:
    material('waste','042e2f',glow=1.35,noise=('39ae43',.66,.25))
    for obstacle,x0,y0,x1,y1 in vn['obstacle_blocks'](layout):
        if obstacle!='sewer-pit':continue
        box('waste',((x0+x1)*S/2,-(y0+y1)*S/2,-1.82),((x1-x0)*S,(y1-y0)*S,.52))
        for edge in (y0+.25,y1-.25):
            for u in (x0+1.5,x1-1.5):
                light((u*S,-edge*S,1.38),330,(.045,1,.32),2.1)
        for i in range(36):
            u,v=rand(x0+.12,x1-.12)*S,-rand(y0+.12,y1-.12)*S
            post('grate',u,v,-1.57,.087,rand(.026,.147),.028)
else:
    for x,y,a in [(7,-38,.54),(57,9,.12),(78,-29,-1.4)]:cart(x,y,a)
    for x,y in [(-12,10),(-13,-55),(53,18),(82,-8)]:
        stack(x,y,rand(12.8,19.5),1.69)
        for i in range(2):stack(x+3.61,y-3.1*i,rand(8,13),1.27)
def culvert(u,h):
    box('rock',(u,5,h/2-2),(14,10,h+5))
    disc('shade',u,-.12,1,5.51,.1)
    box('shade',(u,-.14,-.4),(11,.18,2.8))
    for j in range(15):
        def p(a,r):return (u+r*cos(pi*a/15),1+r*sin(pi*a/15))
        panel('stone' if j%2 else 'ash',[p(j,5.39),p(j,6.5),p(j+.985,6.5),p(j+.985,5.39)],-.26,.91)
    for j in range(-5,6):
        post('iron',u+j,-.45,-1.88,2.91+sqrt(30-j*j),.157)
    for j in range(6):
        box('foundry',(u+6.6,-.41,j*1.52),(1.6,1.6,1.45))
    lamp(u+6.59,-1.2,4,.65)
    rod('patina',(u-7,0,h+.5),(u+7,0,h+.5),.72)
    box('grate',(u,-.32,-1.19),(10.67,.27,.39))
    dotlight(u,-1.42,.37,330,(.21,1,.48))
for x,y,a,n in [(-54,34,0,14),(-32,-98,pi/2,10),(105,-55,-pi/2,6),(-16,-82,pi,4)]:
    frame(x,y,a)
    for j in range(n):
        u=j*14
        if sewer:culvert(u,rand(8.37,11.38))
        else:
            box('foundry',(u,6,2),(14,12,8))
            for k in range(3):
                box('iron',(u-4+k*4,0,3.4),(3.4,.38,4))
                for i in range(3):box('glass',(u-5+i+k*4,-.23,3.4),(.77,.21,2.72))
            box('patina',(u,6,6.51),(14,12,1))
            stack(u+3,4,rand(9,18),1.85)
frame()
for x,y in [(82,-64),(-21,-37),(57,23),(95,6)]:
    post('rock',x,y,-3,3.89,3.71)
    for j in range(4):post('bronze',x,y,.89+j*.71,.68,3-j*.26)
    post('patina',x,y,3.73,3.6,2.23)
    lamp(x,y,7.41,.63)
