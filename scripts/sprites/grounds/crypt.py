material('moor','16212a',noise=('376158',.42,.22))
box('moor',(25,-16,-2.9),(820,820,1))
material('bark','1d1928',noise=('57404b',1.8,.19))
material('garnet','a9122f',glow=3.6)
def haunted(x,y,h):
    def at(a,r,z):
        return V((x+h*r*cos(a),y+h*r*sin(a),h*z-2.4))
    a=rand(0,tau)
    p,q=at(a,.09,.3),at(a,-.08,.54)
    chain('bark',[at(a,0,0),p,q,at(a,.08,.77),at(a,.04,1)],[h*f for f in [.17,.108,.078,.049,.004]],6)
    for i in range(7):
        a+=2.4
        rod('bark',p,at(a,.29,0),.65,.14)
        z=rand(.54,.91)
        elbow=at(a,.34,z-.18)
        joint=at(a,.29,z)
        chain('bark',[q if i%2 else p,elbow,joint,at(a,.49,z+.15)],[.61,.39,.22,.012])
        rod('bark',elbow,at(a+.46,.48,z+.06),.26,.012)
        rod('bark',joint,at(a-.31,.29,z+.24),.19,.01)
    light(F@V((x-2,y+2,1.3)),560,(.12,.62,.94),1.6)
    for i in [-1,1]:disc('soul',p.x+i*.37,p.y-h*.111,p.z+.41,.135)

def castle(x,y,h):
    frame(x,y,pi/4)
    for u,z,w in [(-10,h-6,9),(0,h,12),(10,h-4,9)]:
        box('rock',(u,1,z/2-2),(w,9,z+4))
        for j in range(6):
            post('slate',u,1,z+j*1.25,1.31,w*(.77-j*.1),w*(.67-j*.1),4)
        for a in range(4):
            rod('edge',(u+w*.81*cos(a*pi/2+pi/4),1+w*.81*sin(a*pi/2+pi/4),z),(u,1,z+9),.18)
        post('iron',u,1,z+6.6,4,.65,.02)
        for t in range(0,z-2,5):
            box('stone',(u,1,t),(w+.54,9.42,.39))
            for d in [-1,0,1]:
                v=u+d*w*.26
                box('garnet',(v,-3.59,t+2.35),(.77,.21,2.52))
                arc('edge',v,-3.78,t+3,.76,1.05,.14)
    for u in [-15,-6,6,15]:steeple(u,-3,h+rand(-4,3),2.13)
    for u in [-8,8]:
        panel('brick',[(u-1,h-1),(u+1,h-1),(u+1,h-8),(u,h-10),(u-1,h-8)],-4)
    light(F@V((0,-7,h-4)),2700,(1,.032,.05),3)
    frame()

def graves(x,y):
    for j in range(2):
        for i in range(3):
            u,v=x+i*2.9,y+j*4.4
            box('ash',(u,v,-2.33),(1.72,3.53,.42))
            box('rock',(u,v,-2.11),(1.44,3.24,.15))
            h=rand(1.21,2.03)
            box('stone',(u,v+1,h*.5-2.27),(1.44,.37,h))
            disc('stone',u,v+1.19,h-2.29,.72,.38,12)
            box('shade',(u,v+.78,h-2.45),(.16,.12,1.03))
            box('shade',(u,v+.77,h-2.27),(.76,.11,.14))
            if i==j:
                gem(u-.5,v,-2.03,.76)
                halo(u-.5,v,-1.56,78)

def chapel(x,y):
    box('rock',(x,y,.3),(7.81,7,5.63))
    panel('stone',[(x-4,3),(x+4,3),(x,6)],y+3.6,7.23)
    for i in [-1,1]:
        post('stone',x+i*3.4,y-3.63,-3,6.42,.5)
        for j in range(9):
            u=x+i*j*.51
            rod('slate',(u,y-4,6.37-j*.39),(u,y+4,6.37-j*.39),.52,k=6)
    box('shade',(x,y-3.59,-.34),(3.23,.36,4.3))
    arc('edge',x,y-3.92,1.67,1.65,1.95,.22)
    for i in [-1,1]:lantern(x+2.49*i,y-4.34,-2.36,'soul')
    window(x,y-3.87,3.42,1.16)

def fence(x,y):
    for i in range(20):
        post('iron',x+i*.7,y,-2.51,2.46,.093)
        post('edge',x+i*.7,y,-.09,.73,.19,.01,4)
    for j in [-1.6,-.49]:
        rod('iron',(x,y,j),(x+13.4,y,j),.1)

for start in behind():
    for j in range(6):
        x=start+16*j
        if j%2:chapel(x,10)
        else:graves(x-3,13)
        haunted(x+6,10,rand(9,16))
        lantern(x,22,-2.36,'soul')
    paving_strip(start,7,23,-2.32)
    for i in range(8):
        x=start+11*i
        if i%3:chapel(x,35)
        else:steeple(x,35,12,2.62)
        haunted(x+4,30,rand(8,13))
for start in sides():
    paving_strip(start-14,6,-6,-2.36)
    for j in range(6):
        x=start-12+16*j
        lantern(x,-6,-2.33,'soul')
        fence(x,-8)
        if j%2:graves(x,-18)
        else:chapel(x+3,-21)
        haunted(x+11,-14,rand(7,11))
        if j%3:haunted(x,-26,rand(7,14))
        else:steeple(x+7,-32,7,2.46)
castle(-52,3,15)
castle(4,58,16)
for x,y in [(-24,33),(-38,49),(-17,68),(-83,12),(-46,24),(-65,-25),(-26,61),(27,81),(54,73),(75,25),(-19,-56)]:
    chapel(x,y)
    for i in range(7):haunted(x+rand(-12,12),y+rand(4,17),rand(7,16))
