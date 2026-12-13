material('moor','16212a',noise=('376158',.42,.22))
box('moor',(25,-16,-2.9),(820,820,1))
def cypress(x,y,h):
    post('beam',x,y,-3,h,.4,.1)
    for i in range(5):
        z=h*(i*.13+.11)-2
        post('pine' if i%2 else 'green',x,y,z,h*.42,h*(.18-i*.018),.02)

def graves(x,y):
    for j in range(4):
        for i in range(4):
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
        chapel(x,10)
        graves(x-5,21)
        for i in range(4):cypress(x+6,5+i*4,rand(7,16))
        steeple(x+5,44,rand(7,14),2.7)
for start in sides():
    paving_strip(start-14,6,-6,-2.36)
    for j in range(6):
        x=start-12+16*j
        lantern(x,-6,-2.33,'soul')
        fence(x,-8)
        graves(x,-24)
        chapel(x+4,-34)
        for i in range(4):cypress(x+11,-27+i*5,rand(4.5,9))
for x,y in [(-18,32),(-28,17),(-42,16),(-49,31),(-35,34),(-25,49),(69,21),(-16,-51)]:
    chapel(x,y)
    for i in range(8):cypress(x+rand(-6,6),y+rand(4,9),rand(8,19))
for start in behind():
    for j in range(6):
        x=start+16*j
        box('rock',(x,45,.54),(16,2,6))
        for i in range(8):
            box('stone',(x-7+2*i,45,3.83),(1.32,2.1,.94))
            cypress(x+rand(-8,8),rand(48,66),rand(7,17))
for j in range(115):
    cypress(rand(-78,-22),rand(42,92),rand(6,15))
