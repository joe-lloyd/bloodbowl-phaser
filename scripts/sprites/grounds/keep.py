material('dust','663825',noise=('b97444',.38,.2))
material('bluff','7a3d2c',noise=('bb6941',.47,.24))
box('dust',(24,-16,-2.9),(820,820,1))
def mesa(x,y,h,r):
    for j in range(5):
        d=r*(1-j*.083)
        post('bluff' if j%2==0 else 'clay',x,y,h*j/5-3,h/5+.14,d,d*.94,7)
    for i in range(8):
        a=i*tau/8
        post('bluff',x+r*cos(a),y+r*sin(a),-3,rand(1,h*.58),r*.3,r*.25,6)

def yurt(x,y,r):
    leather=pick(['hide','hide','timber','clay','moss'])
    post('timber',x,y,-3,r,r,r*.96,12)
    for j in range(12):
        def p(i,d,z):
            a=tau*i/12
            return (x+cos(a)*d*r,y+sin(a)*d*r,z*r-3)
        m=leather if j%3 else 'brick'
        mesh(m,[p(j,1.17,.88),p(j+1,1.17,.88),p(j+1,.24,1.75),p(j,.24,1.75)],[(0,1,2,3)])
        rod('beam',p(j,1.21,.86),p(j,.06,1.93),.13)
        post('bone',*p(j,1,.42),r*.81,.24,.02)
        panel('coal' if j%2 else 'bone',[(x-1.8+j*.3,.1),(x-1.5+j*.3,.1),(x-1.5+j*.3,.42),(x-1.8+j*.3,.42)],y-r)
    box('shade',(x,y-r,-1.28),(2.3,.24,2.48))
    for sign in (-1,1):tusk(x+sign*1.26,y-r,-2.28,.49,sign)
    post('beam',x,y,r*1.6-3,4.33,.09)
    panel('hide',[(x,r*1.6+.11),(x+2.95,r*1.6+.5),(x,r*1.6+1.3)],y)

def campfire(x,y):
    for i in range(12):
        a=tau*i/12
        u,v=cos(a),sin(a)
        post('ash',x+2*u,y+2*v,-2.6,.68,.6,.47,5)
        rod('beam',(x+1.45*u,y+1.45*v,-2.31),(x-.51*u,y-.51*v,.05),.28)
        rod('fire' if i%2 else 'hot',(x+u,y+v,-2.05),(x+.65*u,y+.65*v,rand(-.4,1.6)),.52,.01,5)
    light(F@V((x,y,.46)),1740,(1,.19,.02),1.2)
    for i in [-1,1]:
        rod('timber',(x+i*4,y-2,-1.86),(x+i*4,y+2,-1.86),.56)

def lookout(x,y,h):
    for i in [-1,1]:
        for j in [-1,1]:
            u,v=x+i*2.7,y+j*2.7
            post('timber',u,v,-3,h+7,.48,.29)
            rod('oak',(u,v,-2),(x-i*2.7,v,h),.31)
            rod('oak',(u,v,-2),(u,y-j*2.7,h),.31)
            tusk(u,v,h+2,.63,i)
        box('hide',(x,y+i*3,h+1.31),(7,.34,2.4))
        for k in range(7):box('bone' if k%2 else 'coal',(x+k-3,y+i*3,h+2.42),(1,.57,.99))
    for j in range(9):box('timber',(x+j-4,y,h),(.93,8,.61))
    post('beam',x,y,h,8,.24)
    post(pick(['hide','hide','moss','clay']),x,y,h+4.3,3.8,6,.12,4)
    post('beam',x,y,h+7,4,.21)
    panel('hide',[(x,h+11),(x+3.75,h+10),(x,h+9)],y)
    for i in [-1,1]:fan(x+i*1.41,y-1.6,h+1.45,'home')

def hall(x,y,h):
    box('timber',(x,y,h/2-2),(12,9,h+4))
    panel('timber',[(x-6,h),(x+6,h),(x,h+5)],y+4.5,9)
    disc('hide',x,y-4.67,h+1.4,1.63)
    for i in [-1,1]:tusk(x+i*.9,y-4.92,h+.4,.49,i)
    box('shade',(x,y-4.6,.38),(3.86,.46,5.74))
    for d in [-1,1]:
        tusk(x+d*2.48,y-5,-2,1.3,d)
        for i in range(10):
            u,v=x+d*i*.72,h+5-i*.53
            rod(pick(['brick','hide','oak']),(u,y-6,v),(u,y+6,v),.74,k=6)
        rod('bone',(x,y-6.2,h+5),(x+d*7,y-6.2,h-.07),.33)
        box('glass',(x+d*4.54,y-4.59,h-2),(1.6,.34,1.84))
    for j in range(6):post('bone',x,y+2*j-5,h+5,rand(1.3,3.5),.66,.02)

for start in behind():
    for j in range(7):
        x=start+j*14
        if j%3==0:lookout(x,14,rand(8,13))
        elif j%2:yurt(x,12,5.64)
        else:hall(x,14,rand(5,9))
        if j%2:campfire(x,24)
        if j%3==1:hall(x+2,37,rand(5,11))
        elif j%3==2:yurt(x,35,6.65)
        else:mesa(x,39,rand(5,13),7)
        yurt(x,52,rand(4,6))
        mesa(x,69,rand(11,26),rand(7,12))
        for i in range(10):fan(x+rand(-6,6),rand(19,22),-2.36,'away')
for start in sides():
    for i in range(100):
        u=start+i*.82
        post('timber',u,-13,-2.9,rand(2,3.5),.51,.35,6)
        post('beam',u,-13,-.94,rand(1.53,2.38),.53,.014,6)
    for i in range(6):
        x=start+i*14
        if i%2:campfire(x,-7)
        else:
            for j in range(3):drum(x+j*2.35,-7,-2.4,1.07)
        if i==2 and start==-52:lookout(x,-29,6)
        elif i==4 and start==-12:hall(x,-26,4)
        else:yurt(x-3,-22,rand(3.9,5.06))
        for j in range(4):fan(x+rand(-6,6),rand(-11,-9),-2.36,'home')
        if i%2==0:mesa(x,-42,rand(6,14),10)
    for i in range(93):
        post(pick(['ash','bluff','clay']),rand(start-15,start+66),rand(-12,-2),-2.53,rand(.19,.62),rand(.18,.57),.11,5)
for x,y in [(-55,4),(-23,32),(-42,26),(-54,14),(-21,51),(-34,4),(-20,-57),(75,21),(88,14)]:
    if x in (-42,-21,75):hall(x,y,9)
    else:yurt(x,y,5.55)
for x,y in [(-34,42),(-66,21),(-11,67)]:lookout(x,y,rand(8,14))
for x,y in outskirts():
    frame(x,y,rand(-.25,1.43))
    if R.random()<.35:yurt(0,0,rand(4,6))
    elif R.random()<.45:hall(0,0,rand(4,9))
    elif R.random()<.5:shanty(0,0,rand(7,10))
    else:mesa(0,0,rand(7,15),6)
    if R.random()<.36:campfire(-6,-6)
frame()
