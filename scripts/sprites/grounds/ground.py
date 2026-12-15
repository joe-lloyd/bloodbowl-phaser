import sys,runpy,random,json
from math import sin,cos,pi,tau,sqrt
from mathutils import Vector as V, Matrix
from pathlib import Path
import bpy
root=Path(__file__).parent
kind,quality,directory,*inputs=sys.argv[sys.argv.index('--')+1:]
sevens=kind in ('fair','keep','bloom','forge','crypt','spire')
indoors=kind in ('deathbowl','gutter-sewer','forge','spire')
dark_materials=indoors or kind in ('street','crypt')
alternate='--alternate' in inputs
if alternate and indoors:raise ValueError(f'{kind} has no daylight pass')
if alternate:inputs.remove('--alternate')
night=dark_materials != alternate
proof=quality=='proof'
out=Path(directory)/kind
out.mkdir(exist_ok=True)
distance=quality=='distance'
if quality not in ('proof','full','distance'):raise ValueError(quality)
arena=runpy.run_path(str(root.parent/'deathbowl.py'))
vn=arena['vn']
st=vn['st']
if not sevens:layout=vn['load_layout'](out.parent/'layouts.json',kind)
meta=json.loads((out.parent/(kind+'.json')).read_text())
size=meta['sizes']['lo']
width,height=size['width'],size['height']
ox,oy=size['origin']
seats=arena['SEATS'] if kind=='deathbowl' else ('home','away')
codes=dict(zip(seats,[(1,0,0),(0,1,0),(0,0,1),(1,1,1)]))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.engine='CYCLES'
pref=bpy.context.preferences.addons['cycles'].preferences
pref.compute_device_type='OPTIX'
pref.refresh_devices()
for d in pref.devices:
    d.use=d.type=='OPTIX'
assert any(d.use for d in pref.devices)
sc.cycles.device='GPU'
sc.cycles.samples=4 if proof else 22
sc.cycles.max_bounces=3
sc.cycles.diffuse_bounces=2
sc.cycles.use_denoising=True
sc.cycles.use_adaptive_sampling=True
sc.cycles.adaptive_threshold=.035
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.render.resolution_x=width
sc.render.resolution_y=height
sc.render.resolution_percentage=42 if proof else 100
sc.render.image_settings.file_format='PNG'
sc.render.image_settings.color_mode='RGB'
sc.render.image_settings.compression=15
sc.render.film_transparent=False
R=random.Random(492)
pick=R.choice
rand=R.uniform
def obj(name,data):
    ob=bpy.data.objects.new(name,data)
    sc.collection.objects.link(ob)
    return ob
cam=obj('Match',bpy.data.cameras.new('Match'))
cam.data.type='ORTHO'
cam.data.ortho_scale=width/25
cam.rotation_euler=(pi/3,0,pi/4)
cam.location=cam.rotation_euler.to_matrix()@V(((width/2-ox)/25,(oy-height/2)/25,250))
cam.data.clip_end=500
sc.camera=cam
sc.world=bpy.data.worlds.new('sky')
sc.world.color=(.055,.087,.19) if night else (.39,.51,.73)
def light(p,power,c,r=1,kind='POINT'):
    l=bpy.data.lights.new('Light',kind)
    l.energy=power*1.7 if night and kind=='POINT' and r<5 else power
    l.color=c
    ob=obj('Light',l)
    ob.location=p
    if kind=='SUN':
        l.angle=r
        ob.rotation_euler=(-V(p)).to_track_quat('-Z','Y').to_euler()
    else:l.shadow_soft_size=r
if night and kind=='beach':
    sc.world.color=(.025,.06,.17)
    light((-4,-5,9),1.1,(.21,.46,1),.10,'SUN')
    light((6,5,4),.4,(.21,.46,1),.3,'SUN')
else:
    sun=1.55 if night else 5.2
    if sevens:sun=1.5 if night else 7
    if indoors:sun=1.12
    light((-4,-5,9),sun,(.65,.83,1) if night else (1,.83,.57),.10,'SUN')
    light((6,5,4),.58 if night else 1.15,(.46,.65,1),.3,'SUN')
