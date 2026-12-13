box('road',(25,-15,-3),(820,820,1))
def house(x,y,h):
    gable(x,y,7.92,h,pick(['slate','green','brick','green','tile']))
    for z in (h,h-2.8,h-5.6):box('beam',(x,y,z),(8.12,6.31,.27))
    for v in (-3,0,3):box('beam',(x,y+v,h/2-1),(8.1,.22,h+2))
    disc('beam',x,y-3.35,h+1.6,1.03)
    disc('glass',x,y-3.55,h+1.6,.71)

def shop(x,y):
    color=pick(['mint','red','blue','yellow'])
    box('oak',(x,y,-1.47),(5.5,2.4,1.68))
    for i in [-1,1]:post('beam',x+2.64*i,y,-2.5,4.75,.15)
    for i in range(10):
        u=x-3+i*.6
        m=color if i%2 else 'cream'
        mesh(m,[(u,y-2,1.5),(u+.61,y-2,1.5),(u+.61,y,2.5),(u,y,2.5),
                (u,y+2,1.5),(u+.61,y+2,1.5)],[(0,1,2,3),(3,2,5,4)])
        panel(m,[(u,1.5),(u+.6,1.5),(u+.3,.95)],y-2)
        for j in range(3):post(pick(['red','leaf','yellow']),u+.3,y-1+j*.73,-.7,.46,.29,.17)

for start in behind():
    for row in range(5):
        for j in range(11):
            if (j+row*2)%6==3 or (start==0 and j==0 and row in (1,2)):continue
            house(start+j*8,11+14*row,rand(6,11))
for start in sides():
    paving_strip(start-12,13,-13,-2.31)
    for i in range(7):
        x=start+11*i
        if i%3!=1:shop(x,-4)
        lantern(x+4,-3,-2.33,'glass')
    for row in range(4):
        for j in range(11):
            if (j-row)%5!=1:house(start-25+j*8+row*3,-26-13*row,rand(4,6.8))
for row in range(2):
    for j in range(13):
        house(-108+8*j,39+row*14,rand(6,11))
for x,y,n in [(-14,28,21),(-26,12,16),(-20,-48,5),(72,17,5)]:
    for j in range(n):
        u,v,h=x+rand(-7,7),y+rand(-6,6),rand(5,13)
        post('beam',u,v,-3,h,.4)
        for k in range(4):post('pine' if k<2 else 'leaf',u,v,h*(k*.16+.12)-1,h*.49,h*(.24-.03*k),.02)
for i in range(7):
    x=-73+i*9
    shop(x,30)
    lantern(x+3,33,-2.36,'glass')
    post('oak',x,27,-2.6,8,.13)
    bunting(x,27,5.3,9)
post('oak',-10,27,-2.6,8,.13)

paving_strip(-110,21,13,-2.36)
paving_strip(-27,21,13,-2.36)
for y in (16,26):
    for x in range(-109,-14,2):
        box('stone',(x,y,-2.27),(1.96,.34,.16))
        if x%12==1:lantern(x,y,-2.32,'glass')
paving_strip(-65,42,58,-2.36)
for x in range(-60,12,8):
    house(x,105,rand(6,11))
    if x not in (-28,-20):shop(x,95)
for x,y in [(-109,30),(-100,30),(-91,30),(-82,30),(-38,84),(-38,75),(-24,68),(-4,88),(-27,88),(-19,89),(-16,82),(-8,83),(-1,74),(-1,64),(72,25),(79,26)]:
    shop(x,y)
    tree(x+4,y+3,9,-2.4)
for z,h,r in [(-2.5,.9,5),(-1.6,.36,4.4),(-1.24,2.1,1.3),(.86,.64,2.9),(1.5,2,.77)]:
    post('stone',-14,73,z,h,r,k=12)
post('mint',-14,73,-1.62,.39,3.98,k=12)
for i in range(8):
    a=i*pi/4
    rod('mint',(-14+2.7*cos(a),73+2.7*sin(a),1.37),(-14+3.53*cos(a),73+3.53*sin(a),-1.26),.11)
    post('gold',-14+cos(a),73+sin(a),3.3,1.96,.21,.56,5)
for x,y in [(-94,20),(-61,23),(-44,18),(-27,22),(-24,76),(-15,91),(-5,70),(79,20)]:
    box('oak',(x,y,-.92),(4.5,2.52,1.04))
    for j in [-1,1]:
        disc('beam',x,y+j*1.36,-1.34,1.08,.24)
        disc('bronze',x,y+j*1.36-.26,-1.34,.4)
        rod('oak',(x,y+j,-1.17),(x+5,y+j,-2),.12)
    for i in range(28):
        post(pick(['red','yellow','leaf']),x+rand(-2,2),y+rand(-1,1),-.42,rand(.3,.67),.36,.27)
for i in range(62):
    fan(rand(-108,-30),pick([rand(13,16),rand(26,28)]),-2.27,pick(['home','away']))
    a,r=rand(0,tau),rand(6,14)
    fan(-14+r*cos(a),73+r*sin(a),-2.27,pick(seats))
paving_strip(52,15,21,-2.36)
for i in range(55):fan(rand(-36,-6),rand(84,94),-2.27,pick(seats))
for x in (65,71,77):lantern(x,32,-2.3,'glass')
for i in range(23):fan(rand(64,77),rand(27,34),-2.27,pick(seats))
