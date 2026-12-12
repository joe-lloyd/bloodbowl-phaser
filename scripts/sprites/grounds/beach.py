material('lagoon','005077',noise=('1cb6af',.16,.19))
material('foam','c7f5de',glow=.33)
material('dune','a86b36',noise=('e4bd73',.87,.067))
material('dune2','a9713e',noise=('d99f5e',.78,.061))
material('crest','825c34')
def sandbar():
    box('lagoon',(24,-12,-2.33),(500,500,2.4))
    box('dune',(W/2,-H/2,-1.16),(W+29,H+32,2.17))
    for i in range(20):
        for j in range(9):
            m=vn['end_zone'](layout,i) or ['dune','dune2'][(i+j)%2]
            box(m,(S*i+1.4,-S*j-1.4,-.14),(S,S,.28))
    medal(28,-12.6,.008,3.8,'crest')
    for j in range(2200):
        x,y=rand(-54,108),rand(-71,51)
        if -15<x<W+15 and -H-16<y<16:continue
        box(pick(['foam','foam','water']),(x,y,-1.116),(rand(.4,2.16),rand(.036,.16),.022),rand(.48,1))
def palm(x,y,h):
    lean=rand(-1.6,1.6)
    def p(i):return (x+lean*(i/10)**2,y-.09*i,h*i/10)
    for i in range(10):rod('deck' if i%2 else 'timber',p(i),p(i+1),.37-i*.015,.34-i*.015)
    for i in range(13):
        a=tau*i/13
        length=rand(2.94,4.52)*h/7.6
        lift=rand(.96,2.56)
        def frond(t,d):
            width=sin(pi*t)**.54*.75*d
            return V(p(10))+V((length*t*cos(a)-width*sin(a),length*t*sin(a)+width*cos(a),lift*sin(t*pi)-t*t*1.67-abs(width)*.61))
        for j in range(8):
            for d in [-1,1]:
                mesh(['leaf','sprig','pine'][(i+d)%3],[frond(j/8,0),frond((j+1)/8,0),frond((j+1)/8,d),frond((j+.57)/8,d)],[(0,1,2,3)])
    for i in range(3):post('clay',p(10)[0]+.43*cos(i*2),y-.88+.38*sin(i*2),h-.54,.56,.34,.28)
def parasol(x,y,c,z=0):
    post('beam',x,y,z,3.43,.09)
    for i in range(14):
        a=i*tau/14
        tip=lambda t:(x+2.42*cos(t),y+2.42*sin(t),z+2.24)
        mesh(c if i%2 else 'white',[(x,y,z+3.44),tip(a),tip(a+tau/14)],[(0,1,2)])
    post('gold',x,y,z+3.44,.22,.11)
def lighthouse(x,y):
    post('stone',x,y,-1,2.2,3.6,3)
    for j in range(5):post('canvas' if j%2 else 'white',x,y,1.15+j*2.15,2.16,2.81-j*.25,2.56-j*.25,16)
    post('iron',x,y,11.86,.42,2.54)
    post('lantern',x,y,12.28,1.84,1.39)
    for i in range(12):
        a=i*tau/12
        post('iron',x+1.43*cos(a),y+1.43*sin(a),12,2.18,.082)
    post('canvas',x,y,14,1.69,2.12,.08,12)
    flag(x,y,15.2,'home')
def sailboat(x,y,a):
    frame(x,y,a)
    for j in range(3):
        q=1.48+j*.31
        hull=lambda f:[((5+f*.35)*cos(t),(q+.25*(f-j))*sin(t),-1.3+f*.42) for t in (tau*i/14 for i in range(14))]
        prism(['timber','red','deck'][j],hull(j),hull(j+1))
    for j in range(7):box('cream',(j-3,0,.03),(.13,2.77,.075))
    post('oak',0,0,-.8,11,.12)
    for i in [-1,1]:
        for j in range(9):
            def sail(k,b):
                return (i*(.18+(1-k/9)*b*4.85),-.69*sin(pi*b),.74+k*(.74 if i<0 else .98))
            for k in range(6):
                a0,a1=k/6,(k+1)/6
                mesh('canvas' if j in [1,2,6] else 'white',[sail(j,a0),sail(j,a1),sail(j+1,a1),sail(j+1,a0)],[(0,1,2,3)])
    frame()
build_pair()
for x,y,a,w in [(-14,16,0,86),(-14,-42,0,86),(-14,-42,pi/2,58),(70,-42,pi/2,58)]:
    frame(x,y,a)
    for i in range(w):
        box('deck' if i%5 else 'timber',(i,0,-.08),(.97,2.1,.19))
        if i%4==0:post('beam',i,0,-1.5,2.12,.21)
        for j in range(3):box('foam',(i,rand(-1.7,1.7),-1.09),(1.2,.26,.04),rand(-.4,.4))
frame()
lighthouse(6,15)
for x,y in [(-11,9),(-11,-21),(-10,-33),(56,9),(64,11),(69,-19),(68,-36),(-1,-33),(19,14),(39,15)]:palm(x,y,rand(6.6,9.3))
for j in range(7):
    x=13+j*6.37
    parasol(x,15,pick(['canvas','blue','mint','yellow']),3.4)
for x,y in [(-8,7),(55,4),(0,-34),(6,-36),(62,-34),(65,-30)]:
    parasol(x,y,pick(['mint','canvas','blue']))
    for i in [-1,1]:box('canvas' if i<0 else 'blue',(x+i,y-1.6,.096),(1.2,3,.11),.26*i)
for i in range(4):cask(-7+1.48*i,2,.04,.68)
sailboat(35,34,-.21)
sailboat(82,-11,1.17)
for i in range(5):
    x=11+i*10
    post('timber',x,12,0,7,.107)
    if i<4:rope(x,12,6.93,10)

for x,y,a,w in [(-14,16,0,85),(-14,-42,0,84),(-14,-42,pi/2,58),(70,-42,pi/2,58)]:
    frame(x,y,a)
    for i in range(0,w-2,4):
        for j in range(6):
            rod('cream',(i+j*.667,0,.47-.37*sin(pi*j/6)),(i+(j+1)*.667,0,.47-.37*sin(pi*(j+1)/6)),.055)
        if i%12==0:
            for j in range(12):
                ring=lambda k:(i+.62*cos(k*pi/6),.61+.62*sin(k*pi/6),.27)
                rod('canvas' if j%3 else 'white',ring(j),ring(j+1),.17)
    for i in range(56):
        u,v=rand(0,w),rand(-1.83,1.83)
        post('stone' if i%2 else 'sand',u,v,-1.34,rand(.36,1.41),rand(.35,1.14),.28,6)
frame()
for i in range(84):
    x=rand(-13,68)
    y=pick([rand(1.19,2.03),rand(-27,-26.44)])
    post(pick(['cream','white','sand']),x,y,-.061,.12,rand(.046,.124),.07,6)
for x,y in [(-8,-35),(-4,-31),(65,7),(62,8),(-5,12),(69,-32)]:
    for j in range(3):cask(x+1.23*j,y,0,rand(.48,.71))
for x,y,a in [(-4,-12,pi/2),(60,-7,-pi/2),(27,-26,0),(6,1,0)]:
    frame(x,y,a)
    for i in range(16):
        for d in [-1,1]:
            box('sand',(i*1.16+.25*d,d*.25+.4*sin(i/4),-.051),(.35,.163,.024),.19*d)
frame()