def rgb(h):
    return tuple((v/255)**2.2 for v in bytes.fromhex(h))+(1,)
def material(n,c,metal=0,glow=0,noise=None):
    m=bpy.data.materials.new(n)
    m.use_nodes=True
    nd=m.node_tree.nodes
    link=m.node_tree.links.new
    p=nd.get('Principled BSDF').inputs
    p['Base Color'].default_value=rgb(c)
    p['Metallic'].default_value=metal
    p['Roughness'].default_value=.38 if metal else .73
    if glow:
        p['Emission Color'].default_value=rgb(c)
        p['Emission Strength'].default_value=glow
    if noise:
        alt,scale,bump=noise
        a=nd.new('ShaderNodeTexNoise')
        a.inputs['Scale'].default_value=scale
        a.inputs['Detail'].default_value=6
        a.inputs['Roughness'].default_value=.72
        link(nd.new('ShaderNodeTexCoord').outputs['Object'],a.inputs[0])
        b=nd.new('ShaderNodeValToRGB')
        for e,v,h in zip(b.color_ramp.elements,(.3,.7),(c,alt)):
            e.position=v
            e.color=rgb(h)
        link(a.outputs[0],b.inputs[0])
        link(b.outputs[0],p['Base Color'])
        if glow:link(b.outputs[0],p['Emission Color'])
        bn=nd.new('ShaderNodeBump')
        bn.inputs['Strength'].default_value=.46
        bn.inputs['Distance'].default_value=bump
        link(a.outputs[0],bn.inputs['Height'])
        link(bn.outputs[0],p['Normal'])
    return m
for n,c in dict(shade='151825',ebony='251e24',beam='50312a',oak='95532b',cream='ffe1a3',white='fff0c8',
    slate='314058',green='36635b',tile='ae4224',copper='bf6330',brick='773323',pine='1b463b',leaf='35704c',sprig='669046',
    red='bb213a',blue='175391',yellow='f5ae25',plum='672c54',mint='14817b',coal='242439',clay='7d5234',
    dug_floor='29202a',dug_tile='495064' if dark_materials else '996440',wall='333044',trim_ko='ffba32',trim_injured='d72924',trim_off='9f61dc',
    label='ffe1a7',line='fff4ce',paint='928970' if dark_materials else 'a7ac68',dark='10111b').items():
    material(n,c,glow=1.1 if n in ['line','label','trim_ko','trim_injured','trim_off'] else 0)
for n,c in [('iron','434554'),('edge','828598'),('gold','efa437'),('bronze','b26636'),('silver','d3c7ac')]:
    material(n,c,.58,noise=('3f2423' if n=='bronze' else c,2,.018))
for n,c,d in [('rock','242432','515263'),('stone','565061','99968a'),('ash','2e2f3c','63584a'),('sand','955c35','d4a266'),
              ('moss','29492f','759047'),('timber','422623','b5682e')]:
    material(n,c,noise=(d,1.3,.12))
for side in seats:
    for part in ('trim','kit','flag','zone'):
        material(part+'_'+side,'eeeeee' if part!='zone' else 'aaaaaa',glow=.22)
material('fire','ff7414',glow=6)
material('hot','ffce48',glow=7)
material('glass','ffb741',glow=4.4 if night else 2.3)
material('lava','9a1201',glow=3.6,noise=('ff8c09',.65,.12))
material('void','070916' if night else '090e14')
data={}
F=Matrix.Identity(4)
def frame(x=0,y=0,a=0):
    global F
    F=Matrix.Translation((x,y,0))@Matrix.Rotation(a,4,'Z')
def mesh(m,vs,fs):
    verts,faces=data.setdefault(m,([],[]))
    off=len(verts)
    verts.extend(F@V(v) for v in vs)
    faces.extend(tuple(off+k for k in f) for f in fs)
def prism(m,lo,hi):
    k=len(lo)
    fs=[tuple(reversed(range(k))),tuple(range(k,k*2))]
    fs.extend((i,(i+1)%k,(i+1)%k+k,i+k) for i in range(k))
    mesh(m,lo+hi,fs)
