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
for start in sides():
    for j in range(4):
        x=start+j*23
        island(x,-23,6)
        footbridge(x,-20,20)
        if j%2:pavilion(x,-23)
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
