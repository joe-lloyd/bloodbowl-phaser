box('road',(25,-15,-3),(820,820,1))
material('plaster','916d46',noise=('dfc288',1,.07))
material('shingle','204259',noise=('386772',1.4,.07))
def house(x,y,h):
    roof=pick(['slate','shingle','brick','green','tile'])
    box('plaster',(x,y,h/2-2),(7.9,8,h+4))
    panel('plaster',[(x-4,h),(x+4,h),(x,h+4.6)],y+4,8.1)
    for i in [-1,1]:
        rod('beam',(x,y-4.39,h+4.6),(x+i*4.4,y-4.39,h-.46),.25,k=4)
        for j in range(9):
            u,v=x+i*(j+.5)*.49,h+4.52-.56*j
            rod(roof,(u,y-4.52,v),(u,y+4.52,v),.52,k=6)
            for k in range(8):
                box(roof,(u,y-3.77+k+.22*(j%2),v+.41),(.45,.95,.18))
        for j in range(3):
            u,v=x+i*1.9,h-1.6-j*3
            box('beam',(u,y-4.22,v),(1.78,.41,2.1))
            for a in [-1,1]:
                for b in [-1,1]:
                    box('glass',(u+.35*a,y-4.46,v+.41*b),(.52,.11,.67))
        box('beam',(x+i*3.77,y-4.14,h/2-1),(.24,.3,h+2))
        box('beam',(x+i*3.94,y,h/2-1),(.2,.3,h+2))
    for j in range(4):
        box('beam',(x,y,h-j*3),(8.21,8.52,.26))
    box('beam',(x,y-4.21,h/2),(.31,.32,h+8.8))
    disc('beam',x,y-4.31,h+1.6,1.03)
    disc('glass',x,y-4.52,h+1.6,.71)
    box('brick',(x+2.29,y+2,h+3),(1.06,1.11,4.2))
    box('stone',(x+2.29,y+2,h+5.1),(1.29,1.33,.34))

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
            if (j+row*2)%6==3:continue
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
for row in range(3):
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
    for j in range(9):
        def tip(t):return (x+t,27,5.3-1.6*sin(t*pi/9))
        rod('beam',tip(j),tip(j+1),.044)
        mesh(['red','blue','yellow'][j%3],[tip(j),tip(j+1),V(tip(j+.5))-V((0,0,1.14))],[(0,1,2)])
post('oak',-10,27,-2.6,8,.13)

paving_strip(-110,21,13,-2.36)
paving_strip(-27,21,13,-2.36)
for y in (16,26):
    for x in range(-109,-14,2):
        box('stone',(x,y,-2.27),(1.96,.34,.16))
        if x%12==1:lantern(x,y,-2.32,'glass')
for x in range(-109,-78,9):
    shop(x,30)
    tree(x+4,33,9,-2.4)
for x,y in [(-94,20),(-61,23),(-44,18),(-27,22)]:
    box('oak',(x,y,-.92),(4.5,2.52,1.04))
    for j in [-1,1]:
        disc('beam',x,y+j*1.36,-1.34,1.08,.24)
        disc('bronze',x,y+j*1.36-.26,-1.34,.4)
        rod('oak',(x,y+j,-1.17),(x+5,y+j,-2),.12)
    for i in range(28):
        post(pick(['red','yellow','leaf']),x+rand(-2,2),y+rand(-1,1),-.42,rand(.3,.67),.36,.27)
for i in range(62):
    fan(rand(-108,-30),pick([rand(13,16),rand(26,28)]),-2.27,pick(['home','away']))
