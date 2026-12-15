def flag(x,y,z,side,s=1):
    post('oak',x,y,z,2.85*s,.046*s)
    post('gold',x,y,z+2.85*s,.27*s,.09*s,.01)
    for i in range(8):
        def p(j,h):
            return (x+s*j*.195,y+.18*s*sin(j*1.17),z+s*(h+.16*cos(j*.8)-j*.032))
        for j,m in enumerate(['flag_'+side,'white','flag_'+side]):
            u,v=[1.58,2,2.15,2.62][j:j+2]
            mesh(m,[p(i,u),p(i+1,u),p(i+1,v),p(i,v)],[(0,1,2,3)])
def fan(x,y,z,side):
    suit='kit_'+side if R.random()<.54 else pick(['plum','red','cream','mint','yellow','blue','green','brick','coal'])
    h=z+rand(1.02,1.36)
    cap=pick(['iron','silver','bronze','gold','ebony',suit,suit,'oak','copper'])
    post('ebony',x,y,z,.54,.24)
    post(suit,x,y,z+.38,h-z-.57,.25,.365)
    post(pick(['white','gold',suit]),x,y,h-.25,.12,.33,.31)
    post('shade',x,y,h-.13,.31,.225,.21)
    post(cap,x,y,h+.12,.17,.266,.16)
    post(cap,x,y,h+.29,.054,.16,.045)
    post(cap,x,y,h-.14,.13,.2,.24)
    r=R.random()
    if r<.19:
        box('red' if r<.11 else 'yellow',(x,y,h+.344),(.117,.44,.16))
    elif r<.44:
        for i in [-1,1]:
            rod('cream',(x+i*.17,y,h+.16),(x+i*.37,y,h+.395),.096,.01,6)
    else:
        rod(pick(['brick','oak','coal','silver']),(x,y-.19,h),(x,y-.23,h-.39),.161,.04,6)
    pose=R.random()
    for i in [-1,1]:
        a=(x+.265*i,y,h-.35)
        b=(x+i*.406,y-.1,h-.15 if pose<.45 else h-.56)
        c=(x+i*.39,y-.23,h+.43 if pose<.27 else h+rand(-.45,.25))
        rod(suit,a,b,.149,.12,6)
        rod(suit,b,c,.116,.081,6)
        post('clay',*c,.136,.092)
    if pose<.075:
        flag(x+.39,y-.21,h+.26,side,.7)
    elif pose<.18:
        box('flag_'+side,(x,y-.24,h+.53),(1.26,.085,.23))
        for i in [-1,1]:box('white',(x+i*.49,y-.24,h+.53),(.093,.1,.24))
def stand(x0,x1,y,n,base,team,step=.56):
    w=x1-x0
    m='iron' if dark_materials else 'beam'
    for j in range(n):
        z=base+j*step
        box(m,((x0+x1)/2,y+j+.5,z/2-1),(w,1,z+2))
        box('edge' if dark_materials else 'timber',((x0+x1)/2,y+j+.5,z+.02),(w,.96,.095))
        for i in range(int(w)):
            x=x0+i+.49+(j%2)*.13
            if (i%10==0 and w>=14) or R.random()<.058:continue
            fan(x+rand(-.085,.085),y+j+rand(.4,.62),z,team)
    box(m,((x0+x1)/2,y-.12,base*.5),(w,.33,base+1))
    box('gold' if dark_materials else 'oak',((x0+x1)/2,y-.12,base+.56),(w,.39,.115))
    for i in range(round(w/2)):
        x=x0+1+i*2
        post(m,x,y-.16,0,base+.92,.133)
        post('gold',x,y-.16,base+.87,.21,.157,.04)
        if i%2==0:
            z=base+.43
            panel('flag_'+team,[(x-.6,z),(x-.51,z-.73),(x,z-1.14),(x+.51,z-.73),(x+.6,z)],y-.28)
            panel('white',[(x-.26,z-.49),(x,z-.81),(x+.26,z-.49),(x,z-.19)],y-.42)
