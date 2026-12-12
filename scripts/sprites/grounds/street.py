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
def bell(x,y,h):
    post('stone',x,y,-3,h+3,3.83,3.17,8)
    for z in [h-7,h-2,h]:
        post('beam',x,y,z,.54,3.84,3.76)
    for j in range(8):
        a=tau*j/8
        u,v=x+3*cos(a),y+3*sin(a)
        box('shade',(u,v,h-4.18),(.39,1.52,3.82),a)
        for i in [-1,1]:
            box('glass',(u+.34*i*sin(a),v-.34*i*cos(a),h-4.2),(.52,.46,3.1),a)
    for j in range(8):post('roof',x,y,h+.46+j*.88,.91,4.4*(1-j/8)**1.43+.13,4.4*(1-(j+1)/8)**1.43)
    post('gold',x,y,h+7.52,1.36,.27,.012)
def streetlights(s,e,y):
    for i in range(s,e+1,8):
        post('iron',i,y,0,6.82,.141)
        post('gold',i,y,6.79,.36,.19,.04)
        if i==e:continue
        for j in range(5):
            def bulb(t):return (i+1.6*t,y,6.72-1.47*sin(t*pi/5))
            rod('beam',bulb(j),bulb(j+1),.038)
            lamp(*bulb(j+.5),.36)
frame()
for i in range(11):pub(i*8-3,21.7,rand(12.54,15.06),pick(['tile','roof','slate','brick']))
streetlights(-4,76,11.93)
frame(-11.56,0,pi/2)
for i in range(4):pub(-22+i*8,5.6,rand(11,14),pick(['tile','roof','slate']))
streetlights(-24,8,-.81)
frame()
bell(79,20,16)
bell(-14,-28,13)
bell(45,23,19)
frame(-11,14,pi/4)
box('rock',(0,2,6),(11,6,16))
for i in [-1,1]:bell(i*5,1,10.33)
disc('bronze',0,-2.86,12.16,4.1)
disc('shade',0,-3.11,12.16,3.73)
for j in range(12):
    a=j*tau/12
    rod('glass',(2.83*cos(a),-3.38,12.16+2.83*sin(a)),(3.43*cos(a),-3.38,12.16+3.43*sin(a)),.141)
for x,z in [(1.26,13.5),(-2.39,13.68)]:rod('gold',(0,-3.54,12.16),(x,-3.54,z),.17)
disc('glass',0,-3.84,12.16,.47)
for i in [-1,1]:lamp(i*2.67,-3,6.83,.56)
frame()
for i in range(4):
    x=1+3.72*i
    for j in range(5):cask(x+rand(-1,1),rand(-32,-26),.05,.69)
for i in range(10):
    x=3.12+i*7.57
    post('iron',x,-H-16,0,2.53,.17)
    lamp(x,-H-16,2.48,.46)
for j in range(140):
    post(pick(['gold','tile','oak']),rand(.2,W),pick([rand(-21.8,-20.56),rand(.86,2.21)]),.053,.019,.112,k=4)
medal(W/2,-H/2,.067,3.6,'bronze')
def stall(x,y,c):
    box('beam',(x,y,.78),(5.54,2.38,1.55))
    for k in range(5):cask(x-2.1+1.06*k,y,1.58,.44)
    for d in [-1,1]:post('timber',x+d*2.7,y,0,4,.13)
    for j in range(9):
        u=x-2.8+j*.66
        mesh(c if j%2 else 'parchment',[(u,y+.95,3.98),(u+.69,y+.95,3.98),(u+.69,y-1.6,3.14),(u,y-1.6,3.14)],[(0,1,2,3)])
    lamp(x,y-1.6,2.11)
for x,y,c in [(-7,-27,'red'),(2,-31,'green'),(10,-31,'red'),(68,9,'red'),(76,9,'green'),(5,9,'green')]:stall(x,y,c)
for x,y,a,n in [(-12,-35.61,0,18),(84,-34,pi/2,10)]:
    frame(x,y,a)
    for i in range(n):
        u=i*5
        box('beam',(u,0,.49),(4.9,1.24,1))
        box('deck',(u,0,.92),(4.96,1.32,.19))
        for j in range(13):
            v=rand(-.4,.4)
            post(pick(['pine','leaf']),u+j*.35-2.1,v,1,rand(.41,.84),.41,.29)
            post(pick(['red','yellow','white']),u+j*.35-2.1,v,1.43,.34,.15)
        if i%2==0:lamp(u,0,1.64,.52)
frame()
