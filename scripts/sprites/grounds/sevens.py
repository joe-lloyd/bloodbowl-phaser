source=Path(inputs[0]).resolve()
forge=dark_materials
fires=[]
if kind not in ('fair','forge'):run(source/'grounds.py')
run(source/'pitch.py')
run(source/'crowd.py')
run(source/(kind+'.py'))
del data['void']
frame()
if night and kind=='fair':
    for x,y,a,start,count in [(0,0,0,-4,8),(8,0,pi/2,-46,7)]:
        frame(x,y,a)
        for i in range(count+1):
            u=start+i*8
            post('iron',u,16.56,7.23,1.14,.08)
            post('glass',u,16.56,6.42,.84,.38,.45,6)
            for z in [6.36,7.24]:post('bronze',u,16.56,z,.14,.48)
            light(F@V((u,15.92,6.65)),280,(1,.38,.07),.74)
    frame()
