frame(-61,9,.14)
box('rock',(-16,0,5),(100,4,2))
for x in range(-65,35):
    box('timber',(x,0,6.1),(.43,3,.25))
    if x%8==4:
        post('ash',x,0,-10,15,3.8,1.9)
        lantern(x,-1.84,6,'glass')
for i in [-1,1]:
    box('edge',(-16,.78*i,6.27),(100,.18,.18))
    rod('bronze',(-66,1.92*i,5.6),(34,1.92*i,5.6),.34)
box('rock',(36,1,5),(9,14,23))
box('shade',(31.35,0,8),(.6,4,4))
rod('shade',(31,0,10),(32,0,10),2,k=16)
box('ash',(3,6,-.84),(54,9,16))
for x in range(-24,30,6):
    for y in [4,10]:
        post('bronze',x,y,7,4.7,.18)
        disc('glass',x,y,10,.39)
        for i in [-1,1]:rod('iron',(x,y,9),(x+i*3,y,11.7),.12)
    for i in range(10):
        a,b=pi*i/10,pi*(i+1)/10
        def rib(t):return (x,7+3.5*cos(t),11.7+1.9*sin(t))
        u,v=rib(a),rib(b)
        rod('gold',u,v,.11)
        mesh('green' if i%4 else 'bronze',[u,v,V(v)+V((6,0,0)),V(u)+V((6,0,0))],[(0,1,2,3)])
    for i in range(5):fan(x+i+rand(.1,.8),rand(2,5),7.16,pick(seats))
F=F@Matrix.Translation((13,0,3.82))@Matrix.Scale(.4,4)
for x in range(-100,18,13):
    box('brick',(x,0,9.23),(12,5.2,.96))
    for j in [-4,0,4]:
        disc('iron',x+j,-1.84,8,1.65,.87)
        disc('bronze',x+j,-2.73,8,1.33,.16)
        disc('gold',x+j,-2.9,8,.52)
    if x==17:break
    box('green',(x,0,11.44),(11.7,5,4))
    box('iron',(x,0,13.66),(12,5.73,.63))
    for j in range(5):box('glass',(x-4+j*2,-2.51,11.68),(1.41,.2,1.67))
box('bronze',(13,0,12.16),(4,5,5))
box('glass',(13,0,13),(2.9,5.14,1.73))
box('iron',(13,0,14.95),(5.5,6,.78))
rod('iron',(15,0,11.71),(24,0,11.71),2.27,k=12)
for i in range(15,25,2):rod('gold',(i,0,11.71),(i+.31,0,11.71),2.36,k=12)
rod('fire',(24,0,11.71),(24.5,0,11.71),.94)
post('iron',21,0,13,4,1,.77)
post('bronze',21,0,17,1.6,.89,1.5)
post('lava',21,0,18.6,.21,1.22)
heat(24,-1,12)
frame()