def box(m,p,s,rot=0):
    x,y,z=p
    w,d,h=[a/2 for a in s]
    face=[(x+i*cos(rot)-j*sin(rot),y+i*sin(rot)+j*cos(rot)) for i,j in [(-w,-d),(w,-d),(w,d),(-w,d)]]
    prism(m,[(a,b,z-h) for a,b in face],[(a,b,z+h) for a,b in face])
def rod(m,a,b,r,t=None,k=8):
    a,b=V(a),V(b)
    mat=(b-a).to_track_quat('Z','Y').to_matrix()
    ring=[mat@V((cos(tau*(i+.5)/k),sin(tau*(i+.5)/k),0)) for i in range(k)]
    prism(m,[a+v*r for v in ring],[b+v*(r if t is None else t) for v in ring])
def post(m,x,y,z,h,r,t=None,k=8):
    rod(m,(x,y,z),(x,y,z+h),r,t,k)
def panel(m,pts,y,d=.12):
    prism(m,[(x,y,z) for x,z in pts],[(x,y-d,z) for x,z in pts])
def disc(m,x,y,z,r,d=.18,k=24):
    rod(m,(x,y,z),(x,y-d,z),r,k=k)
def bake():
    for m,(vs,fs) in data.items():
        me=bpy.data.meshes.new(m)
        me.from_pydata(vs,[],fs)
        me.materials.append(bpy.data.materials[m])
        ob=obj(m,me)
        if len(vs)<58000 and m in ['iron','edge','bronze','gold','stone','rock','ash','beam','timber','oak','wall','dug_tile','slate','tile','copper']:
            mod=ob.modifiers.new('Edges','BEVEL')
            mod.width=.038
            mod.segments=2
            mod.harden_normals=True
def run(file):
    exec((root/file).read_text(),globals())
if sevens:
    run('sevens.py')
else:
    run('terraces.py')
    run('field.py')
    run('works.py' if kind.startswith('gutter') else kind+'.py')
if sevens or kind=='deathbowl':
    bake()
    data.clear()
    frame()
    run('surrounds.py')
bake()
print('geometry',sum(len(v) for v,f in data.values()),flush=True)
def render(name):
    sc.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
if night:
    sc.use_nodes=True
    gr=bpy.data.node_groups.new('Lights','CompositorNodeTree')
    sc.compositing_node_group=gr
    gr.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
    r=gr.nodes.new('CompositorNodeRLayers')
    y=gr.nodes.new('CompositorNodeGlare')
    y.inputs['Type'].default_value='Fog Glow'
    y.inputs['Quality'].default_value='High'
    y.inputs['Threshold'].default_value=1.6
    y.inputs['Strength'].default_value=3.8 if kind in ('gutter-sewer','fair','beach','keep') else 2.4
    y.inputs['Saturation'].default_value=1.28
    y.inputs['Size'].default_value=.49
    o=gr.nodes.new('NodeGroupOutput')
    gr.links.new(r.outputs[0],y.inputs[0])
    gr.links.new(y.outputs[0],o.inputs[0])
if distance:
    cam.location+=cam.rotation_euler.to_matrix()@V((0,0,320))
    cam.data.clip_end=1200
    sc.cycles.samples=7
    sc.render.resolution_x=1792
    sc.render.resolution_y=2048
    cam.data.ortho_scale=sc.render.resolution_y*4/25
if quality=='full':bpy.ops.wm.save_as_mainfile(filepath=str(out/(kind+'.blend')),compress=True)
render(quality)
if quality=='full':
    sc.render.use_compositing=False
    sc.render.dither_intensity=0
    sc.view_settings.look='None'
    sc.view_settings.view_transform='Raw'
    sc.cycles.samples=12
    sc.cycles.max_bounces=0
    sc.cycles.use_adaptive_sampling=False
    sc.cycles.use_denoising=False
    sc.world.color=(0,0,0)
    for m in bpy.data.materials:
        if not m.use_nodes:continue
        nd=m.node_tree.nodes
        e=nd.new('ShaderNodeEmission')
        e.inputs[0].default_value=(*codes.get(m.name.split('_')[-1],(0,0,0)),1)
        m.node_tree.links.new(e.outputs[0],nd.get('Material Output').inputs[0])
    render('mask')
