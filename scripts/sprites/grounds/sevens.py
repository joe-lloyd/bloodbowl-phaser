if kind=='bloodbowl':
    for name,(style,color,side) in st['PARTS'].items():
        if name in bpy.data.materials:continue
        tint=''.join('%02x'%round(255*v**(1/2.2)) for v in color)
        material(name,tint,glow=1 if style=='flat' else 0)
    dugouts,screen=st['build']('corners')
    assert dugouts==meta['dugouts']
    bpy.data.objects['ground'].hide_render=True
    box('sand',(28,-16,-.51),(65,63,.9))
    box('rock',(27,-15,-1.7),(68,65,3))
    for x,y,a in [(-6,-48,0),(61,-48,pi/2)]:
        frame(x,y,a)
        for i in range(34):box('stone',(i*2,0,-1.7),(1.96,1.3,3.2))
else:
    source=Path(inputs[0]).resolve()
    forge=night
    fires=[]
    if kind not in ('fair','forge'):run(source/'grounds.py')
    run(source/'pitch.py')
    run(source/'crowd.py')
    run(source/(kind+'.py'))
    del data['void']
