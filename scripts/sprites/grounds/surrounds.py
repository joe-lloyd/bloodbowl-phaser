R.seed(7331)
def sides():
    for x,y,a,start in [(0,-51,0,-12),(65,0,pi/2,-52)]:
        frame(x,y,a)
        yield start
    frame()

def behind():
    for x,y,a,start in [(0,29,0,0),(-20,0,pi/2,-78)]:
        frame(x,y,a)
        yield start
    frame()

def outskirts():
    for depth in (90,109,128,147,166,-139,-158,-177):
        for offset in range(-88,117,18):
            u=offset+rand(-4,4)+9*(depth%2)
            v=depth+rand(-4,4)
            yield (u-v)/2,(u+v)/2

def paving_strip(start,width,y,z):
    for j in range(width):
        for i in range(0,84,2):
            box(pick(['rock','ash','road']),(start+i+j%2,y+j,z-.29),(1.96,.97,.56))

def lantern(x,y,z,color):
    post('iron',x,y,z,3.8,.12)
    post('bronze',x,y,z+3.7,.32,.13,.46)
    post(color,x,y,z+4,.91,.39,.45,6)
    post('iron',x,y,z+4.91,.54,.63,.1,6)
    light(F@V((x,y,z+4.13)),165,rgb('4dffda' if color=='soul' else 'ffac49')[:3],.65)

material('road','433942',noise=('706354',1.8,.06))
if kind=='fair':run('town.py')
elif kind in ('keep','bloom','crypt'):run(kind+'.py')
else:run('caverns.py')
if distance:run('distance.py')

def haze():
    for name in data:
        mat=bpy.data.materials[name].copy()
        mat.name='Distant '+name
        nodes=mat.node_tree.nodes
        link=mat.node_tree.links.new
        mix=nodes.new('ShaderNodeMixShader')
        fog=nodes.new('ShaderNodeEmission')
        fog.inputs[0].default_value=rgb('22253c' if night else '303953')
        mix.inputs[0].default_value=.31 if night else .54
        link(nodes.get('Principled BSDF').outputs[0],mix.inputs[1])
        link(fog.outputs[0],mix.inputs[2])
        link(mix.outputs[0],nodes.get('Material Output').inputs[0])
        yield mat.name,data[name]
data=dict(haze())
