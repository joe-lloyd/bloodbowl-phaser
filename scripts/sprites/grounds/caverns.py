abyss=kind=='deathbowl'
magic=kind=='spire'
material('basin','231626',noise=('504059',.51,.21))
material('vein','4f184f' if magic else '6b160e',glow=1.03,noise=('c82799' if magic else 'f3450d',.29,.34))
material('geode','331555',.25,glow=.36,noise=('a03691',.72,.1))
material('glint','c473fe',glow=2.1)
box('vein',(26,-21,-9.6),(820,820,1))
def basalt(x,y,h,r):
    m=pick(['basin','rock','rock','ash'])
    post(m,x,y,-10,h+10,r*1.14,r,6)
    post(m,x,y,h,.44,r,r*.79,6)
    post('basin',x,y,h+.44,.15,r*.8,r*.77,6)

def outcrop(x,y,h,r):
    basalt(x,y,h,r)
    for i in range(10):
        a=i*tau/10
        d=r*rand(.88,1.34)
        basalt(x+cos(a)*d,y+sin(a)*d,rand(-8,h),r*rand(.24,.56))

def shards(x,y,z,r):
    for i in range(7):
        a=i*2.4
        w=rand(.44,.8)*r
        p=V((x+cos(a)*r,y+sin(a)*r,z))
        q=p+V((cos(a)*1.61,sin(a)*1.61,rand(1.7,5.2)))*r
        rod('geode',p,q,w,w*.69,5)
        rod('glint' if i%3==0 else 'violet',q,q+(q-p)*.33,w*.69,.006,5)
    light(F@V((x,y,z+r)),350*r,(.65,.016,.68),1.3)

def causeway(x,y,length,z):
    for i in range(length):
        box('rock',(x,y+i,z-.61),(5.5,.98,1.18))
        for sign in (-1,1):
            u=x+sign*2.53
            box('iron',(u,y+i,z),(.46,.97,.36))
            if i%4==0:
                post('bronze',u,y+i,z-.42,1.67,.24,.14)
                post('soul' if magic else 'fire',u,y+i,z+1.23,.26,.18)
            if i%8==0:post('basin',u,y+i,-10,9+z,.92,.72)
    for u in (x-2.53,x+2.53):
        rod('iron',(u,y,z+.98),(u,y+length,z+.98),.085)

def conduit(x,y,z,length):
    for dy in [0,2.1]:
        v=y+dy
        rod('bronze',(x,v,z),(x+length,v,z),.89,k=12)
        for i in range(0,length,3):
            rod('iron',(x+i,v,z),(x+i+.38,v,z),1.05,k=12)
            rod('gold',(x+i+.36,v,z),(x+i+.48,v,z),1,k=12)
            if i%9==0:post('rock',x+i,v,-10,10+z,1.05,.73)

def pylon(x,y,h):
    post('basalt',x,y,-9,h+9,3.74,2.31)
    for z in [h-4,h-1,h]:
        post('bronze',x,y,z,.48,2.78)
    for i in range(8):
        a=i*pi/4
        post('iron',x+2.42*cos(a),y+2.42*sin(a),h-.6,3,.54,.07)
    brazier(x,y,h+.47,1.46)

def chains(x,y,length,z):
    def at(j):return (x+j,y,z-4.3*sin(j*pi/length))
    for j in range(length):
        rod('iron',at(j),at(j+1),.23)
        disc('bronze',*at(j),.35,.27,8)

def manse(x,y,h):
    outcrop(x,y,0,6)
    box('onyx',(x,y,h/2),(9.5,8,h))
    for z in range(0,h,5):
        box('violet',(x,y,z),(11,9,.71))
        box('silver',(x,y,z+.43),(11,9,.12))
        for d in [-3,0,3]:
            u=x+d
            panel(pick(['glint','soul','violet']),[(u-1,z+1),(u+1,z+1),(u+1,z+3),(u,z+4.4),(u-1,z+3)],y-4.1)
            arc('silver',u,y-4.31,z+2,1.22,2.77,.093)
            box('onyx',(u,y-4.39,z+2.71),(.19,.13,3.55))
    if h==10:
        post('violet',x,y,h,4.4,6.8,2.4)
        for j in range(8):
            a=j*pi/4
            rod('silver',(x+6.6*cos(a),y+6.6*sin(a),h),(x,y,h+7),.22,.04)
        gem(x,y,h+4.4,5,'glint')
    else:
        panel('violet',[(x-5.8,h),(x+5.8,h),(x,h+7)],y+4,8.1)
        gem(x,y-4.41,h+.45,4,'glint')
    for i in [-1,1]:
        fang(x+i*4.29,y-4,h-3,1.27,i)
        if h==5:fang(x+i*3.1,y-4,h,1.5,-i)
    halo(x,y-6,h,1300)

