source=Path(inputs[0]).resolve()
forge=dark_materials
fires=[]
if kind not in ('fair','forge'):run(source/'grounds.py')
run(source/'pitch.py')
run(source/'crowd.py')
run(source/(kind+'.py'))
del data['void']
frame()
