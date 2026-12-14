"""Original still lives and moving parts for the three short films. Blender 5.2, Cycles."""
import argparse
import math
from math import cos, sin, pi, radians
from mathutils import Vector
from pathlib import Path
import random
import sys
import bpy

args = argparse.ArgumentParser()
args.add_argument('directory', type=Path)
args.add_argument('--width', type=int, default=2400)
args.add_argument('--samples', type=int, default=40)
args.add_argument('--gpu', action='store_true')
args.add_argument('--only', choices=['dining', 'mix', 'stay', 'clearance'])
opt = args.parse_args(sys.argv[sys.argv.index('--')+1:])
if not bpy.app.background or bpy.data.filepath:
    raise RuntimeError('Start a new background process with --factory-startup. Do not open a file.')
if opt.width < 128 or opt.samples < 1:
    raise ValueError('Invalid resolution or samples')
out = opt.directory.resolve()
out.mkdir(parents=True, exist_ok=True)
if opt.only=='clearance' and (any(out.iterdir()) or opt.width%16 or opt.width>4096):
    raise ValueError('Use an empty directory and a width divisible by 16 (128–4096).')
if opt.gpu:
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type='OPTIX'
    prefs.get_devices()
    if not any(dev.type=='OPTIX' for dev in prefs.devices): raise RuntimeError('OptiX is not available')
    for dev in prefs.devices:dev.use=dev.type=='OPTIX'

def setup(name,env):
    global scene,cam
    scene=bpy.data.scenes.new(name)
    bpy.context.window.scene=scene
    scene.world=bpy.data.worlds.new('Surround')
    scene.world.color=env
    scene.render.engine='CYCLES'
    if opt.gpu:scene.cycles.device='GPU'
    scene.cycles.samples=opt.samples
    scene.cycles.max_bounces=6
    scene.cycles.sample_clamp_indirect=4
    scene.cycles.use_denoising=True
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.render.resolution_percentage=100
    scene.render.image_settings.quality=96
    cam=bpy.data.objects.new('Lens',bpy.data.cameras.new('Camera'))
    scene.collection.objects.link(cam);scene.camera=cam

def shoot(name,pos,at,lens=48,exposure=0,aperture=0,ortho=0,aspect=16/9):
    cut=ortho>0
    path=out/(name+('.png' if cut else '.jpg'))
    if path.exists():raise FileExistsError(path)
    scene.render.resolution_x=round(opt.width*(.47 if name=='keys' else .68 if cut else 1))
    scene.render.resolution_y=round(scene.render.resolution_x/aspect)
    scene.render.film_transparent=cut
    scene.render.image_settings.file_format='PNG' if cut else 'JPEG'
    scene.render.image_settings.color_mode='RGBA' if cut else 'RGB'
    scene.view_settings.exposure=exposure
    cam.location=pos
    direction=Vector(at)-Vector(pos)
    cam.rotation_euler=direction.to_track_quat('-Z','Y').to_euler() if not cut else (0,0,0)
    cam.data.lens=lens;cam.data.type='ORTHO' if cut else 'PERSP'
    if cut:cam.data.ortho_scale=ortho
    cam.data.dof.use_dof=bool(aperture)
    cam.data.dof.focus_distance=direction.length
    cam.data.dof.aperture_fstop=aperture or 5
    scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True,scene=scene.name)

def light(p,at,col,power,size,kind='AREA',length=None):
    data=bpy.data.lights.new('Source',kind);data.color=col;data.energy=power
    ob=bpy.data.objects.new('Light',data);scene.collection.objects.link(ob);ob.location=p
    ob.rotation_euler=(Vector(at)-Vector(p)).to_track_quat('-Z','Y').to_euler()
    if kind=='SUN':data.angle=radians(size)
    else:
        data.size=size
        if length:data.shape='RECTANGLE';data.size_y=length
    return ob

