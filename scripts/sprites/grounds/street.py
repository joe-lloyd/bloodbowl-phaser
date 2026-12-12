material('stucco','986038',noise=('ffdb83',.9,.082))
material('plaster','aa7751',noise=('ffecb6',1.2,.073))
material('roof','214250',noise=('47848a',1.4,.046))
def pub(x,y,h,c):
    peak=h+4.68
    wall=pick(['plaster','stucco','brick'])
    box(wall,(x,y,h/2-2),(7.94,6,h+4))
    panel(wall,[(x-4,h),(x+4,h),(x,peak)],y+3,6.15)
    for i in [-1,1]:
        rod('beam',(x,y-3.54,peak),(x+4.51*i,y-3.54,h-.52),.29,k=4)
        rod('oak',(x,y-3.4,h),(x+2.18*i,y-3.4,h+1.89),.17,k=4)
        for j in range(10):
            u,v=x+i*(j+.5)*.436,peak-j*.51
            rod(c,(u,y-3.76,v),(u,y+3.45,v),.52,k=6)
            for k in range(7):
                box(c,(u,y-3.25+k+(j%2)*.22,v+.407),(.41,.96,.16))
        for j in range(3):
            u,v=x+i*1.94,h-1.6-j*3.1
            box('beam',(u,y-3.21,v),(1.89,.44,2.4))
            for a in [-1,1]:
                for b0 in [-1,1]:box('glass',(u+.35*a,y-3.51,v+.48*b0),(.56,.14,.81))
                box('green',(u+1.22*a,y-3.39,v),(.54,.19,2.18))
            box('deck',(u,y-3.63,v-1.11),(2.21,.88,.25))
            for k in range(7):
                post('leaf',u-.86+k*.28,y-3.78,v-1,.38,.226)
                post(pick(['red','yellow']),u-.86+k*.28,y-3.91,v-.75,.21,.136)
        box('beam',(x+i*3.81,y-3.33,h/2),(.27,.44,h))
    for j in range(4):box('beam',(x,y-3.23,h-j*3.1),(8,.42,.26))
    box('beam',(x,y-3.28,h-2.37),(.29,.34,13.61))
    box('brick',(x+2.48,y+.89,peak-1.05),(1.22,1.34,4.44))
    box('stone',(x+2.48,y+.89,peak+1.17),(1.43,1.5,.51))
    disc('oak',x,y-3.62,h+1.69,1.03)
    disc('glass',x,y-3.82,h+1.69,.75)
    for j in range(8):
        u=x-3.5+j
        mesh(c if j%2 else 'parchment',[(u-.5,y-3,8.52),(u+.5,y-3,8.52),(u+.5,y-6,7.57),(u-.5,y-6,7.57)],[(0,1,2,3)])
    lamp(x,y-5.8,6.24,.47)
def streetlights(s,e,y):
    for i in range(s,e+1,8):
        post('iron',i,y,0,6.82,.141)
        post('gold',i,y,6.79,.36,.19,.04)
        if i==e:continue
        for j in range(5):
            def bulb(t):return (i+1.6*t,y,6.72-1.47*sin(t*pi/5))
            rod('beam',bulb(j),bulb(j+1),.038)
            lamp(*bulb(j+.5),.36)
for x,y,a,n in [(-33,23,0,4),(10,22,0,5),(62,20,0,7),(-16,3,pi/2,4),(-16,-49,pi/2,5)]:
    frame(x,y,a)
    for j in range(n):
        pub(j*8,rand(-.4,.4),rand(10.3,15.1),pick(['tile','roof','slate','brick']))
        box('beam',(j*8,-3.3,2.29),(2.21,.38,4.59))
        box('deck',(j*8,-3.61,2.09),(1.85,.29,4.13))
        lamp(j*8-1.72,-3.74,2.95,.57)
    streetlights(-4,n*8-4,-6.8)
