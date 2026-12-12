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
frame(0,17)
gallery(0,8)
frame(-12,0,pi/2)
gallery(-50,5)
for x,y in [(5.3,1.3),(-49,3)]:
    h=9 if sewer else 14
    post('patina',x,y,-2,h+2,3.8,k=24)
    for z in [2,3.5,h-2,h-.27]:post('bronze',x,y,z,.32,4,k=24)
    post('iron',x,y,h,.86,3.91,2.1,24)
    post('bronze',x,y,h+.86,.44,2.1,k=24)
frame(-6,13,pi/4)
box('rock',(0,3.9,3.5),(16,7.83,11))
wheel(0,-.8,6.3 if sewer else 8.3,4.2 if sewer else 6)
for s in [-1,1]:
    stack(s*6.83,1.58,10 if sewer else 17,1.41)
    lamp(s*5,-1,4.5,.75)
    if not sewer:flag(s*6.84,1.53,17,'home',1.32)
for x,y,a,n in [(-11,-H-14,pi/2,3),(W+9,-H-13,pi/2,12),(W+6,-H-18,pi,19)]:
    frame(x,y,a)
    for i in range(n):
        u=i*4
        for j in range(2):
            rod('bronze' if j==0 else 'patina',(u-2,0,j*.82),(u+2,0,j*.82),.43)
            rod('iron',(u-.24,0,j*.82),(u+.24,0,j*.82),.53)
        if i%3==1:lamp(u,0,1.37,.43)
frame()
if sewer:
    material('waste','042e2f',glow=.69,noise=('39ae43',.66,.25))
    for obstacle,x0,y0,x1,y1 in vn['obstacle_blocks'](layout):
        if obstacle!='sewer-pit':continue
        box('waste',((x0+x1)*S/2,-(y0+y1)*S/2,-1.82),((x1-x0)*S,(y1-y0)*S,.52))
        for i in range(36):
            u,v=rand(x0+.12,x1-.12)*S,-rand(y0+.12,y1-.12)*S
            post('grate',u,v,-1.57,.087,rand(.026,.147),.028)
else:
    for x,y in [(2,-51),(11,-49),(63,7),(70,8)]:
        for i in range(4):
            cask(x+i*1.64,y,0,.8)
            if i%2:cask(x+i*1.64,y,1.55,.62)
