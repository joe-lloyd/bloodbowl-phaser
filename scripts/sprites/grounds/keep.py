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
    post('timber',x,y,-3,r,r,r*.96,12)
    for j in range(12):
        def p(i,d,z):
            a=tau*i/12
            return (x+cos(a)*d*r,y+sin(a)*d*r,z*r-3)
        m='hide' if j%3 else 'brick'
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

for start in behind():
    for j in range(7):
        yurt(start+j*13,10,rand(3.9,5.1))
        mesa(start+j*15,31,rand(9,24),rand(6,12))
        if j%2:tower(start+j*13,21,rand(7,13))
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
        yurt(x-3,-22,rand(3.9,5.06))
        if i%2==0:mesa(x,-42,rand(6,14),10)
    for i in range(93):
        post(pick(['ash','bluff','clay']),rand(start-15,start+66),rand(-12,-2),-2.53,rand(.19,.62),rand(.18,.57),.11,5)
for x,y in [(-23,32),(-42,26),(-54,14),(-21,51),(-34,4),(-20,-57),(75,21),(88,14)]:
    mesa(x,y,rand(10,22),9)
for start in behind():
    for i in range(12):
        yurt(start+i*9,rand(45,50),rand(3.4,4.35))
        mesa(start+i*10,rand(61,74),rand(8,19),rand(4,9))
for x,y in [(-52,46),(-32,68),(-66,21),(-11,87),(-72,7)]:
    mesa(x,y,rand(10,21),9)
