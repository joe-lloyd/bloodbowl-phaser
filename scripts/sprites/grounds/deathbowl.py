lo,hi=arena['outline'](layout)
far,near=(lo-.5)*S,(hi+1.5)*S
vn['gbox'](b,'apron',lo-.5,lo-.5,hi+1.5,hi+1.5,-2,0)
for part in ['turf','lines','dugouts']:arena[part](b,layout)
b.finish()
material('basalt','231f31',noise=('57495a',.91,.083))
material('porphyry','512424',noise=('af5633',1.33,.16))
material('blaze','ff4205',glow=5)
def brazier(x,y,z,r):
    post('iron',x,y,z,1.3*r,.57*r,1.13*r)
    post('gold',x,y,z+r,.2*r,1.19*r)
    post('hot',x,y,z+1.28*r,.21*r,.97*r)
    for i in range(13):
        a=tau*i/13
        p=V((x+cos(a)*r*.62,y+sin(a)*r*.62,z+r*1.36))
        q=p+V((rand(-.4,.4),rand(-.41,.4),rand(.69,2.4)))*r
        rod('fire' if i%2 else 'blaze',p,q,.39*r,.012,6)
    dotlight(x,y-.7,z+r*2,1120*r)
def arch(x,z):
    disc('shade',x,.04,z,3.8,.24)
    box('shade',(x,0,z/2),(7.6,.41,z))
    for j in range(13):
        def p(a,r):return (x+r*cos(a*pi/13),z+r*sin(a*pi/13))
        r=4.98 if j==6 else 4.65
        panel('ivory' if j==6 else 'stone',[p(j,3.76),p(j,r),p(j+.984,r),p(j+.984,3.76)],-.19,.63)
    for j in range(-5,6):
        h=z+sqrt(3.85**2-(j*.69)**2)
        post('edge',x+j*.69,-.38,1,h-1,.073)
    box('lava',(x,-.31,z-3),(7.3,.14,.67))
def colonnade(side):
    for i in range(8):
        x=5.5+11*i
        box('basalt',(x,2.05,6),(11,4.2,17))
        arch(x,8.35)
        for z,m in [(13.43,'stone'),(13.89,'bronze'),(14.55,'rock')]:
            box(m,(x,1.9,z),(11,5.75,.39))
        for j in range(5):box('stone',(x+j*2.2-4.4,-.17,15.23),(1.43,1.47,1.04))
        for j in range(2):
            u=x+2.56*j-1.28
            panel('flag_'+side,[(u-1,12.41),(u-1,7.02),(u,6.17),(u+1,7.02),(u+1,12.41)],-.88)
            panel('gold',[(u,11.67),(u-.63,10.48),(u,8.02),(u+.63,10.48)],-1)
        rod('gold',(x-2.7,-1,12.37),(x+2.7,-1,12.37),.09)
    for i in range(9):
        x=11*i
        post('porphyry',x,-.81,-2,16,1.51,1.22,10)
        for z in [4.23,5.12,12.82,13.54]:
            post('bronze',x,-.81,z,.47,1.59,1.68)
        brazier(x,-.81,14,1.08)
        if i%2:flag(x,2,14.73,side,1.39)
frame()
stand(far,near,-far,8,1.2,'north',.52)
frame(far,0,pi/2)
stand(-near,-far,0,8,1.2,'west',.52)
frame(near,0,-pi/2)
stand(far,near,0,3,.18,'east',.28)
frame(0,-near,pi)
stand(-near-3,-far,0,3,.18,'south',.28)
frame(far,-far+10)
colonnade('north')
frame(far-10,-near,pi/2)
colonnade('west')
frame(far-3,-far+3,pi/4)
box('rock',(0,4.1,7),(16,7.8,19))
def cranium():
    post('skull',0,0,8,5.4,4.85,5.57,16)
    post('skull',0,0,13.4,2.88,5.57,4.42,16)
    post('skull',0,0,16.28,1.31,4.42,2.31,16)
    box('shade',(0,-3.91,6.33),(6.34,2,4.93))
    for s in [-1,1]:
        a=V((s*4,0,12.5))
        for j,(u,v,w,r,t) in enumerate([(7,-.72,12,2.13,1.63),(9.46,-1.62,13,1.63,1.21),(11,-1.77,15,1.21,.77),(11.36,-1.42,17.92,.77,.03)]):
            q=V((s*u,v,w))
            rod('ivory' if j else 'gold',a,q,r,t,12)
            a=q
        post('skull',s*3.47,-2.61,7.49,2.31,1.26,1.95)
        panel('shade',[(s*.49,11),(s*4.25,12.46),(s*3.62,9.43),(s*2.16,8.9),(s*.91,9.24)],-5.48,.39)
        panel('blaze',[(s*1.01,10.76),(s*3.69,11.72),(s*2.1,9.57)],-5.89,.2)
        disc('hot',s*2.23,-6.11,10.64,.35)
        rod('ivory',(s*.36,-5.62,11.48),(s*4.71,-4.94,13.18),.6,.81)
        dotlight(s*2.3,-6.38,10.59,103)
        for i in range(3):
            post('skull',s*(.47+i*.96),-5.36,5.31-.38*i,2.98+.38*i,.37,.59)
        post('basalt',s*6.86,-2,-2,9,1.63)
        brazier(s*6.86,-2,7,1.24)
    panel('shade',[(-.64,8.34),(0,10.18),(.64,8.34)],-5.51,.3)
cranium()
frame()
medal(W/2,-H/2,.024,4.37,'paint')
frame(far-3,-far+3,pi/4)
for i in range(-3,4):
    x=i*1.72
    z=16.78-.116*x*x
    v=-4.09+.105*x*x
    post('bronze',x,v,z-1.05,1.94,.76,.81)
    post('gold',x,v,z+.89,1.83 if i else 2.48,.81,.016)
    disc('blaze',x,v-.78,z,.207)
for s in [-1,1]:
    post('iron',s*7.75,3,7,10.48,1.16)
    post('gold',s*7.75,3,17.48,1.59,1.13,.025)
for x,y,a,side in [(near,-near,-pi/2,'east'),(far,-near,pi,'south')]:
    frame(x,y,a)
    length=near-far
    for z,m in [(-1.3,'bronze'),(-.46,'iron'),(.49,'gold')]:
        box(m,(-length/2,3.19,z),(length,.44,.21))
    for j in range(16):
        u=-length*(j+.5)/16
        box('flag_'+side,(u,3.2,.06),(4.68,.22,.85))
        post('bronze',u+2.55,3.24,-1.47,2.67,.33)
        if j%3==0:lamp(u+2.55,3.24,1.19,.47)
frame()