def shrine(x,y,h):
    post('porphyry',x,y,-9,h+9,6.33,4.81)
    for z in range(2,h,4):
        post('bronze',x,y,z,.51,5.63)
        for j in range(8):
            a=j*pi/4
            box('fire',(x+5*cos(a),y+5*sin(a),z-1.6),(1.04,.63,2.09),a)
    for i in [-1,1]:
        u=x+i*6.46
        rod('iron',(x+i*3,y,h-4),(u,y,h+3),1.66,1.07)
        rod('ivory',(u,y,h+3),(x+i*4,y,h+8),1.09,.02)
    disc('shade',x,y-4.7,h-1,4.29,.94)
    disc('blaze',x,y-5.72,h-1,2.1)
    disc('shade',x,y-5.93,h-1,1.68)
    for j in range(8):
        a=j*pi/4
        rod('blaze',(x,y-6.2,h-1),(x+3.49*cos(a),y-6.2,h-1+3.49*sin(a)),.26,.11)
    brazier(x,y,h,2.17)

def ruin(x,y,h):
    outcrop(x,y,-1,7)
    box('basalt',(x,y,h/2-1),(11,9,h+2))
    for j in range(5):
        u=x+j*2.15-4.3
        box('porphyry',(u,y-4.64,h/2-1),(2.09,.64,h+rand(1,3)))
        box(pick(['blaze','glass','shade']),(u,y-5,h-2.12),(.66,.32,2.92))
        if j%2==0:
            rod('iron',(u,y-5,-1),(u+rand(-2,2),y-6,h+rand(2,7)),.82,.05,5)
    box('bronze',(x,y-5,h-4.1),(11,.43,.32))
    for i in [-1,1]:
        for j in range(8):
            if R.random()<.23:continue
            u,z=x+i*j*.81,h+4.9-j*.64
            rod(pick(['brick','porphyry','iron']),(u,y-5,z),(u,y+5,z),.71,k=5)
        panel('red',[(x+i*2,h),(x+i*4,h+1),(x+i*3,h-rand(3,7))],y-5.45)
    if R.random()<.48:brazier(x,y,h+3,1.53)
    else:box('lava',(x,y,h),(7,6,.35))
    dotlight(x,y-6,h-2,510)

def district(start):
    paving_strip(start,8,7,.21)
    box('basin',(start+41,10,-4),(88,10,8))
    for i in range(8):
        x=start+i*12
        if magic:
            if start==0 or i%3:manse(x,25,[10,15,5,10,15,10,5,15][i])
            else:crystal(x,21,rand(14,24),3.29)
            if i%2 and start<0:shards(x,5,0,1.75)
            else:causeway(x,-2,11,.16)
            lantern(x+4,13,.22,'soul')
        else:
            if i%3==1:shrine(x,19,pick([8,11,14]))
            elif i%3==2:ruin(x,22,rand(3,6))
            else:ruin(x,26,rand(7,15))
            if i%3==0:pylon(x,5,rand(5,11))
            else:chains(x-12,5,12,4)
            if i%2:causeway(x,-3,12,.2)
        for j in range(5):fan(x+rand(-5,5),rand(8,12),.22,pick(seats))
        if magic and i in (0,3,6):
            for j in range(13):
                u=x+j
                z=10-2.8*sin(pi*j/12)
                box('onyx',(u,19,z),(1.05,2.4,.74))
                post('silver',u,17.92,z,1.76,.11)
                gem(u,17.92,z+1.76,.75)
        if magic and start==0:
            for y in (38,51,64):manse(x+rand(-1,1),y,pick([10,15,20]))
        elif i%2:basalt(x,38,12,6)
        elif magic:shards(x,36,0,2.35)
        else:ruin(x,36,rand(10,18))

