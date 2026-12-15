material('lagoon','005077',noise=('1cb6af',.16,.19))
material('foam','c7f5de',glow=.33)
material('dune','a86b36',noise=('e4bd73',.87,.067))
material('dune2','a9713e',noise=('d99f5e',.78,.061))
material('crest','825c34')
def sandbar():
    box('lagoon',(24,-12,-2.33),(500,500,2.4))
    def strand(x):
        return 17.6+3.1*sin(x*.13)+1.4*sin(x*.25)+.5*sin(x*.67)
    for i in range(-95,149):
        a,b0=strand(i),strand(i+1)
        for j,(m,v,z) in enumerate([('dune',0,-.076),('sand',3.1,-.38),('foam',5,-1.06)]):
            edge=[-.08,-1.03,-1.24][j]
            mesh(m,[(i,a+[0,2,5.1][j] if j else -124,[-.08,-.08,-1.03][j]),(i+1,b0+[0,2,5.1][j] if j else -124,[-.08,-.08,-1.03][j]),
                    (i+1,b0+v+2,edge),(i,a+v+2,edge)],[(0,1,2,3)])
        for k in range(10):
            post('foam',i+rand(-.5,.5),a+rand(4.4,7.23),-1.13,.061,rand(.047,.35))
    for i in range(20):
        for j in range(9):
            m=vn['end_zone'](layout,i) or ['dune','dune2'][(i+j)%2]
            box(m,(S*i+1.4,-S*j-1.4,-.14),(S,S,.28))
    medal(28,-12.6,.008,3.8,'crest')
    for j in range(960):
        x,y=rand(-60,98),rand(18,70)
        if y<strand(x)+6:continue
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
    if night:lamp(x,y-.25,z+1.69,.29)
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
for i in range(29):
    box('deck' if i%4 else 'timber',(-9,i+10,-.04),(4.5,.95,.25))
    if i%4==0:
        for x in [-11.23,-6.77]:
            post('beam',x,i+10,-1.7,2.88,.27)
            if night and i%8==0:lamp(x,i+10,1.18,.34)
lighthouse(49,16)
if night:
    dotlight(49,13.8,13.1,2200,(1,.55,.18))
    for x in (11,45):light((x,-H/2,15),2600,(.54,.72,1),6)
sailboat(24,33,-.52)
sailboat(4,31,1.69)
sailboat(61,33,.19)
for x,y in [(-18,-29),(-13,-23),(-14,-4),(-11,5),(60,12),(69,6),(74,-15),(78,-21),(74,-39),(-3,-36),(1,-39),(30,-54),(35,-52)]:
    palm(x,y,rand(6.6,10.7))
    for j in range(8):
        u,v=x+rand(-2,2),y+rand(-1.8,1.8)
        post('stone' if j%3 else 'leaf',u,v,-.13,rand(.39,1.07),rand(.29,.92),.27)
for x,y in [(-8,-16),(51,7),(2,-30),(8,-35),(67,-8),(72,-32),(60,-43),(19,-47)]:
    c=pick(['canvas','blue','mint','yellow'])
    parasol(x,y,c)
    for d in [-1,1]:
        box(c,(x+d,y-1.75,.008),(1.2,3,.064),d*.29)
    onlookers(x,y+1.86,0,3,'home' if x<20 else 'away')
for j in range(7):
    x=1+j*1.61
    box('deck',(x,15.4,.78),(1.59,2.73,1.71))
    mesh('canvas' if j%2 else 'cream',[(x-.805,13,4.4),(x+.805,13,4.4),(x+.805,17,5.77),(x-.805,17,5.77)],[(0,1,2,3)])
    cask(x,14.61,1.69,.48)
for x in [.2,11.44]:
    post('beam',x,14.1,-.4,5.51,.18)
    if night:lamp(x,13.6,3,.42)
rope(.2,13.63,4.42,11.24)
for x,y,a in [(-7,-12,pi/2),(60,-7,-pi/2),(27,-26,0),(6,1,0),(66,4,-pi/2),(-2,-29,-pi/2),(52,-49,0)]:
    frame(x,y,a)
    for i in range(16):
        for d in [-1,1]:
            box('sand',(i*1.16+.25*d,d*.25+.4*sin(i/4),-.051),(.35,.163,.024),.19*d)
frame()
for i in range(560):
    u,v=rand(-36,86),rand(-59,14)
    if -2<u<W+2 and -H-1<v<1:continue
    post(pick(['cream','white','sand']),u,v,-.094,.12,rand(.046,.124),.07,6)

for x,y in [(-22,-7),(-12,-38),(13,-52),(51,-54),(83,-12),(83,8),(-22,12)]:
    for j in range(36):
        u,v=x+rand(-6,6),y+rand(-5,5)
        r=rand(.3,2.3)
        post('stone' if j%3 else 'ivory',u,v,-.2,r*1.31,r,r*.44,6)
        for k in range(4):
            rod(pick(['leaf','sprig','pine']),(u+r,v,0),(u+r+rand(-.8,.8),v+rand(-.8,.8),rand(.4,2.28)),.25,.02,5)
for x,y in [(-13,10),(58,7),(9,-39),(-7,-27),(68,-35)]:
    for j in range(3):cask(x+1.31*j,y,0,.62)
    crate(x-.8,y+1.64,0,.86)
