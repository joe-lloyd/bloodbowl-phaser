material('lagoon','075057',.24,noise=('2aaca3',.48,.21))
material('pool','729f79',noise=('1d5852',1.17,.23))
material('petal','ffafad',glow=.34)
box('lagoon',(26,-21,-3.28),(820,820,.5))
def island(x,y,r):
    post('rock',x,y,-4,2.4,r*1.14,r,10)
    post('pool',x,y,-1.62,1.64,r,r*.79,10)
    for i in range(13):
        a=i*tau/13
        u,v=x+cos(a)*r,y+sin(a)*r
        post(pick(['rock','moss','pool']),u,v,-3.7,rand(1.8,3.8),r*.33,r*.24,6)
        flower(pick([u,u-.82]),v,-.21,rand(.69,1.41),pick(['jade','leaf','rose','leaf']))
    for i in range(23):
        a=rand(0,tau)
        d=rand(1.33,1.84)*r
        u,v=x+cos(a)*d,y+sin(a)*d
        post('jade',u,v,-3.07,.11,rand(.39,1.08),k=10)
        if i%4==0:flower(u,v,-2.74,.39,'blush')

def footbridge(x,y,n):
    def at(j):return (x,y+j,-.62+2.7*sin(j*pi/n))
    for j in range(n):
        u,v,z=at(j)
        box('marble',(u,v,z),(4.13,1.05,.46))
        for sign in (-1,1):
            p=V((1.89*sign,0,1.34))
            rod('gold',p+V(at(j)),p+V(at(j+1)),.114)
            post('marble',u+p.x,v,z,1.36,.137)
            if j%5==0:
                post('marble',u+p.x,v,-4,z+5.52,.38,.21)
                gem(u+p.x,v,z+1.52,.89)

def pavilion(x,y):
    post('marble',x,y,0,.62,4.36,k=8)
    for i in range(8):
        a=tau*i/8
        u,v=x+cos(a)*3.49,y+sin(a)*3.49
        lily(u,v,4.82,.38)
        rod('gold',(u,v,5.1),(x,y,9.3),.15)
    for j in range(4):
        post('jade',x,y,5.31+j*.93,.94,5*(1-j/4)**1.56,5*(1-(j+1)/4)**1.56,8)
    post('gold',x,y,5.23,.16,5.06,k=8)
    gem(x,y,9,1.74)

def grove(x,y):
    island(x,y,rand(5,7))
    tree(x,y,rand(7,14),rand(1.28,2.36))

for start in behind():
    for j in range(7):
        x=start+14*j
        grove(x,rand(6,11))
        if j%3==0:
            island(x,33,6)
            pavilion(x,33)
            footbridge(x,11,20)
        else:grove(x,rand(28,38))
def landing(x):
    for j in range(10):
        box('timber',(x,j-10,-.82),(6,.97,.45))
        if j%3==0:
            for i in [-1,1]:
                post('marble',x+i*2.83,j-10,-3.6,4,.27)
                gem(x+i*2.83,j-10,.4,.84)
    for i in [-1,1]:
        u=x+i*5
        for j in range(11):
            a=(j-5)/5
            w=1.6*(1.15-a*a)
            box('oak',(u,-7+j*.85,-2.61+.62*a*a),(2*w,.89,1.02))
            for d in [-1,1]:box('gold',(u+d*w,-7+j*.85,-1.96+.62*a*a),(.16,.91,.26))
        post('beam',u,-3,-2.6,8,.096)
        mesh('cream' if i>0 else 'blush',[(u,-3,5.4),(u,-3,-1),(u,-10,-1),(u+1,-7,1)],[(0,1,3),(1,2,3),(2,0,3)])

def residence(x,y,h,r):
    roof=pick(['jade','pine','shingle_green','copper'])
    post('marble',x,y,-3,h+3,r*1.1,r,10)
    for z in range(1,h-1,4):
        post('gold',x,y,z,.32,r*1.16,k=10)
        post('marble',x,y,z+.23,.42,r*1.22,r*1.16,10)
        for i in range(10):
            a=i*tau/10
            u,v=x+r*cos(a),y+r*sin(a)
            box('pine',(u,v,z+2),(.46,r*.41,2.77),a)
            box('glass',(u,v,z+2.18),(.5,r*.28,1.96),a)
            post('gold',u,v,z+3.16,1.11,.36,.01)
    if h==9:
        post('jade',x,y,h,1,r*1.4,r,10)
        flower(x,y,h+1,r*1.24,pick(['blush','leaf']))
        for i in [-1,1]:lily(x+i*r,y,h+3,.6)
        return
    post('gold',x,y,h,.27,r*1.51,k=10)
    for i in range(6):
        post(roof,x,y,h+i*r*.46,r*.47,r*1.51*(1-i/6)**1.78,r*1.51*(1-(i+1)/6)**1.78,10)
    for a in range(5):
        u,v=cos(a*tau/5),sin(a*tau/5)
        chain('gold',[(x+u*r*d,y+v*r*d,h+r*z) for d,z in [(1.74,.61),(1.44,.05),(.39,1.24),(0,2.67)]],[.04,.21,.11,.03])
    gem(x,y,h+2.65*r,1.82)

material('shingle_green','116b68',.36)
for start in sides():
    for j in range(4):
        x=start+j*23
        island(x,-23,6)
        if j==1 and start==-12:landing(x)
        else:footbridge(x,-20,20)
        if j==2 and start==-52:residence(x,-23,5,3.8)
        elif j%2:pavilion(x,-23)
        else:tree(x,-23,8,1.52)
        grove(x-10,-38)
    for j in range(216):
        box('petal',(rand(start-12,start+64),rand(-34,-2),-3),(.22,.38,.038),rand(0,pi))
for x,y in [(-27,29),(-43,38),(-38,18),(-53,16),(-18,50),(77,20),(-15,-58),(-4,-69),(82,5)]:
    grove(x,y)
for x,y in [(-69,24),(-48,63),(-35,79),(-10,86),(9,81),(-78,3)]:
    island(x,y,6)
    pavilion(x,y)
for j in range(48):
    x=rand(-88,34)
    y=x+rand(104,142)
    for i in range(11):
        u,v=x+rand(-4,4),y+rand(-2,2)
        post('jade',u,v,-3.04,.05,rand(.39,1.08),k=10)
        if i%4==0:flower(u,v,-2.74,.39,'blush')
for x,y,n in [(-95,8,7),(-75,37,5),(-57,62,7),(-16,88,7),(15,71,6),(55,65,4)]:
    frame(x,y,pi/2 if x==-95 else pi/6)
    for j in range(n):
        u,v=11*j,rand(-4,4)
        island(u,v,rand(6,9))
        if j%4==1:tree(u,v,rand(10,17),2.3)
        else:residence(u,v,pick([5,9,13,17]),rand(2.49,4.1))
    frame()
for x,y,h in [(-62,4,13),(-50,-32,9),(-42,-53,5),(-3,63,13),(36,59,9),(62,52,13),(-16,-73,5),(88,14,9)]:
    island(x,y,6)
    residence(x,y,h,3.8)
for x,y,n in [(-62,9,25),(-48,37,24),(-15,54,30),(36,40,18),(62,35,16)]:
    footbridge(x,y,n)
