S=st['S']
W,H=layout['cols']*S,layout['rows']*S
sewer=kind=='gutter-sewer'
beach=kind=='beach'
death=kind=='deathbowl'
b=st['Builder']()
for n,(_,rgb_value,_) in vn['VENUE_PARTS'].items():
    if bpy.data.materials.get(n):continue
    c=''.join('%02x'%round(255*v**(1/2.2)) for v in rgb_value)
    material(n,c)
material('trim_gold','ffb711',glow=.52)
material('trim_dark','181520')
material('turf_a','233129',noise=('67814b',.65,.094))
material('turf_b','304332',noise=('79994e',.65,.083))
material('apron','382935',noise=('644539',1.2,.11))
material('deck','8b4a2d',noise=('c6834c',1.6,.078))
material('parchment','ffc777',noise=('ffebad',2.4,.046))
material('canvas','d33727',noise=('fb583b',1.3,.09))
material('ivory','967658',noise=('e9c398',.9,.05))
material('lantern','ff9632',glow=5)
material('shadow','212332',noise=('474a5f',1.2,.12))
material('skull','c6a579',noise=('eddaa4',1,.08))
def dotlight(x,y,z,power,color=(1,.29,.055)):
    light(F@V((x,y,z)),power,color,.74)
def lamp(x,y,z,r=.32):
    post('lantern',x,y,z,1.82*r,r,r*.91)
    for dz in [0,1.76*r]:post('iron',x,y,z+dz,.13,1.14*r)
    post('bronze',x,y,z+2*r,.94*r,r*1.14,.13)
    for i in [-1,1]:post('iron',x+i*r,y,z,2*r,.055)
    dotlight(x,y-.51,z+r,155*r)
def cask(x,y,z,r):
    post('deck',x,y,z,1.9*r,r,k=12)
    for i in [.16,1.58]:post('iron',x,y,z+i*r,.18*r,1.04*r,k=12)
    post('timber',x,y,z+1.9*r,.04,r*.85,k=12)
def rope(x,y,z,w):
    def at(j):return (x+w*j/12,y,z-1.42*sin(j*pi/12))
    for j in range(12):
        a,c=at(j),at(j+1)
        rod('beam',a,c,.046,k=5)
        mesh(['red','yellow','white','blue'][j%4],[a,c,V(at(j+.5))-V((0,0,.96))],[(0,1,2)])
def medal(x,y,z,r,m):
    frame(x,y,pi/4)
    for j in range(48):
        a=j*tau/48
        box(m,(r*cos(a),r*sin(a),z),(.124,r*.135,.006),a)
        if j%6:continue
        crest=r*(.94 if j%12==0 else .6)
        mesh(m,[(crest*cos(a),crest*sin(a),z),(-.32*sin(a),.32*cos(a),z),(.26*cos(a),.26*sin(a),z)],[(0,1,2)])
    frame()
def stage():
    frame(-4.37,0,pi/2)
    stand(-H-4,9,0,7,.38,'home',.49)
    frame(W+4.37,0,-pi/2)
    stand(-8,H+4,0,3,.27,'away',.28)
    frame()
    center=W/2
    for team,s in [('home',-1),('away',1)]:
        stand(center-1+(center+1)*min(0,s),center-1+(center+1)*max(0,s),12.12,4,1.43,team,.48)
    frame(0,-H-14.86,pi)
    stand(-W-3,-W/2,0,2,.19,'away',.27)
    stand(-W/2,3,0,2,.19,'home',.27)
    frame()
def paving():
    tones={
        'street':('565361','666273','747180'),
        'gutter-street':('776255','927864','866955'),
        'gutter-sewer':('404c4d','535e5a','485956'),
    }
    for i,c in enumerate(tones[kind]):
        material('pave'+str(i),c,noise=('22242c' if night else '524332',2,.052))
    skip=vn['obstacle_set'](layout,'sewer-pit')
    box('shade',(W/2,-H/2,-2.61),(W+30,H+34,.35))
    for x in range(-5,layout['cols']+5):
        for y in range(-6,layout['rows']+6):
            if (x,y) in skip:continue
            u,v=x*S,-y*S
            inside=0<=x<layout['cols'] and 0<=y<layout['rows']
            zone=vn['end_zone'](layout,x) if inside else None
            box('shade',(u+1.4,v-1.4,-1.23),(S,S,2.38))
            n=3 if inside and not sewer else 2
            step=S/n
            for i in range(n):
                for j in range(n):
                    tile=zone or ('pave'+str(pick([0,1,(x+y)%2*2])) if inside else 'ash')
                    box(tile,(u+(i+.5)*step,v-(j+.5)*step,-.049),(step-.026,step-.031,.139 if sewer else .205))
            if inside and x>0 and y>0:
                post('silver',u,v,.025 if sewer else .056,.012,.071,k=4)
def build_pair():
    if beach:
        sandbar()
    else:paving()
    vn['markings'](b,layout)
    vn['dugouts'](b,layout)
    vn['sideline_walls'](b,R,layout)
    vn['barricades'](b,layout)
    if sewer:vn['pits'](b,R,layout)
    if kind=='gutter-street':vn['stalls'](b,R,layout)
    assert b.dugouts==meta['dugouts']
    b.finish()
    stage()
if not beach:box('void',(25,-20,-4),(450,450,.4))
if not beach and not death:build_pair()