def tenement(x,y,h):
    basalt(x,y+8,h+2,5)
    box('rock',(x,y,h/2-3),(10,7,h+6))
    for z in range(0,h,4):
        box('bronze',(x,y,z),(11,9,.71))
        for j in [-3,0,3]:
            box('iron',(x+j,y-3.63,z+2),(2.64,.52,3.5))
            box(pick(['glass','glass','fire','coal']),(x+j,y-3.92,z+2),(1.71,.19,2.32))
            box('bronze',(x+j,y-4.1,z+2),(.27,.31,2.6))
    box('copper',(x,y,h),(11.5,9,.81))
    for d in [-1,1]:post('iron',x+4*d,y-3.63,-3,h+4,.41)
    if R.random()<.48:stack(x,y,h+4,1.25)
    else:cog(x,y-4,h,1.86)

def highlands(start):
    if magic and start==0:return district(start)
    for i in range(70):
        x,y=rand(start-10,start+108),rand(45,85)
        if kind=='forge' and start<0 and x>-3:continue
        h=rand(-6,15)
        basalt(x,y,h,rand(2,7))
        if magic and i%6==0:shards(x,y,h,rand(.6,2.1))
    if abyss or magic:district(start)
    else:
        conduit(start,5,1,93)
        if start==0:
            for i in range(-1,5):tenement(i*12,43,20)
        for i in range(9):
            x=start+11*i
            if start<0 and x>-21:continue
            tenement(x,26,pick([8,12,16,20]))
            if i%3:tenement(x,12,pick([4,8,12]))
            else:stack(x,12,15,2.7)

def rim(start):
    if magic and start==-52:
        box('basin',(-12,-10,-4),(90,12,8))
        paving_strip(-55,11,-15,.21)
        for i in range(8):
            x=30-i*12
            causeway(x,-9,10,.17)
            lantern(x,-15,.22,'soul')
            frame(87,x,pi/4)
            manse(0,0,5 if x<5 else 10)
            manse(10,-10,pick([10,15]))
            frame(65,0,pi/2)
        return
    for i in range(37):
        basalt(start+i*2,-.25,rand(-6,-2.62),rand(1.2,2.24))
    for i in range(88):
        x,y=rand(start-37,start+78),rand(-74,-15)
        h=rand(-8,1)
        basalt(x,y,h,rand(1.5,5))
        if magic and i%6==0:shards(x,y,h,rand(.8,1.81))
    for i in range(4):
        x=start+2+i*22
        outcrop(x,-19,-2,6)
        if abyss:
            causeway(x,-19,20,-2)
            if i==1:ruin(x,-27,6.34)
            else:pylon(x,-19,rand(3,6))
            if i<3:chains(x,-19,22,2)
        elif magic:
            causeway(x,-19,20,-1.42)
            if i%3:shards(x,-19,-2,1.83)
            else:manse(x,-26,5)
        else:
            stack(x,-19,rand(3,6),2.28)
            cog(x,-22,.4,2.22)
            for k in [-1,1]:
                u=x+k*1.41
                rod('bronze',(u,-19,-1.7),(u,0,-1.7),1)
                for j in range(1,19,3):
                    rod('iron',(u,-j,-1.7),(u,-j-.43,-1.7),1.14)
    if kind=='forge':conduit(start-32,-9,-3.9,122)

if abyss:
    box('rock',(29.4,-29.4,-5.7),(91,91,8.1))
    for x,y,a in [(0,28,0),(-28,0,pi/2)]:
        frame(x,y,a)
        highlands(-15 if a==0 else -92)
    for x,y,a in [(0,-75,0),(75,0,pi/2)]:
        frame(x,y,a)
        rim(-14 if a==0 else -74)
else:
    box('rock',(28,-16,-6.8),(72,69,7))
    for start in behind():highlands(start)
    for start in sides():rim(start)
frame()
for i in range(90):
    x,y=rand(-87,-17),rand(24,93)
    h=rand(-7,12)
    basalt(x,y,h,rand(2,6))
    if magic and i%4==0:shards(x,y,h,1.4)
if kind=='forge':
    for x in range(-82,-10,11):tenement(x,34,pick([8,12,16,20]))
    run('rail.py')

elif magic or abyss:
    frame(-34,34,pi/4)
    for x in range(-24,25,12):
        if magic and x%24==0:shards(x,3,5,2.71)
        elif magic:manse(x,3,pick([5,10,15]))
        else:ruin(x,3,rand(7,11))
    frame()
    if magic:manse(-9,42,10)