def material(col,r=.45,metal=0,grain=0,stretch=(1,1,1),scale=3,coat=0):
    m=bpy.data.materials.new('Finish');m.use_nodes=True
    t=m.node_tree;bs=t.nodes.get('Principled BSDF')
    for k,v in [('Base Color',(*col,1)),('Metallic',metal),('Roughness',r),('Coat Weight',coat)]:bs.inputs[k].default_value=v
    if grain:
        tc=t.nodes.new('ShaderNodeTexCoord');mp=t.nodes.new('ShaderNodeVectorMath');mp.operation='MULTIPLY'
        mp.inputs[1].default_value=stretch;t.links.new(tc.outputs['Object'],mp.inputs[0])
        n=t.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=scale;n.inputs['Detail'].default_value=6
        t.links.new(mp.outputs[0],n.inputs['Vector'])
        ramp=t.nodes.new('ShaderNodeValToRGB');t.links.new(n.outputs['Fac'],ramp.inputs[0]);t.links.new(ramp.outputs['Color'],bs.inputs['Base Color'])
        for e,x,f in zip(ramp.color_ramp.elements,[.31,.69],[1-grain,1+grain]):
            e.position=x;e.color=(*(min(.98,k*f) for k in col),1)
        fine=t.nodes.new('ShaderNodeTexNoise');fine.inputs['Scale'].default_value=450;fine.inputs['Detail'].default_value=3
        bump=t.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=grain*.8;bump.inputs['Distance'].default_value=.004
        t.links.new(tc.outputs['Object'],fine.inputs['Vector']);t.links.new(fine.outputs['Fac'],bump.inputs['Height']);t.links.new(bump.outputs['Normal'],bs.inputs['Normal'])
    return m

def mesh(verts,faces,m,pos=(0,0,0),bevel=0,smooth=False):
    data=bpy.data.meshes.new('Surface');data.from_pydata(verts,[],faces);data.update()
    ob=bpy.data.objects.new('Form',data);scene.collection.objects.link(ob);ob.location=pos;data.materials.append(m)
    if smooth:
        for f in data.polygons:f.use_smooth=True
    if bevel:
        b=ob.modifiers.new('Soft edges','BEVEL');b.width=bevel;b.segments=4;b.harden_normals=True
        ob.modifiers.new('Normals','WEIGHTED_NORMAL')
    return ob

