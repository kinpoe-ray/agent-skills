"""Render plates for the --daylight exporter. Run in a fresh headless Blender process."""
import bpy
from mathutils import Vector
from math import sin, cos, pi, radians
from pathlib import Path
import argparse, json, random, sys

parser=argparse.ArgumentParser()
parser.add_argument('output', type=Path)
parser.add_argument('--view', choices=['all','low','high','detail','dusk','gallery','model'],default='all')
parser.add_argument('--width',type=int,default=2560)
parser.add_argument('--samples',type=int,default=40)
parser.add_argument('--gpu',action='store_true')
parser.add_argument('--depth',type=int,default=80,choices=range(40,121))
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
if not bpy.app.background or bpy.data.filepath:
    raise RuntimeError('Use blender -b --factory-startup with no user file open')
if args.width<64 or args.samples<1:
    parser.error('Set --width to at least 64 and --samples to at least 1')
folder=args.output.resolve()
folder.mkdir(parents=True,exist_ok=True)
if args.view=='all' and any(folder.iterdir()):
    raise FileExistsError('Choose an empty folder for a complete set of plates')
scene=bpy.data.scenes.new('Light study')
bpy.context.window.scene=scene
scene.world=bpy.data.worlds.new('Coastal air')
scene.render.engine='CYCLES'
scene.cycles.samples=args.samples
scene.cycles.use_denoising=True
scene.cycles.max_bounces=6
scene.cycles.diffuse_bounces=4
scene.cycles.glossy_bounces=3
scene.cycles.sample_clamp_indirect=4
scene.render.resolution_x=args.width
scene.render.resolution_y=round(args.width*9/16)
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='JPEG'
scene.render.image_settings.quality=96
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
if args.gpu:
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type='OPTIX'
    prefs.get_devices()
    if not any(d.type=='OPTIX' for d in prefs.devices): raise RuntimeError('No OptiX device available')
    for device in prefs.devices: device.use=device.type=='OPTIX'
    scene.cycles.device='GPU'