frame()
for x,y in [(-9,-7),(1,13),(57,17),(80,-7),(10,-31),(76,-34),(-5,-33),(29,-38)]:
    for j in range(3):cask(x+j*1.49,y,.05,.69)
    crate(x,y+1.8,.06,1)
    lamp(x,y+1.8,2.12,.41)
for x,y,a in [(-3,-24,-.26),(69,6,.25),(14,-27,.48),(48,-43,-.14),(84,-27,1.36)]:cart(x,y,a)
for j in range(135):
    post(pick(['gold','tile','oak']),rand(.2,W),pick([rand(-21.8,-20.56),rand(.86,2.21)]),.053,.019,.112,k=4)
def stall(x,y,c):
    box('beam',(x,y,.78),(5.54,2.38,1.55))
    for k in range(5):cask(x-2.1+1.06*k,y,1.58,.44)
    for d in [-1,1]:post('timber',x+d*2.7,y,0,4,.13)
    for j in range(9):
        u=x-2.8+j*.66
        mesh(c if j%2 else 'parchment',[(u,y+.95,3.98),(u+.69,y+.95,3.98),(u+.69,y-1.6,3.14),(u,y-1.6,3.14)],[(0,1,2,3)])
    lamp(x,y-1.6,2.11)
for x,y,c in [(-8,-27,'red'),(3,-30,'green'),(60,12,'red'),(69,12,'green'),(77,12,'red'),(-8,8,'green')]:
    stall(x,y,c)
    onlookers(x,y-2.67,0,4,'home' if x<35 else 'away')
for x,y,a,n in [(-29,-47,0,4),(27,-56,pi,4),(82,-50,0,4),(96,-21,-pi/2,5)]:
    frame(x,y,a)
    for j in range(n):pub(8*j,0,rand(8.7,10.2),pick(['slate','tile','roof']))
frame()
for x,y in [(1,4.7),(-7,-16),(58,6),(71,-28),(-3,-35),(25,-41),(79,2)]:
    post('timber',x,y,.04,.99,.15)
    post('deck',x,y,1.01,.18,1.51,k=14)
    lamp(x,y,1.19,.27)
    for j in range(4):
        a=j*1.57+.42
        cask(x+cos(a)*1.92,y+sin(a)*1.92,.1,.44)
        post('gold',x+cos(a),y+sin(a),1.2,.39,.17)
box('rock',(0,0,-.48),(400,400,.6))
for x,y,a,n in [(-52,16,0,4),(-42,-33,pi/2,10),(-13,48,0,16),(15,-72,0,12),(107,-9,pi/2,9),(-10,68,0,13)]:
    frame(x,y,a)
    for i in range(n):
        if i%7==3:continue
        h=rand(7,12)
        u=i*8
        roof=pick(['slate','roof','tile','brick'])
        box(pick(['brick','plaster','stucco']),(u,6,h/2-.5),(8,12,h+1))
        panel('stucco',[(u-4,h),(u+4,h),(u,h+4)],12,12)
        for d in (-1,1):
            box('beam',(u+d*3.84,-.12,h/2),(.34,.32,h))
            for j in range(8):
                rod(roof,(u+d*j*.56,-.56,h+4.4-j*.56),(u+d*j*.56,12,h+4.4-j*.56),.59,k=6)
        for j in range(3):
            box('beam',(u,-.15,h-3*j),(8,.37,.31))
            for k in (-2,0,2):
                box('beam',(u+k,-.21,h-1.42-3*j),(1.54,.21,2.38))
                box('glass',(u+k,-.34,h-1.42-3*j),(.91,.17,1.67))
        box('brick',(u+2,1.6,h+3),(1.26,1.44,4.4))
        box('stone',(u+2,1.6,h+5.23),(1.57,1.62,.43))
frame()
for x,y,a in [(-12,-16,pi/2),(46,13,0),(8,-37,0),(80,-7,pi/2)]:
    frame(x,y,a)
    for i in [0,14]:post('oak',i,0,0,6.4,.136)
    rope(0,0,6.28,14)
frame()