def box(p,d,m,b=.004,spin=0):
    x,y,z=(v/2 for v in d)
    ob=mesh([(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m,p,b)
    ob.rotation_euler.z=spin
    return ob

def turn(p,profile,m,n=72,ruffle=0):
    vs=[];fs=[]
    for i,(r,z) in enumerate(profile):
        for j in range(n):
            a=2*pi*j/n;rr=r*(1+ruffle*(j%2))
            vs.append((rr*cos(a),rr*sin(a),z))
            if i:
                u=i*n+j;v=i*n+(j+1)%n;fs.append((u-n,v-n,v,u))
    return mesh(vs,fs,m,p,smooth=not ruffle)

def cylinder(p,r,h,m):
    b=min(r*.24,h*.16,.004)
    return turn(p,[(.00001,0),(r-b,0),(r,b),(r,h-b),(r-b,h),(.00001,h)],m,56)

def ring(p,r,w,m,rot=(0,0,0)):
    ob=turn(p,[(r+w*cos(2*pi*i/16),w*sin(2*pi*i/16)) for i in range(17)],m,80)
    ob.rotation_euler=rot
    return ob

def ball(p,d,m):
    return turn(p,[(max(.00001,d[0]*sin(pi*i/34)), -d[2]*cos(pi*i/34)) for i in range(35)],m,54)

def line(pts,w,m):
    data=bpy.data.curves.new('Rod','CURVE');data.dimensions='3D';data.bevel_depth=w;data.bevel_resolution=3
    sp=data.splines.new('POLY');sp.points.add(len(pts)-1)
    for pt,v in zip(sp.points,pts):pt.co=(*v,1)
    ob=bpy.data.objects.new('Frame',data);scene.collection.objects.link(ob);data.materials.append(m)
    return ob

def dining():
    setup('Breakfast',(.22,.29,.35))
    jade=material((.055,.196,.158),.36,0,.21,(3,1,1),6,.22)
    oak=material((.34,.157,.059),.43,0,.34,(14,1,2),3)
    enamel=material((.62,.043,.012),.28,0,.05,coat=.38)
    butter=material((.93,.82,.54),.46,0,.08)
    steel=material((.48,.43,.35),.25,.88)
    cream=material((.91,.825,.625),.22,0,0,coat=.38)
    white=material((.82,.77,.63),.64,0,.11)
    navy=material((.022,.05,.094),.22,0,0,coat=.33)
    lemon=material((.98,.45,.005),.39,0,.14,scale=20)
    ink=material((.023,.019,.012))
    # Dining tabletop is 90 x 166 cm. Chairs and breakfast things travel with it in plan.
    for x in (-.39,.39):
        for y in (-.76,.76):cylinder((x,y,.0),.043,.73,oak)
    box((0,0,.727),(.9,1.66,.054),jade,.026)
    for side in [-1,1]:
        for y in (-.39,.39):
            x=side*(.716 if y<0 and side==1 else .60)
            cylinder((x,y,.426),.199,.045,enamel)
            for a in (-1,1):
                for b in (-1,1):
                    line([(x+a*.16,y+b*.16,.015),(x+a*.13,y+b*.124,.44)],.015,enamel)
                line([(x+.135*side,y+.144*a,.427),(x+.195*side,y+.146*a,.78)],.016,enamel)
            vs=[];fs=[]
            for i in range(41):
                a=(i-20)*.05;u=i*4
                for rr,z in [(.215,.696),(.241,.696),(.241,.84),(.215,.84)]:
                    vs.append((x+side*(rr*cos(a)-.009),y+rr*sin(a),z))
                if i:
                    for j in range(4):
                        q=u+j;t=u+(j+1)%4;fs.append((q-4,t-4,t,q))
            fs.extend([(0,1,2,3),(163,162,161,160)]);mesh(vs,fs,enamel,bevel=.005)
            plate=(.274*side,y,.757)
            turn(plate,[(.001,0),(.09,0),(.119,.011),(.134,.02),(.132,.026),(.1,.013),(.084,.01),(.001,.01)],cream)
            ring((plate[0],y,.78),.127,.002,navy)
            for k in [1,-1]:
                box((.272*side,y+k*.158,.762),(.168,.012,.009),steel,.004)
                if k==1:ball((.195*side,y+k*.158,.768),(.023,.023,.006),steel)
            cx=.157*side;cy=y-.19
            turn((cx,cy,.754),[(.00001,0),(.036,0),(.046,.067),(.043,.07),(.039,.069),(.031,.01),(.001,.01)],butter)
            cylinder((cx,cy,.805),.039,.004,ink);ring((cx,cy-.045,.788),.021,.005,butter,(0,pi/2,0))
    turn((0,-.04,.755),[(.001,0),(.071,.003),(.137,.06),(.159,.116),(.156,.12),(.146,.118),(.128,.065),(.062,.017),(.001,.017)],cream)
    for x,y,z in [(.03,.04,.09),(-.053,.028,.1),(-.068,-.068,.116),(.061,-.026,.124),(.004,0,.177),(.009,-.087,.163)]:
        ball((x,y-.04,.755+z),(.047,.047,.045),lemon)
    turn((-.05,.39,.755),[(.001,0),(.072,0),(.086,.016),(.067,.208),(.044,.236),(.044,.291),(.04,.291),(.04,.244)],navy)
    ring((-.115,.39,.891),.074,.008,navy,(pi/2,0,0))
    subject=[o for o in scene.objects if o.type in ('MESH','CURVE')]
    light((-1.8,-1.4,3.5),(0,0,.7),(1,.88,.69),176,2.5)
    light((.84,1.3,2.46),(0,0,.77),(.6,.77,1),95,1.9)
    if opt.only=='clearance':
        # Keep the same geometry for all three takes, before adding the room.
        shoot('old',(0,0,4),(0,0,0),ortho=2.12,aspect=1.07)
        for ob in list(scene.objects):
            if ob.type=='LIGHT':scene.collection.objects.unlink(ob)
        return clearance(subject,jade,enamel,cream,lemon,steel,(navy,steel,butter,ink))
    shoot('table',(0,0,4),(0,0,0),ortho=2.12,aspect=1.07)
    for o in subject:o.location.x-=.075
    wall=material((.156,.274,.222),.74,0,.19)
    mint=material((.44,.55,.444),.5,0,.14)
    pale=material((.74,.666,.482),.44,0,.14)
    box((0,0,-.038),(5,9,.07),white)
    for i in range(-4,5):
        for j in range(-8,6):box((i*.405,j*.405,-.026),(.402,.402,.052),mint if (i+j)%2 else pale,.0017)
    box((1.7,0,1.75),(.15,9,3.5),wall);box((0,2.35,1.75),(4,.15,3.5),wall)
    box((1.451,.24,.447),(.345,2.60,.70),oak,.012)
    for i in range(104):box((1.275,-1.045+i*.025,.45),(.015,.018,.662),oak,.006)
    box((1.45,.24,.791),(.35,2.6,.037),oak)
    for i in range(4):
        cylinder((1.34,-.71+.653*i,.464),.016,.06,steel).rotation_euler.y=-pi/2
        cylinder((1.447,-.87+.726*i,0),.041,.11,oak)
    # Cropped abstract print, folded shade, and a slatted daylight opening.
    box((1.587,.35,1.64),(.043,1.28,1.42),oak)
    box((1.558,.35,1.64),(.018,1.23,1.372),white)
    cylinder((1.545,.15,1.76),.364,.006,enamel).rotation_euler.y=-pi/2
    box((1.538,.60,1.4),(.008,.48,.57),navy)
    box((0,2.27,.38),(3.6,.13,.76),oak)
    for i in range(63):box((-1.61+i*.053,2.19,.374),(.045,.08,.742),oak)
    for i in range(6):box((1.438,.95,.84+.055*i),(.25,.43,.053),[butter,navy,jade][i%3],spin=.07*cos(3*i))
    turn((1.43,-.31,.81),[(.001,0),(.092,0),(.122,.10),(.109,.17),(.048,.21),(.041,.28),(.054,.29),(.037,.294),(.034,.22)],cream)
    for i in range(4):
        x=1.422+.018*i;y=-.32+.012*i;z=1.31+.12*sin(i*2)
        line([(1.43,-.31,.964),(x,y,z),(x-.10,y+.12*i,z+.13)],.004,jade)
        for j in range(6):
            u=j/6
            ob=ball((x-.10*u,y+.12*i*u,z+.13*u),(.025,.025,.086),jade);ob.rotation_euler.x=(-1)**j*.88
    sky=material((.63,.83,1))
    shader=sky.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Emission Color'].default_value=(.69,.88,1,1)
    shader.inputs['Emission Strength'].default_value=3.1
    back=box((-3.4,0,1.6),(.02,15,8),sky);back.visible_shadow=False
    leaf=material((.067,.143,.067),.58,0,.31)
    rng=random.Random(531)
    for i in range(5):
        y=-2.7+i*1.21
        root=(-2.38,y,-.25);end=(-2.51,y+.47,2.65)
        line([root,(-2.49,y+.35,1.56),end],.019,ink)
        for sign in [-1,1]:
            for h in [.86,1.17,1.52,1.81,2.09]:
                xy=y+.19*h
                line([(-2.46,xy,h),(-2.56,xy+.43*sign,h+.32)],.006,ink)
                for k in range(10):
                    t=rng.uniform(.24,1.1)
                    limb=ball((-2.56+rng.uniform(-.12,.12),xy+t*sign*.43,h+.32*t+rng.uniform(-.078,.078)),(.036,.04,.102),leaf)
                    limb.rotation_euler=(rng.uniform(-1.4,1.4),rng.uniform(-.93,.97),0)
    for i in range(15):box((-1.7,0,1.38+i*.127),(.21,6.7,.024),butter,.004)
    box((-1.7,0,.4),(.2,7,.8),wall)
    for y in [-2,-.64,.72,2.08]:box((-1.67,y,1.7),(.12,.062,3.4),oak)
    light((-3.6,-1.8,3.85),(0,.2,.52),(1,.768,.45),8.9,2.2,'SUN')
    light((-2.8,0,2.4),(0,.1,.92),(.74,.89,1),320,3.7)
    line([(-.075,0,2.096),(-.075,0,4)],.006,ink)
    turn((-.075,0,1.71),[(.375,0),(.398,.016),(.361,.077),(.176,.336),(.132,.378),(.04,.394)],butter,164,.054)
    cylinder((-.075,0,2.1),.049,.058,steel)
    light((-.075,0,1.677),(0,0,.6),(1,.64,.29),28,.52)
    shoot('breakfast',(-1.08,-3.35,1.36),(-.49,.06,1.089),30,-.43,5.6)
    shoot('chair',(.92,-1.64,1.38),(.55,-.27,.728),58,-.56,3.6)
    shoot('aisle',(1.11,-1.89,1.76),(.53,-.13,.50),36,-.41,5.6)
    for ob in subject:ob.location.x-=.22
    shoot('moved',(1.11,-1.89,1.76),(.53,-.13,.50),36,-.41,5.6)

def mix():
    setup('The switchboard',(.012,.019,.046))
    black=material((.009,.012,.022),.31,.55)
    top=material((.028,.032,.041),.38,.47,.12,scale=20)
    blue=material((.025,.162,.863),.26,.23,.067,coat=.46)
    orange=material((.932,.19,.016),.29,.22,.035,coat=.37)
    alloy=material((.486,.54,.71),.21,1)
    light((.3,.23,1.3),(0,0,0),(1,.88,.83),19,.90,length=.12)
    light((-.8,-.5,.67),(0,0,.04),(.42,.64,1),23,.2,length=1.4)
    light((.8,-.34,.94),(0,0,0),(1,.8,.75),12,.25,length=.89)
    def key(x,y,ret,z=0):
        m=blue if ret else orange
        if ret:
            cylinder((x,y,z),.044,.045,m)
            ring((x,y,z+.0452),.031,.0011,alloy)
            cylinder((x,y,z+.043),.0085,.0025,black)
        else:
            box((x,y,z+.0225),(.083,.083,.045),m,.01)
            for i in range(-3,4):
                box((x+i*.0065,y,z+.0455),(.0032,.042,.002),m,.001,-.03)
    key(-.05,0,True);key(.05,0,False)
    shoot('keys',(0,0,2),(0,0,0),exposure=.25,ortho=.20,aspect=2)
    box((0,0,-.044),(3,3,.059),top)
    for x in range(-8,9):
        for y in range(-7,12):
            u=(x+.5)*.101;v=y*.101
            if y==0 and x in [-1,0]:continue
            if (x,y)==(1,0):continue
            key(u,v,(x+y*2)%5!=0,-.025 if (x+2*y)%14==1 else 0)
    for x in range(-7,8):
        for y in range(-6,10):
            p=((x+.5)*.101,y*.101,-.017)
            box(p,(.098,.097,.024),black,.006)
            if (x,y)==(1,0):
                ring((p[0],p[1],-.002),.039,.003,alloy)
                cylinder((p[0],p[1],-.005),.027,.004,top)
    light((.4,.69,.09),(0,0,0),(.08,.2,1),25,.084,length=.73)
    shoot('switchboard',(.36,-.43,.29),(.033,.012,.028),49,-.23,2.5)

def stay():
    setup('Late checkout',(.26,.18,.15))
    red=material((.276,.018,.012),.61,0,.33,(1,1,1),6)
    leather=material((.112,.008,.006),.38,0,.19,scale=42)
    brass=material((.756,.39,.096),.24,.96,.084,scale=42,coat=.16)
    ebony=material((.021,.011,.008),.31,0,.14,coat=.29)
    paper=material((.924,.797,.565),.72,0,.135,scale=24)
    pages=material((.773,.606,.38),.63,0,.3,(1,1,115),3)
    green=material((.012,.115,.09),.36,0,.105)
    # Brass service bell. Concentric lathed surfaces catch the same strips of light.
    box((0,0,-.055),(5,4,.11),red)
    x=.215;y=.053
    turn((x,y,0),[(.001,.002),(.198,.002),(.209,.008),(.21,.022),(.204,.03),(.196,.032),(.185,.064),(.177,.069),(.15,.069),(.15,.076),(.001,.076)],ebony)
    ring((x,y,.029),.202,.0024,brass)
    ring((x,y,.065),.178,.0025,brass)
    turn((x,y,0),[(.009,.089),(.165,.076),(.185,.079),(.184,.091),(.171,.097)]+[(.172*cos(i/26*pi/2),.1+.163*sin(i/26*pi/2)) for i in range(26)],brass,142)
    cylinder((x,y,.258),.032,.018,ebony);cylinder((x,y,.275),.012,.04,brass)
    turn((x,y,.303),[(.002,0),(.042,.004),(.055,.011),(.053,.021),(.04,.025),(.001,.026)],brass)
    # Receipt book and pen on the corner of the counter.
    for z,m,w,h in [(.009,leather,.016,.546),(.043,pages,.058,.53),(.078,leather,.014,.546)]:box((.51,.5,z),(.61,h,w),m,.004,-.19)
    for j in range(3):box((.417,.42,.087+j*.005),(.415,.19,.004),paper,.002,-.32-.017*j)
    box((.64,-.221,.007),(.316,.503,.012),green,.005,.21)
    box((.632,-.206,.016),(.289,.453,.007),paper,.004,.21)
    for z,r,m,h in [(0,.009,ebony,.248),(.045,.010,brass,.008),(.183,.011,brass,.008),(.245,.009,brass,.026)]:
        pen=cylinder((.464-.64*z,-.321-.768*z,.011),r,h,m);pen.rotation_euler=(pi/2,0,-.695)
    light((-.38,-.7,.92),(.2,.03,.14),(1,.82,.66),29,.33,length=1.14)
    light((1.1,.43,.72),(.2,.04,.16),(1,.86,.57),43,.186,length=.83)
    light((.52,-.62,.39),(.2,.04,.11),(.77,.84,1),9,.1,length=.9)
    light((-.33,.15,.95),(.2,.05,0),(1,.82,.74),1.6,3.2,'SUN')
    for j in range(4):
        b=box((-.42+j*.27,.26,1.125),(.069,3,.02),leather,.001,-.56);b.visible_camera=False
    shoot('concierge',(.205,-1.18,.77),(.022,.0,.159),48,-.72,4.4)
    shoot('bell',(-.04,-.468,.36),(.202,.04,.216),68,-.65,1.8)

def clearance(original,jade,enamel,cream,lemon,steel,replace):
    """Re-light the same 2.34 m crop, with object positions sampled in metres."""
    rng=random.Random(454)
    scene.world.color=(.129,.159,.196)
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.view_settings.exposure=-.48
    scene.cycles.max_bounces=5
    scene.render.resolution_x=opt.width;scene.render.resolution_y=round(opt.width*9/16)
    scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB'
    scene.render.film_transparent=False;scene.render.use_file_extension=True;scene.render.use_stamp=False;scene.render.use_overwrite=False
    cam.location=(.57,0,4.50);cam.rotation_euler=(0,0,0);cam.data.type='ORTHO';cam.data.ortho_scale=2.34

    def paint(obj,finish):obj.data.materials[0]=finish

    def surface(colors,scale=8,stretch=(1,1,1),distort=1.1,rough=.56,coat=.0,grit=440,strength=.22,detail=8):
        m=material(colors[0][1],rough,coat=coat); t=m.node_tree; bs=t.nodes.get('Principled BSDF')
        coord=t.nodes.new('ShaderNodeTexCoord'); uv=coord.outputs['Object']
        mp=t.nodes.new('ShaderNodeVectorMath');mp.operation='MULTIPLY';mp.inputs[1].default_value=stretch;t.links.new(uv,mp.inputs[0])
        def noise(point,size,detail,k):
            n=t.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=size;n.inputs['Detail'].default_value=detail;n.inputs['Distortion'].default_value=k;n.inputs['Roughness'].default_value=.55
            t.links.new(point,n.inputs['Vector']);return n.outputs['Fac']
        value=noise(mp.outputs[0],scale,detail,distort)
        ramp=t.nodes.new('ShaderNodeValToRGB'); r=ramp.color_ramp;r.elements.remove(r.elements[1]);r.interpolation='EASE'
        for i,(p,c) in enumerate(colors):
            e=r.elements[0] if i==0 else r.elements.new(p); e.position=p;e.color=(*c,1)
        t.links.new(value,ramp.inputs[0]);t.links.new(ramp.outputs['Color'],bs.inputs['Base Color'])
        bump=t.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=strength;bump.inputs['Distance'].default_value=.003
        t.links.new(noise(uv,grit,4,.28),bump.inputs['Height']);t.links.new(bump.outputs[0],bs.inputs['Normal'])
        return m

    green=surface([(.21,(.006,.027,.020)),(.43,(.012,.065,.046)),(.52,(.038,.115,.085)),(.603,(.011,.05,.035)),(.675,(.074,.131,.086)),(.69,(.28,.30,.216)),(.697,(.038,.10,.066))],3.0,(2.2,1,1),1.15,.30,.23,strength=.085)
    lacquer=surface([(.2,(.18,.009,.005)),(.55,(.32,.018,.006)),(.8,(.39,.028,.013))],6,(11,1,1),.33,.38,.09,strength=.1)
    ceramic=surface([(.18,(.34,.26,.17)),(.4,(.63,.55,.4)),(.77,(.74,.70,.62))],9,rough=.34,coat=.19,strength=.11)
    wood=surface([(.18,(.04,.013,.006)),(.39,(.10,.031,.009)),(.49,(.19,.069,.024)),(.507,(.145,.040,.012)),(.63,(.265,.10,.023)),(.71,(.074,.021,.005))],3.35,(24,1,1),.38,.37,.12,grit=860,strength=.2)
    stone=surface([(.23,(.34,.285,.182)),(.49,(.63,.528,.387)),(.69,(.723,.64,.467)),(.78,(.43,.27,.17))],4,(1,1.6,1),.65,.58,grit=642,strength=.43)
    ink=material((.025,.016,.006),.6)
    # Retain the table, bentwood chairs, plates and food. Replace the placeholder utensils.
    for o in original:
        m=o.data.materials[0]
        if m in replace:
            scene.collection.objects.unlink(o);continue
        if m==jade:paint(o,green)
        if m==enamel:
            paint(o,lacquer)
            if o.type=='MESH' and o.location.z>.42:
                x,y,z=o.location
                scene.collection.objects.unlink(o)
                o=turn((x,y,z),[(.0001,0),(.19,0),(.198,.004),(.2,.009),(.2,.036),(.199,.042),(.195,.045),(.186,.046),(.14,.043),(.1,.041),(.001,.041)],lacquer,128)
            if o.location.x>.1 and o.location.y<0:o.location.x-=.052
            # The curved back is drawn in world coordinates in the source.
            if o.type=='MESH' and o.location.x==0 and o.data.vertices[0].co.x>.1 and o.data.vertices[0].co.y<0:o.location.x-=.052
            if o.type=='CURVE' and o.data.splines[0].points[0].co.x>.1 and o.data.splines[0].points[0].co.y<0:o.location.x-=.052
        if m==cream:
            paint(o,ceramic)
            if o.location.x!=0:
                ring((o.location.x,o.location.y,.780),.127,.0013,ink)
        if m==lemon:
            paint(o,material((.96,.24+rng.uniform(-.07,.12),.002),.45,0,.21,scale=35))
            cylinder((o.location.x,o.location.y,o.location.z+.043),.003,.003,ink)
    leafmat=material((.032,.074,.009),.39,0,.28,scale=58)
    def leaf(x,y,z,theta,L,w,tilt=0):
        verts=[];faces=[]
        for i in range(14):
            u=i/13;a=.0001+sin(u*pi)**.84
            for j in (-1,0,1):verts.append((L*u,a*j*w+.009*u*u,tilt*u+.012*a+.007*abs(j)*a))
            if i:
                for j in (0,1):
                    k=i*3+j;faces.append((k-3,k-2,k+1,k))
        obj=mesh(verts,faces,leafmat,(x,y,z),smooth=True);obj.rotation_euler.z=theta
        return obj
    for x,y,ang,z in [(-.04,-.10,-2.1,.953),(.014,-.015,.42,.97),(.01,-.05,.08,.968),(-.095,-.07,2.4,.92)]:leaf(x,y,z,ang,.107,.023,-.022)
    # Set one espresso down; the other place holds a folded napkin.
    coffee=material((.045,.017,.004),.18,coat=.14);edge=material((.23,.074,.013),.31)
    def cup(x,y,s):
        cylinder((x,y,.755),.076,.009,ceramic)
        turn((x,y,.765),[(.0001,0),(.025,0),(.032,.008),(.04,.045),(.044,.06),(.043,.063),(.04,.063),(.032,.025),(.022,.012),(.001,.012)],ceramic)
        cylinder((x,y,.814),.039,.002,coffee);ring((x,y,.816),.037,.0019,edge)
        ring((x+.046*cos(s),y+.046*sin(s),.8),.017,.004,ceramic,(pi/2,0,s))
    cup(.161,.19,-.12)
    for x,y,a in [(.24,-.234,.14),(.27,.55,-.04),(-.264,.238,-.15),(-.248,-.219,.26)]:
        u=x+.076*cos(a);v=y+.076*sin(a)
        bowl=ball((u,v,.767),(.032,.01,.005),steel);bowl.scale.y=.58;bowl.rotation_euler.z=a
        line([(x-.123*cos(a),y-.123*sin(a),.761),(x+.05*cos(a),y+.05*sin(a),.767)],.0042,steel)
    flax=surface([(.26,(.18,.094,.051)),(.71,(.38,.294,.17))],48,rough=.8,grit=935,strength=.4)
    for i in range(3):box((.275-.012*i,-.38+.007*i,.784+i*.004),(.118,.222,.005),flax,.002,-.21+i*.018)
    # Tiny seam along the folded edge.
    for i in range(36):
        y=-.466+i*.0056
        box((.292+.21*(y+.366),y,.795),(.001,.0034,.001),ceramic,.0002,-.21)
    subject=[o for o in scene.objects if o.type in ('MESH','CURVE')]
    for o in subject:o.location.x-=.075
    # Keep reflected light on the rim rather than washing out the flat surfaces.
    for m,spec,coat in [(green,.17,.045),(lacquer,.20,.026),(wood,.185,.018)]:
        bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Specular IOR Level'].default_value=spec;bs.inputs['Coat Weight'].default_value=coat
    # The front of the sideboard is exactly 1.275 m; no projecting pulls.
    box((0,0,-.072),(6,8,.1),material((.18,.131,.095)))
    for i in range(-3,4):
        for j in range(-3,4):box((.847+i*.813,.0+j*.834,-.013),(.811,.832,.026),stone,.001)
    box((1.69,0,.75),(.13,6,1.50),ink,.001).visible_shadow=False
    wall0=set(scene.objects)
    box((1.45,0,.42),(.332,2.9,.78),wood,.009)
    for j in range(-46,47):box((1.289,j*.027,.42),(.028,.023,.778),wood,.005)
    for i in (-1,1):box((1.45,i*.719,.808),(.35,1.436,.04),wood,.004)
    # Linen book and fired clay bud vase on the walnut.
    for z,m in [(.831,ink),(.855,ceramic),(.88,flax)]:box((1.459,-.33,z),(.213,.29,.044 if m==ceramic else .005),m,.001,-.12)
    for i in range(3):box((1.377+.004*i,-.322,.8827),(.001,.263,.0008),ink,.0001,-.12)
    box((1.48,-.484,.842),(.011,.034,.0016),lacquer,.0001,-.12)
    jar=surface([(.12,(.07,.03,.011)),(.41,(.183,.089,.05)),(.59,(.26,.131,.071)),(.8,(.085,.034,.016))],23,rough=.74,grit=520,strength=.56)
    turn((1.478,.36,.83),[(.001,0),(.073,0),(.118,.065),(.123,.09),(.110,.131),(.051,.182),(.042,.244),(.048,.251),(.036,.252),(.032,.22),(.03,.117)],jar)
    for k in [0,1,2]:
        x0=1.474;y0=.36
        for j in range(11):
            x=x0-.014+(k-1)*.009;y=y0+.027
            z=1.068+j*.016
            line([(x0,y0,z-.016),(x,y,z)],.0018,ink)
            if j>2:leaf(x,y,z,1.85+(-1)**j*rng.uniform(.38,1),rng.uniform(.054,.104),.013,.027)
            x0=x;y0=y
    cabinet=list(set(scene.objects)-wall0)
    # Glancing directional light and off-camera joinery. Keep the measuring strip unobstructed.
    light((-.6,2.7,2.65),(.12,0,.5),(.74,.82,1),71,3.4)
    light((-2.25,-.66,1.9),(.1,0,.45),(.87,.92,1),71,2.6)
    light((.09,.22,1),(0,0,0),(1,.818,.615),4.65,2.05,'SUN')
    for x,w in [(-.24,.14),(-.051,.055),(.428,.073),(1.906,.055)]:
        flag=box((x,.475,2.15),(w,4,.032),ink,.005,-.48);flag.visible_camera=False
    for y,w in [(-.532,1.02),(1.52,.74)]:
        flag=box((.35,y,2.15),(5,w,.054),ink,.004,-.235);flag.visible_camera=False

    # A few olive leaves beyond the window. Only their soft projected shadows enter frame.
    for bx,by,angle in [(-.41,.62,.64),(-.26,.81,-.17),(-.14,.919,-.41),(1.99,-.12,2.51),(1.943,-.11,2.95)]:
        for j in range(14):
            a=angle+sin(j*.4)*.164
            obj=leaf(bx+.032*j*cos(a),by+.032*j*sin(a),2.72+rng.random()*.12,a+(-1)**j*rng.uniform(.4,1.6),rng.uniform(.087,.16),rng.uniform(.012,.029));obj.visible_camera=False

    def shot(name,show_board=True):
        if (out/(name+'.png')).exists(): raise FileExistsError(name)
        for o in cabinet:o.hide_render=not show_board
        print('Shot',name,flush=True)
        scene.render.filepath=str(out/(name+'.png'));bpy.ops.render.render(write_still=True,scene=scene.name)

    shot('combined')
    shot('table',False)
    for i in range(1,5):
        for o in cabinet:o.location.x+=.07
        shot('joinery-'+str(5-i))
    for o in cabinet:o.location.x-=.28
    for i in range(1,8):
        for o in subject:o.location.x-=.0275
        shot('travel-'+str(i))
    for o in subject:o.location.x-=.0275
    shot('shifted')

if opt.only=='clearance':dining()
else:
    for fn in [dining,mix,stay]:
        if opt.only in (None,fn.__name__):fn()