rng=random.Random(1229)
def paint(name,color,roughness=.6,metal=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    for key,v in [('Base Color',(*color,1)),('Roughness',roughness),('Metallic',metal)]:bs.inputs[key].default_value=v
    return m

def node(tree,kind):return tree.nodes.new('ShaderNode'+kind)
def link(tree,u,out,v,inp):tree.links.new(u.outputs[out],v.inputs[inp])
def stone(name,col,scale=3,grain=.1):
    m=paint(name,col,.68);tr=m.node_tree;bs=tr.nodes.get('Principled BSDF')
    tex=node(tr,'TexCoord'); stain=node(tr,'TexNoise');stain.inputs['Scale'].default_value=scale;stain.inputs['Detail'].default_value=7
    stain.inputs['Roughness'].default_value=.67
    link(tr,tex,'Object',stain,'Vector')
    ramp=node(tr,'ValToRGB');ramp.color_ramp.elements[0].position=.23;ramp.color_ramp.elements[1].position=.76
    for el,f in zip(ramp.color_ramp.elements,[1-2.4*grain,1+1.8*grain]):el.color=(*(v*f for v in col),1)
    link(tr,stain,'Fac',ramp,'Fac');link(tr,ramp,'Color',bs,'Base Color')
    micro=node(tr,'TexNoise');micro.inputs['Scale'].default_value=150;micro.inputs['Detail'].default_value=3.5
    link(tr,tex,'Object',micro,'Vector');bump=node(tr,'Bump');bump.inputs['Strength'].default_value=grain*2.4;bump.inputs['Distance'].default_value=.018
    link(tr,micro,'Fac',bump,'Height');link(tr,bump,'Normal',bs,'Normal')
    return m

def mesh(name,verts,faces,mat,bevel=0):
    geom=bpy.data.meshes.new(name);geom.from_pydata(verts,[],faces);geom.update()
    ob=bpy.data.objects.new(name,geom);scene.collection.objects.link(ob);ob.data.materials.append(mat)
    if bevel:
        b=ob.modifiers.new('Round edges','BEVEL');b.width=bevel;b.segments=3;b.harden_normals=True
        ob.modifiers.new('Surface normals','WEIGHTED_NORMAL')
    return ob

def box(name,pos,dims,mat,b=.005):
    x,y,z=(v*.5 for v in dims)
    ob=mesh(name,[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat,b)
    ob.location=pos;return ob

def orb(name,pos,r,mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128,ring_count=80,radius=r,location=pos)
    obj=bpy.context.object;obj.name=name;obj.data.materials.append(mat)
    for f in obj.data.polygons:f.use_smooth=True
    return obj

def arcwall(x,y,rad,bottom,top,depth,mat):
    sections=96;v=[];f=[]
    for i in range(sections+1):
        a=pi*i/sections;xx=x-rad*cos(a);z=bottom+rad*sin(a)
        v.extend([(xx,y,z),(xx,y+depth,z),(xx,y+depth,top),(xx,y,top)])
        if i:
            for j in range(4):
                p=i*4+j;q=i*4+(j+1)%4;f.append((p-4,q-4,q,p))
    mesh('Arched opening',v,f,mat,.003)
    for sign in [-1,1]:box('Side pier',(x+sign*(rad+2),y+depth/2,top/2),(4,depth,top),mat,.003)

plaster=stone('Mineral plaster',(.67,.51,.36),2.2,.115)
limestone=stone('Limestone',(.55,.405,.25),4.8,.14)
marble=stone('Travertine',(.76,.62,.45),6,.22)
stonefloor=stone('Honed tufa',(.43,.314,.23),1.7,.09)
stonefloor.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.29
copper=paint('Oxblood bronze',(.078,.036,.018),.34,.68)
lacquer=stone('Mineral vermilion',(.88,.118,.012),3,.075)
lacquer_bs=lacquer.node_tree.nodes.get('Principled BSDF');lacquer_bs.inputs['Roughness'].default_value=.43;lacquer_bs.inputs['Coat Weight'].default_value=.075
shadow=paint('Deep reveal',(.018,.012,.008))
walnut=stone('Walnut',(.139,.058,.024),3,.24)

# The window measurement plane is y=0; the overhang and head share the same underside.
D=args.depth/100
box('Interior floor',(0,-4.2,-.14),(12,10,.28),stonefloor)
for j in range(10):box('Joint',(0,-j*1.05,.00015),(11,.003,.0003),limestone,0)
for j in range(-3,4):box('Joint',(j*1.32,-4.2,.0001),(.003,9,.0002),limestone,0)
box('Window head',(0,.10,3.07),(10,.2,1.46),plaster)
box('Cantilever',(.5,(D+.2)/2,2.4),(7.6,D-.2,.12),marble)
box('Sill',(0,.10,.27),(10,.2,.54),plaster)
box('Stone seat',(.55,-.223,.453),(3.81,.446,.174),limestone,.008)
box('Seat shadow',(.55,-.167,.182),(3.7,.334,.364),walnut)
box('West pier',(-3.35,.10,1.44),(4,.2,1.8),plaster)
box('East pier',(4.455,.10,1.44),(4,.2,1.8),plaster)
box('Right wall',(2.825,-3.2,1.9),(.52,7.0,3.8),plaster)
box('Left wall',(-3.86,-3.2,1.9),(.25,7,3.8),plaster)
box('Roof',(0,-3.5,3.77),(9,8,.25),plaster)
for xx in [-1.33,2.432]:box('Bronze jamb',(xx,-.012,1.44),(.034,.036,1.80),copper,.002)
for zz in [.553,2.327]:box('Bronze frame',(.55,-.012,zz),(3.8,.036,.023),copper,.001)
for i in range(21):box('Walnut screen',(-1.324+i*.027,-.085,1.435),(.014,.102,1.825),walnut,.001)
box('Side plinth',(1.21,-1.47,.266),(1.04,1.04,.532),marble,.009)
box('Recessed joint',(1.21,-1.47,.023),(.984,.984,.046),shadow,.002)
center=(1.21,-1.47,.925)
orb('Solar sculpture',center,.393,lacquer)
arcwall(.60,-3.49,2.09,1.27,3.80,.39,limestone)
for n in range(2):
    box('Foreground step',(-1.335,-4.87+n*.52,.065*(n+1)),(5.09,.52,.13*(n+1)),plaster,.005)

def branch(verts,faces,a,b,r1,r2):
    d=(b-a).normalized();u=d.orthogonal().normalized();v=d.cross(u);p=len(verts)
    for pos,r in [(a,r1),(b,r2)]:
        for i in range(6):verts.append(pos+r*(u*cos(i*pi/3)+v*sin(i*pi/3)))
    for i in range(6):faces.append((p+i,p+(i+1)%6,p+(i+1)%6+6,p+i+6))

def olive(pos,height):
    bark=stone('Olive bark',(.102,.066,.039),20,.32)
    greens=[paint('Leaf',c) for c in [(.075,.106,.057),(.16,.185,.084),(.206,.216,.115)]]
    vec=[];fc=[];leaf=[];lf=[];ids=[]
    def shoot(a,d,length,r,level):
        pos=a.copy();dire=d.normalized()
        for j in range(5):
            end=pos+dire*length/5
            branch(vec,fc,pos,end,r*(1-.095*j),r*(1-.095*(j+1)))
            pos=end;dire=(dire+Vector((rng.uniform(-.2,.2),rng.uniform(-.18,.18),rng.uniform(-.11,.15)))).normalized()
            if level<=1:
                for _ in range(3):
                    phi=rng.random()*pi*2;u=Vector((cos(phi),sin(phi),rng.uniform(-.8,1.1))).normalized()
                    perp=Vector((-sin(phi),cos(phi),rng.uniform(-.7,.7))).normalized();l=rng.uniform(.043,.102);w=l*.13
                    mid=pos+u*l*.46; idx=len(leaf)
                    leaf.extend([pos,mid+perp*w,pos+u*l+Vector((0,0,-.018)),mid-perp*w,mid+Vector((0,0,.004))])
                    shade=rng.randrange(3)
                    for k in range(4):lf.append((idx+k,idx+(k+1)%4,idx+4));ids.append(shade)
            if level and j in (1,3,4):
                phi=(j*2.39+rng.random()*2);off=Vector((cos(phi),sin(phi),rng.uniform(-.35,.45)))
                shoot(pos,dire*.83+off*.97+Vector((0,0,.21)),length*rng.uniform(.58,.77),r*.44,level-1)
    shoot(Vector(pos),Vector((.28,.05,1)),height*.45,height*.014,5)
    mesh('Olive wood',vec,fc,bark);leaves=mesh('Olive canopy',leaf,lf,greens[0]);
    for m in greens[1:]:leaves.data.materials.append(m)
    for face,idx in zip(leaves.data.polygons,ids):face.material_index=idx

olive((-1.61,-1.17,.28),2.52)
pot=stone('Umber clay',(.195,.088,.034),4,.24)
orb('Clay bowl',(-1.61,-1.17,.234),.335,pot).scale=(1,1,.67)
orb('Soil',(-1.61,-1.17,.369),.263,shadow).scale=(1,1,.17)
olive((-.98,1.88,-.20),3.12)
for i in range(13):box('Left timber fins',(-1.37-i*.055,-3.62,1.74),(.029,.18,3.48),walnut,.002)

world=scene.world;world.use_nodes=True;tr=world.node_tree
world_bg=tr.nodes['Background'];world_bg.inputs['Strength'].default_value=.53
coord=node(tr,'TexCoord');split=node(tr,'SeparateXYZ');link(tr,coord,'Generated',split,'Vector')
sky=node(tr,'ValToRGB');sky.color_ramp.elements[0].position=0;sky.color_ramp.elements[1].position=.32
sky.color_ramp.elements[0].color=(3.1,2.32,1.66,1);sky.color_ramp.elements[1].color=(.19,.475,.77,1);sky.color_ramp.elements[1].position=.185
link(tr,split,'Z',sky,'Fac');link(tr,sky,'Color',world_bg,'Color')
water=paint('Sea',(.036,.142,.188),.21,.25);wt=water.node_tree;wb=wt.nodes['Principled BSDF'];wtc=node(wt,'TexCoord');mapn=node(wt,'VectorMath');mapn.operation='MULTIPLY';mapn.inputs[1].default_value=(.55,5.4,1)
link(wt,wtc,'Object',mapn,0);noise=node(wt,'TexNoise');noise.inputs['Scale'].default_value=2.5;noise.inputs['Detail'].default_value=6
link(wt,mapn,'Vector',noise,'Vector');bump=node(wt,'Bump');bump.inputs['Strength'].default_value=.4;bump.inputs['Distance'].default_value=.055
link(wt,noise,'Fac',bump,'Height');link(wt,bump,'Normal',wb,'Normal');box('Open sea',(0,350,-1.18),(1500,700,.1),water,0)
mapn.inputs[1].default_value=(.63,1.34,1);noise.inputs['Scale'].default_value=1.8
bump.inputs['Strength'].default_value=.72;bump.inputs['Distance'].default_value=.25
wb.inputs['Base Color'].default_value=(.025,.174,.215,1);wb.inputs['Roughness'].default_value=.115
wb.inputs['Metallic'].default_value=.55
for i in range(3):
    verts=[];faces=[];z=0
    for k in range(561):
        x=-140+.5*k;z=.82*z+rng.uniform(-.23,.23)
        high=max(-.5,1.8+1.1*sin(x*.159+i*3)+.38*sin(x*.328-i*4)+z+(.1+.026*i)*abs(x-15)-2.3*i)
        verts.extend([(x,73-13*i,-1.4),(x,73-13*i,high)]);
        if k:faces.append((k*2-2,k*2,k*2+1,k*2-1))
    m=paint('Coast',(.14,.19,.21));bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Emission Color'].default_value=(.88-.29*i,.79-.23*i,.71-.195*i,1);bs.inputs['Emission Strength'].default_value=.88
    mesh('Headland',verts,faces,m)

def light(kind,pos,at,color,power,size):
    data=bpy.data.lights.new('Light',kind);data.color=color;data.energy=power
    ob=bpy.data.objects.new(kind,data);scene.collection.objects.link(ob);ob.location=pos;ob.rotation_euler=(Vector(at)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
    if kind=='AREA':data.shape='DISK';data.size=size
    else:data.angle=radians(size)
    return ob
sun=light('SUN',(0,4,1),(0,0,0),(1,.733,.457),8,1.5)
fill=light('AREA',(-.6,-2,3.42),(.1,0,1),(.89,.87,1),14,3.2)
light('AREA',(2,-.08,2),(.6,-1.3,.24),(1,.77,.51),15,2)
cam=bpy.data.objects.new('Camera',bpy.data.cameras.new('Lens'));scene.collection.objects.link(cam);scene.camera=cam

def render(name,position,target,focal,angle,exposure,aperture=0):
    if args.view not in ('all',name):return
    out=folder/(name+'.jpg')
    if out.exists():raise FileExistsError(out)
    cam.location=position;aim=Vector(target)-Vector(position);cam.rotation_euler=aim.to_track_quat('-Z','Y').to_euler()
    cam.data.lens=focal;cam.data.dof.use_dof=bool(aperture);cam.data.dof.focus_distance=aim.length;cam.data.dof.aperture_fstop=aperture or 5
    sun.rotation_euler=Vector((0,-cos(radians(angle)),-sin(radians(angle)))).to_track_quat('-Z','Y').to_euler()
    scene.view_settings.exposure=exposure
    scene.render.filepath=str(out);bpy.ops.render.render(write_still=True,scene=scene.name)

render('low',(-1.7,-6.75,1.32),(-.26,-.67,1.23),33,30,.26,8)
render('high',(-1.7,-6.75,1.32),(-.26,-.67,1.23),33,70,.26,8)
render('detail',(-.44,-3.21,1.30),(.88,-1.46,.89),65,30,-.22,3)
render('gallery',(.88,-1.70,3.56),(.96,-1.60,.35),31,30,-.12,6)
render('dusk',(.12,-4.58,1.47),(.55,-.12,1.28),32,13,-.25,5.6)

def cutaway():
    from mathutils import Matrix
    for ob in list(scene.objects):
        if ob!=cam: ob.hide_render=True
    cream=stone('Pressed paper',(.79,.683,.537),2.6,.045)
    clay=stone('Cast plaster',(.70,.55,.42),6,.10)
    claydark=stone('End grain',(.20,.12,.086),5,.10)
    box('Section floor',(-1.76,.75,-.09),(3.58,1.50,.18),clay,.007)
    box('Section top',(-1.74,.75,3.09),(3.54,1.5,.18),clay,.007)
    box('Rear return',(-3.475,.75,1.5),(.15,1.5,3.01),clay)
    box('Window parapet',(-.06,.75,.27),(.12,1.50,.54),clay)
    box('Window soffit',(-.06,.75,2.67),(.12,1.50,.66),clay)
    box('The eave',(D*.5,.75,2.4025),(D,1.50,.125),marble)
    box('Seat',(-.255,.75,.49),(.275,1.5,.10),marble)
    box('Seat foot',(-.233,.77,.22),(.22,1.44,.44),walnut)
    box('Far face',(-1.76,1.54,1.5),(3.58,.08,3.34),plaster)
    box('Raised floor',(-3.1,.75,.17),(.61,1.5,.34),marble)
    box('Stair',(-2.64,.75,.085),(.31,1.5,.17),limestone)
    for i in range(23):box('Acoustic fins',(-3.34+.048*i,1.465,1.60),(.022,.070,2.80),walnut,.002)
    for i in range(7):box('Back jamb',(-.015,1.14+.053*i,1.44),(.038,.026,1.8),copper,.002)
    box('Section pedestal',(-1.32,.84,.27),(.96,.96,.54),marble)
    orb('Study sphere',(-1.32,.84,.93),.39,lacquer)
    olive((-2.99,.74,.34),1.87)
    for ob in scene.objects:
        if not ob.hide_render and ob.name.startswith('Olive'):
            for pt in ob.data.vertices:
                pt.co.x=-2.99+abs(pt.co.x+2.99)*.83
                pt.co.y=min(1.36,max(.06,pt.co.y))
    for tag,x,z,w,h in [('base',-1.76,-.09,3.58,.18),('roof',-1.76,3.09,3.58,.18),('pier',-3.475,1.5,.15,3.02),('head',-.06,2.67,.12,.66),('sill',-.06,.27,.12,.54),('lip',D/2,2.4025,D,.125)]:
        box('Cut '+tag,(x,-.003,z),(w,.006,h),claydark,.001)
    shear=Matrix(((1,-.44,0,0),(0,1,0,0),(0,.27,1,0),(0,0,0,1)))
    bpy.context.view_layer.update()
    for obj in scene.objects:
        if obj.hide_render or obj.type!='MESH':continue
        basis=obj.matrix_world.copy();obj.data.transform(basis.inverted()@shear@basis)
    box('Backdrop',(0,2.05,2),(35,.10,20),cream,0)
    light('AREA',(3.4,-5.3,7.7),(-1,.4,1.2),(1,.83,.69),780,4.7)
    light('AREA',(-5,-4.8,2),(-1,0,1),(.69,.84,1),290,4.8)
    world_bg.inputs['Strength'].default_value=.39
    cam.data.type='ORTHO';cam.data.ortho_scale=11
    render('model',(0,-20,1.96),(0,0,1.96),50,30,.2)

if args.view in ('model','all'):cutaway()
if args.view=='all':
    with (folder/'geometry.json').open('x',encoding='utf-8') as stream:
        json.dump({'depth':args.depth},stream)
