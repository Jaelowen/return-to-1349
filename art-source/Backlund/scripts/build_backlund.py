"""Blender 4.5 LTS: assemble a metre-scale, editable rainy Backlund street.
Usage: blender -b --factory-startup --python-exit-code 1 --python THIS -- OUTPUT_DIR
Downloads are documented in ASSET_SOURCES.md. No runtime rain, fog or lights exported.
"""
import bpy, math, json, sys, random, hashlib
from pathlib import Path
from mathutils import Vector, Matrix
R=Path(sys.argv[sys.argv.index('--')+1]).resolve()
random.seed(22)
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene
S.unit_settings.system='METRIC';S.unit_settings.scale_length=1
S.render.engine='CYCLES';S.cycles.device='CPU';S.cycles.samples=20;S.cycles.use_denoising=True
S.render.resolution_x=1440;S.render.resolution_y=900;S.render.resolution_percentage=100
S.render.image_settings.file_format='PNG';S.view_settings.view_transform='AgX'
COL={}
for name in ['01_Roads','02_Foundation_22','03_Corner_Shop','04_Terrace_Houses','05_Saint_Samuel','06_Street_Props','90_Audrey_Scale_Reference','91_Preview_Rig']:
    c=bpy.data.collections.new(name);S.collection.children.link(c);COL[name]=c
C=COL['01_Roads']
def link(o,col=None):
    for c in list(o.users_collection):c.objects.unlink(o)
    (col or C).objects.link(o)
    return o
def mat(name,col,rough=.6,metal=0,emission=0):
    m=bpy.data.materials.new(name);m.use_nodes=True;m.diffuse_color=(*col,1)
    p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*col,1);p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal
    if emission:p.inputs['Emission Color'].default_value=(*col,1);p.inputs['Emission Strength'].default_value=emission
    return m
def pbr(name,prefix,rough=.6,tint=(1,1,1)):
    m=mat(name,tint,rough);n=m.node_tree.nodes;p=n.get('Principled BSDF');l=m.node_tree.links
    for suffix,socket,color in [('_Color.jpg','Base Color',True),('_NormalGL.jpg','Normal',False),('_Roughness.jpg','Roughness',False)]:
        path=R/'textures'/(prefix+suffix)
        if not path.exists():continue
        tex=n.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(path),check_existing=True);tex.image.colorspace_settings.name='sRGB' if color else 'Non-Color'
        if socket=='Normal':
            norm=n.new('ShaderNodeNormalMap');norm.inputs['Strength'].default_value=.55;l.new(tex.outputs['Color'],norm.inputs['Color']);l.new(norm.outputs['Normal'],p.inputs['Normal'])
        elif socket=='Roughness':
            # Wetness is baked as a scalar multiplier in the ORM texture on glTF export.
            mul=n.new('ShaderNodeMath');mul.operation='MULTIPLY';mul.inputs[1].default_value=rough;l.new(tex.outputs['Color'],mul.inputs[0]);l.new(mul.outputs[0],p.inputs[socket])
        else:l.new(tex.outputs['Color'],p.inputs[socket])
    return m
brick=pbr('Sooted London brick | ambientCG Bricks001','Bricks001_1K-JPG',.8)
road=pbr('Rain wet stone setts | ambientCG PavingStones001','PavingStones001_1K-JPG',.28)
paving=pbr('Cut pavement stone | ambientCG PavingStones001','PavingStones001_1K-JPG',.72)
stone=mat('Aged Portland stone',(.44,.41,.34),.8)
cream=mat('Ivory painted joinery',(.69,.64,.52),.55)
dark=mat('Blue black iron',(.014,.022,.025),.38,.65)
slate=mat('Rain dark slate',(.055,.067,.077),.4)
teal=mat('Shop deep petrol green',(.026,.10,.096),.36)
gold=mat('Aged brass',(.55,.34,.105),.3,.7)
ivory=mat('Readable ivory lettering',(.95,.79,.48),.4,0,.18)
glass=mat('Opaque unlit glazing',(.025,.044,.05),.18,.32)
lit=mat('Warm occupied windows',(.9,.41,.12),.26,0,.85)
lampcore=mat('Gas mantle | warm emission', (1,.55,.16),.25,0,5)
doorcolors=[mat('Door '+n,c,.4) for n,c in [('oxblood',(.17,.025,.024)),('bottle green',(.025,.09,.065)),('navy',(.024,.04,.085)),('umber',(.11,.058,.029))]]
def uv(o,scale=2):
    if o.type!='MESH':return
    layer=o.data.uv_layers.active or o.data.uv_layers.new(name='UVMap')
    for f in o.data.polygons:
        axis=max(range(3),key=lambda i:abs(f.normal[i]));ab=(0,1) if axis==2 else (0,2) if axis==1 else (1,2)
        for i in f.loop_indices:
            v=o.data.vertices[o.data.loops[i].vertex_index].co
            layer.data[i].uv=(v[ab[0]]/scale,v[ab[1]]/scale)
def box(name,loc,dim,m,bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc);o=link(bpy.context.object);o.name=name;o.dimensions=dim
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if m:o.data.materials.append(m)
    uv(o)
    if bevel:
        b=o.modifiers.new('Soft stone edges','BEVEL');b.width=bevel;b.segments=2
        o.modifiers.new('Weighted corner normals','WEIGHTED_NORMAL')
    return o
def mesh(name,verts,faces,m):
    d=bpy.data.meshes.new(name);d.from_pydata(verts,[],faces);d.update();o=bpy.data.objects.new(name,d);C.objects.link(o)
    if m:d.materials.append(m)
    uv(o);return o
def prism(name,poly,z0,z1,m):
    n=len(poly);v=[(x,y,z) for z in (z0,z1) for x,y in poly]
    f=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n)for i in range(n)]
    return mesh(name,v,f,m)
def line(name,pts,r,m):
    d=bpy.data.curves.new(name,'CURVE');d.dimensions='3D';d.resolution_u=1;d.bevel_depth=r;d.bevel_resolution=1
    p=d.splines.new('POLY');p.points.add(len(pts)-1)
    for a,b in zip(p.points,pts):a.co=(*b,1)
    o=bpy.data.objects.new(name,d);C.objects.link(o);d.materials.append(m);return o
def cyl(name,loc,r,depth,m,verts=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=r,depth=depth,location=loc);o=link(bpy.context.object);o.name=name;o.data.materials.append(m);uv(o);return o
font=bpy.data.fonts.load('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf')
fontbold=bpy.data.fonts.load('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf')
def text(name,body,loc,size,m=ivory,rot=0,bold=False):
    d=bpy.data.curves.new(name,'FONT');d.body=body;d.font=fontbold if bold else font;d.align_x='CENTER';d.align_y='CENTER';d.size=size;d.extrude=.0015;d.resolution_u=4
    o=bpy.data.objects.new(name,d);C.objects.link(o);o.location=loc;o.rotation_euler=(math.pi/2,0,rot);d.materials.append(m);o['editable_sign']=True;return o
def facade(name,center,w,h,rot=0,m=glass):
    # local outward is -Y. Frames and mullions remain real geometry.
    center=Vector(center);r=Matrix.Rotation(rot,4,'Z')
    def b(s,off,dim,ma):
        ob=box(name+' '+s,center+r@Vector(off),dim,ma,.012);ob.rotation_euler.z=rot;return ob
    b('glazing',(0,0,0),(w,.075,h),m)
    for x in [-w/2,w/2]:b('jamb',(x,-.065,0),(.11,.17,h+.18),cream)
    for z in [-h/2,h/2]:b('sill' if z<0 else 'lintel',(0,-.07,z),(w+.24,.23,.13),cream)
    b('mullion',(0,-.09,0),(.055,.11,h),cream);b('transom',(0,-.09,0),(w,.11,.055),cream)
    return b
def light(name,typ,loc,power,color,size=2,focus=None):
    d=bpy.data.lights.new(name,typ);d.energy=power;d.color=color
    if typ=='AREA':d.shape='DISK';d.size=size
    else:d.shadow_soft_size=size
    o=bpy.data.objects.new(name,d);COL['91_Preview_Rig'].objects.link(o);o.location=loc
    if focus:o.rotation_euler=(Vector(focus)-o.location).to_track_quat('-Z','Y').to_euler()
    return o

# Road cross: clear carriageways, continuous pavement and proper rounded kerbs.
box('ROAD_MAIN_6.5m',(0,0,-.12),(140,6.5,.24),road)
box('ROAD_NORTH_4.5m',(0,36.625,-.12),(4.5,66.75,.24),road)
box('ROAD_SOUTH_4.5m',(0,-36.625,-.12),(4.5,66.75,.24),road)
for sx in [-1,1]:
    for sy in [-1,1]:
        arc=[(2.25+.7+.7*math.cos(a),3.25+.7+.7*math.sin(a))for a in [math.pi+i*math.pi/2/8 for i in range(9)]]
        poly=[(2.95,3.25),(70,3.25),(70,70),(2.25,70),(2.25,3.95)]+arc[1:-1]
        poly=[(sx*x,sy*y)for x,y in poly]
        if sx*sy<0:poly.reverse()
        prism('Pavement quadrant '+str((sx,sy)),poly,0,.16,paving)
        for i in range(89):
            x=2.95+(i+.5)*.75
            box('Main kerbstone',(sx*x,sy*3.345,.105),(.735,.19,.21),stone,.018)
        for i in range(87):
            y=3.95+(i+.5)*.75
            box('Lane kerbstone',(sx*2.345,sy*y,.105),(.19,.735,.21),stone,.018)
        for i in range(8):
            innerarc=[(2.95+.605*math.cos(a),3.95+.605*math.sin(a))for a in [math.pi+j*math.pi/2/8 for j in range(9)]]
            a=innerarc[i];b=innerarc[i+1];mid=((a[0]+b[0])/2,(a[1]+b[1])/2)
            o=box('Rounded corner kerb',(sx*mid[0],sy*mid[1],.105),((Vector(a)-Vector(b)).length+.01,.19,.21),stone,.012)
            o.rotation_euler.z=math.atan2(sy*(b[1]-a[1]),sx*(b[0]-a[0]))
        # A contrasting back-edge strip makes the specified walkway width legible.
        box('Main pavement 1.6m back edge',(sx*36.7,sy*4.85,.17),(66.6,.045,.025),stone)
        box('Lane pavement 1.2m back edge',(sx*3.45,sy*37,.17),(.045,65,.025),stone)

def import_asset(name):
    before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(R/'sources'/(name+'.glb')))
    imported=[o for o in bpy.data.objects if o not in before]
    # Bake root coordinate conversion, retain a clean, ground-centred module origin.
    meshes=[]
    for o in imported:
        if o.type=='MESH':
            world=o.matrix_world.copy();o.parent=None;o.matrix_world=world
            bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
            meshes.append(o)
    for o in imported:
        if o.type!='MESH':bpy.data.objects.remove(o,do_unlink=True)
    return meshes

# One downloaded Victorian terrace is the modular source for all four street arms.
C=COL['04_Terrace_Houses'];templates=import_asset('terrace')
for o in templates:
    for i,m in enumerate(list(o.data.materials)):
        n=m.name.lower()
        o.data.materials[i]=brick if 'brick' in n else cream if 'warm white' in n else slate if 'light' in n else gold if 'brass' in n else stone if 'mid grey' in n else doorcolors[1] if 'bottle green' in n else doorcolors[3] if 'dark wood' in n else glass if 'black dark' in n else dark
    uv(o,2.05)
terrace_placements=[]
def terrace(label,x,y,rot=0):
    r=Matrix.Rotation(rot,4,'Z');root=Vector((x,y,.16))
    for src in templates:
        o=src.copy();o.data=src.data;C.objects.link(o);o.name=label+' | '+src.name;o.location=root;o.rotation_euler.z=rot
    terrace_placements.append({'name':label,'origin':[x,y,.16],'rotation_z':rot,'module_width_m':15.37})
    # Distinct small household plaques and selected lit windows over reused facade.
    for k,dx in enumerate([-6.45,1.45,3.55]):
        p=root+r@Vector((dx+.6,-5.36,2.25));pl=box(label+' house plate',p,(.29,.065,.32),dark,.015);pl.rotation_euler.z=rot
        text(label+' house number',str(24+len(terrace_placements)*3+k),p+r@Vector((0,-.042,0)),.18,ivory,rot)
    for dx,z in [(-4.65,4.6),(5.8,4.6),(.6,1.9)]:
        p=root+r@Vector((dx,-5.36,z));o=box(label+' warm pane',p,(.63,.026,1.06),lit);o.rotation_euler.z=rot
terrace('C southeast main',12.0,-11.95,math.pi)
terrace('C southeast extension',27.35,-11.95,math.pi)
terrace('C southwest main',-20.3,-11.95,math.pi)
terrace('C northeast main',12.0,11.95)
terrace('C northeast extension',27.35,11.95)
terrace('C northwest roof screen',-27.0,11.95)
# User-requested infill: carry the less populated east/west street to both ends.
for x in [42.7,58.05]:
    terrace('C east main north '+str(x),x,11.95)
    terrace('C east main south '+str(x),x,-11.95,math.pi)
for x in [-42.35,-57.7]:terrace('C west main north '+str(x),x,11.95)
for x in [-35.65,-51.0]:terrace('C west main south '+str(x),x,-11.95,math.pi)
# Long, two-sided south alley closes both reverse-camera sightlines.
for y in [-27.0,-42.35,-57.7]:
    terrace('C south west lane '+str(y),-10.54,y,math.pi/2)
    terrace('C south east lane '+str(y),10.54,y,-math.pi/2)
for y in [27,42.35,57.7]:
    terrace('C north west lane '+str(y),-10.54,y,math.pi/2)
    terrace('C north east lane '+str(y),10.54,y,-math.pi/2)
for src in templates:bpy.data.objects.remove(src,do_unlink=True)

# A: institution with a genuine 0.65 m recessed entrance, low approach and separate 22.
C=COL['02_Foundation_22'];fx=-13;front=5.9
box('Foundation upper brick body',(fx,9.9,7.25),(12,8,6.2),brick)
for dx in [-4,4]:box('Foundation ground floor wing',(fx+dx,9.9,2.2),(4,8,4.05),stone)
box('Recessed entrance rear wall',(fx,10.27,2.15),(4,7.45,3.95),stone)
for i in range(3):box('Foundation low step '+str(i+1),(fx,5.14+i*.39,.16+(i+1)*.075),(3.25-i*.12,.80,.15*(i+1)),stone,.025)
box('22 recessed oak double door',(fx,6.56,1.9),(2.05,.14,2.6),doorcolors[1],.025)
for dx in [-.49,.49]:
    for z in [1.1,2.05]:box('Foundation door inset',(fx+dx,6.465,z),(.78,.025,.62),dark,.015)
    cyl('Door brass knob',(fx+dx*.18,6.4,1.65),.045,.10,gold)
box('Entrance recess ceiling',(fx,6.1,3.55),(4,1.25,.4),stone,.035)
for dx in [-1.65,1.65]:box('Entrance fluted pier',(fx+dx,5.81,1.95),(.28,.45,3.6),cream,.03)
for z in [.35,4.12,7.5,10.5,10.8]:box('Foundation string course',(fx,9.9,z),(12.35,8.3,.22),stone,.025)
for dx in [-4.4,-2.5,2.5,4.4]:
    for z in [5.7,8.9]:facade('Foundation sash',(fx+dx,5.83,z),1.2,1.9,m=lit if dx==-4.4 or z==8.9 and dx==2.5 else glass)
for dx in [-4.25,4.25]:facade('Foundation ground sash',(fx+dx,5.82,2.15),1.75,2.1)
base=[(fx-6.3,5.65),(fx+6.3,5.65),(fx+6.3,14.15),(fx-6.3,14.15)]
verts=[(*p,10.93)for p in base]+[(fx-4,9.9,13.15),(fx+4,9.9,13.15)]
mesh('Foundation hipped slate roof',verts,[(0,1,5,4),(1,2,5),(2,3,4,5),(3,0,4)],slate)
for dx in [-4.7,4.7]:box('Foundation chimney',(fx+dx,11.7,12.6),(.65,.8,2.5),brick)
box('Foundation inscription board',(fx,5.62,3.87),(9.55,.15,.65),dark,.035)
text('Foundation institutional sign EDITABLE','LOEN CHARITY BURSARY FOUNDATION',(fx,5.525,3.87),.35,ivory,bold=True)
box('22 separate address plaque',(-10.52,5.61,2.42),(1.05,.16,1.16),dark,.055)
text('22 address EDITABLE','22',(-10.52,5.505,2.44),.77,ivory,bold=True)
light('Foundation address wash','AREA',(-10.5,4.95,3.7),75,(1,.68,.35),1,(-10.5,5.7,2.3))

# B: cut northeast corner, glazing on BOTH streets, diagonal entrance and iron tea sign.
C=COL['03_Corner_Shop']
poly=[(-12.6,-13.7),(-3.45,-13.7),(-3.45,-6.25),(-4.85,-4.85),(-12.6,-4.85)]
prism('Shop five-sided chamfer body',poly,.16,8.5,brick)
prism('Shop lower painted shopfront',poly,.16,3.35,teal)
for z in [.38,3.32,6.35,8.5]:
    for a,b in zip(poly,poly[1:]+poly[:1]):
        v=Vector(b)-Vector(a);o=box('Shop continuous cornice',((a[0]+b[0])/2,(a[1]+b[1])/2,z),(v.length+.08,.18,.17),cream if z!=3.32 else gold,.015);o.rotation_euler.z=math.atan2(v.y,v.x)
facade('Shop MAIN STREET display',(-8.7,-4.77,1.91),5.45,2.1,math.pi,lit)
facade('Shop SOUTH ALLEY display',(-3.37,-10.08,1.91),4.65,2.1,math.pi/2,lit)
for pos,rot in [((-8.7,-4.61,1.9),math.pi),((-3.21,-10.08,1.9),math.pi/2)]:
    r=Matrix.Rotation(rot,4,'Z');p=Vector(pos)
    for i in range(9):
        q=p+r@Vector(((i-4)*.44,-.01,-.55));o=box('Tea tin in display',q,(.19,.12,.29+.07*(i%3)),doorcolors[i%4],.015);o.rotation_euler.z=rot
    bar=box('Shop display shelf',p+r@Vector((0,-.02,-.75)),(4.1,.17,.055),gold);bar.rotation_euler.z=rot
ch=Vector((-4.15,-5.55,1.65));r=math.pi*3/4
facade('Shop diagonal doorway',ch,1.12,2.5,r,doorcolors[1])
text('Shop diagonal OPEN editable','OPEN',ch+Vector((.095,.095,.5)),.16,ivory,r)
for x in [-10.8,-7.6]:facade('Shop upper main sash',(x,-4.76,5.05),1.1,1.8,math.pi)
for y in [-8,-11.4]:facade('Shop upper side sash',(-3.35,y,5.05),1.1,1.8,math.pi/2,m=lit if y==-11.4 else glass)
roofbase=[(x+(-.15 if x<-10 else .15),y+(-.15 if y<-10 else .15))for x,y in poly]
prism('Shop roof lower lip',roofbase,8.52,8.7,slate)
roofverts=[(x,y,8.7)for x,y in roofbase]+[(-8,-9.3,10.6)]
mesh('Shop radial hipped roof',roofverts,[(i,(i+1)%5,5)for i in range(5)],slate)
box('Shop brick chimney',(-10.7,-11.9,10),(.7,.7,2.2),brick)
box('Shop chimney cap',(-10.7,-11.9,11.12),(.86,.86,.13),stone)
box('Tea merchant fascia MAIN',(-8.6,-4.61,3.02),(5.8,.12,.47),teal,.015)
text('Shop fascia MAIN editable','PHELPS  •  TEA MERCHANT',(-8.6,-4.53,3.02),.25,ivory,math.pi)
side=box('Tea merchant fascia SIDE',(-3.2,-10,3.02),(.12,5.6,.47),teal,.015)
text('Shop fascia SIDE editable','TEAS  •  COFFEE  •  SPICES',(-3.12,-10,3.02),.25,ivory,math.pi/2)
normal=Vector((1,1,0)).normalized();anchor=Vector((-4.12,-5.52,3.65));end=anchor+normal*1.23
line('Projecting iron bracket',[anchor,end,end+Vector((0,0,-.21))],.032,dark)
line('Bracket scroll',[anchor+Vector((0,0,-.48)),anchor+normal*.4+Vector((0,0,-.4)),anchor+normal*.8+Vector((0,0,-.06))],.022,dark)
signcenter=end+Vector((0,0,-.79));signangle=math.pi/4
board=box('Double-sided projecting tea sign',signcenter,(1.13,.11,1.02),dark,.055);board.rotation_euler.z=signangle
for side in [-1,1]:
    angle=signangle if side<0 else signangle+math.pi
    nr=Matrix.Rotation(angle,4,'Z');center=signcenter+nr@Vector((0,-.074,0))
    # Simple teacup silhouette: reads from both approaches, with no invented script.
    def point(x,z):return center+nr@Vector((x,-.01,z))
    line('Tea sign cup outline',[point(-.28,.2),point(-.2,-.1),point(.18,-.1),point(.27,.2)],.026,gold)
    line('Tea sign handle',[point(.26,.16),point(.43,.17),point(.43,-.01),point(.20,-.03)],.024,gold)
    line('Tea sign saucer',[point(-.35,-.19),point(.35,-.19)],.025,gold)
    text('Tea sign face EDITABLE','TEA',center+Vector((0,0,-.35)),.19,ivory,angle,bold=True)

# D: reuse a real gothic cathedral, preserve symmetric west towers and suppress centre spire.
C=COL['05_Saint_Samuel'];church=import_asset('cathedral')
churchstone=mat('Saint Samuel soot-dark limestone',(.10,.125,.14),.83)
for o in church:
    link(o);o.name='Saint Samuel | '+o.name
    if 'Crossing spire' in o.name or 'Crosses' in o.name:
        bpy.data.objects.remove(o,do_unlink=True);continue
    o.scale=(.42,.42,.42);o.location=(-32,44,.16)
    for i,m in enumerate(list(o.data.materials)):
        if 'limestone' in m.name.lower():o.data.materials[i]=churchstone
        elif 'lead' in m.name.lower():o.data.materials[i]=slate
        elif 'gilded' in m.name.lower():o.data.materials[i]=dark

# Five shared cast-iron gas lamps, including the hero corner lamp.
C=COL['06_Street_Props'];lamps=import_asset('street-lamp');lamp=lamps[0];link(lamp)
bpy.context.view_layer.objects.active=lamp
dec=lamp.modifiers.new('Street prop LOD | retain silhouette','DECIMATE');dec.ratio=.16;bpy.ops.object.modifier_apply(modifier=dec.name)
for i,m in enumerate(lamp.data.materials):
    if 'bulb' in m.name.lower():lamp.data.materials[i]=lampcore
    elif 'glass' in m.name.lower():
        lamp.data.materials[i]=mat('Gas lantern amber glass',(.41,.23,.07),.18,0,.5)
lamp_positions=[(-21,3.75),(-10.55,3.75),(12,3.75),(-5.2,-3.94),(7.8,-3.94)]
for i,(x,y) in enumerate(lamp_positions):
    o=lamp if i==0 else lamp.copy()
    if i:C.objects.link(o)
    o.name='GasLamp_'+str(i+1).zfill(2);o.location=(x,y,.16);o.rotation_euler.z=math.pi/2 if i==3 else 0
    # Independent mantle ensures an unambiguous visible emissive core in all renderers.
    core=cyl('GasLamp_'+str(i+1).zfill(2)+'_Mantle',(x,y,3.49),.055,.18,lampcore)
    light('Gas pool '+str(i+1),'POINT',(x,y,3.50),150,(1,.56,.24),.28)
    # Warm ground patch is light only; never put fake cones in the static GLB.
for x,y,rot in [(-8.5,5.70,0),(-3.32,-7.25,math.pi/2)]:
    b=box('PHELPS STREET enamel street plate',(x,y,2.87),(2.6,.09,.48),dark,.045);b.rotation_euler.z=rot
    text('PHELPS STREET EDITABLE','PHELPS STREET',(x+(.065 if rot else 0),y-(.065 if not rot else 0),2.87),.235,ivory,rot,bold=True)
# Drainage grates and restrained street dressing, outside the 1.2 m walking lane.
for x,y in [(-2.16,-4.9),(-8,-3.18),(5,3.18),(2.16,8)]:
    box('Gutter drain frame',(x,y,.018),(.38,.5,.035),dark,.012)
    for dx in [-.12,-.06,0,.06,.12]:box('Drain slit',(x+dx,y,.04),(.025,.4,.02),slate)
for x,y in [(-11.9,-6),(-12,-6.6),(-25.6,5.4)]:
    cyl('Delivery barrel',(x,y,.57),.29,.80,doorcolors[3],12)
    for z in [.3,.84]:
        bpy.ops.mesh.primitive_torus_add(major_segments=12,minor_segments=4,location=(x,y,z),major_radius=.293,minor_radius=.018);o=link(bpy.context.object);o.name='Barrel iron hoop';o.data.materials.append(dark)
# Far ends: genuine ground/buildings continue beyond all acceptance cameras.
for sy in [-1,1]:
    box('Far lane terminating frontage',(0,sy*68,5.1),(7.5,2.3,10),brick)
    for x in [-2,0,2]:facade('Far end sash',(x,sy*66.79,5.3),1,1.6,0 if sy>0 else math.pi)
for sx in [-1,1]:box('Far main street skyline',(sx*67,0,5),(3,16,10),brick)

# Editable source: keep the existing Audrey asset as a separate, non-exported scale rig.
C=COL['90_Audrey_Scale_Reference'];before=set(bpy.data.objects)
audrey_path=R/'sources'/'audrey-scale.glb'
if not audrey_path.exists():audrey_path=R.parent/'audrey-walk-variants'/'audrey-walk-variants.glb'
bpy.ops.import_scene.gltf(filepath=str(audrey_path))
audrey=[o for o in bpy.data.objects if o not in before]
ar=bpy.data.objects.new('AUDREY reference placement',None);C.objects.link(ar)
for o in audrey:
    if any(c.name=='glTF_not_exported' for c in o.users_collection):continue
    link(o)
    if not o.parent:o.parent=ar
for o in audrey:
    if o.type=='ARMATURE' and o.animation_data:
        for track in o.animation_data.nla_tracks:track.mute=True
        if bpy.data.actions.get('Idle'):o.animation_data.action=bpy.data.actions.get('Idle')
S.frame_set(0);bpy.context.view_layer.update()
ar.location=(-2.9,-10,.16);ar.rotation_euler.z=math.pi

# Preview rig only: cool dusk plus warm local gaslight. Fog/rain belong to Three.js.
world=bpy.data.worlds.new('Rainy dusk sky');S.world=world;world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.16,.235,.32,1);world.node_tree.nodes['Background'].inputs[1].default_value=.45
light('Clouded dusk key','AREA',(-8,-8,30),16000,(.46,.64,1),35,(0,0,0))
light('Soft street ambient','AREA',(12,2,18),8500,(.58,.73,1),25,(-10,0,3))
light('South alley sky opening','AREA',(0,-23,18),7000,(.50,.66,1),22,(0,-20,0))
light('Cathedral silhouette rim','AREA',(-30,40,40),22000,(.45,.59,.85),25,(-32,19,18))
C=COL['91_Preview_Rig']
camera_specs={
 '01-overview':{'position':[0,-.001,130],'target':[0,0,0],'ortho':220,'audrey':[-2.9,-15,.16],'heading':math.pi},
 '02-south-alley':{'position':[-1.55,-20.5,2.30],'target':[-3.8,-4.8,2.9],'lens':25,'audrey':[-2.9,-14,.16],'heading':math.pi},
 '03-shop-turn':{'position':[.35,-10.4,2.45],'target':[-7,1.5,3.4],'lens':24,'audrey':[-2.9,-5.3,.16],'heading':math.pi*.65},
 '04-foundation-towers':{'position':[-2.9,-4.05,2.3],'target':[-21,10,7],'lens':18,'audrey':[-8,-4.08,.16],'heading':-math.pi/2},
 '05-reverse-alley':{'position':[-1.25,-5.5,2.35],'target':[-3.6,-24,2.9],'lens':24,'audrey':[-2.9,-10,.16],'heading':math.pi},
 '06-number-22':{'position':[-8.3,-3.5,2.5],'target':[-10.52,5.7,2.7],'lens':55,'audrey':[-8,-4.08,.16],'heading':-math.pi/2},
}
for name,spec in camera_specs.items():
    d=bpy.data.cameras.new(name);o=bpy.data.objects.new(name,d);C.objects.link(o);o.location=spec['position'];o.rotation_euler=(Vector(spec['target'])-o.location).to_track_quat('-Z','Y').to_euler()
    d.clip_start=.08;d.clip_end=250
    if 'ortho'in spec:d.type='ORTHO';d.ortho_scale=spec['ortho']
    else:d.lens=spec['lens']
S.camera=bpy.data.objects['04-foundation-towers']
ar.location=camera_specs['04-foundation-towers']['audrey'];ar.rotation_euler.z=camera_specs['04-foundation-towers']['heading']

# Reduce oversized downloaded maps; retain portable source textures/fonts by packing.
for image in bpy.data.images:
    if image.source=='FILE' and max(image.size)>1024:
        f=1024/max(image.size);image.scale(max(1,round(image.size[0]*f)),max(1,round(image.size[1]*f)))
    if image.source=='FILE':
        try:image.pack()
        except RuntimeError:pass
bpy.ops.file.pack_all()
S['scene_description']='Backlund / Phelps Street / metre-scale editable static environment'
S['carriageways_m']='main 6.5; north/south 4.5'
S['walking_strips_m']='main 1.6 each side; north/south 1.2 each side'
S['static_export_excludes']='Audrey, cameras, preview lights, runtime fog/rain'
S['reference_layout']='reference/Backlund-Crossroads.png'
S['lamp_count']=5
for c in COL.values():
    for o in c.objects:
        if o.type=='MESH' and c.name[:2] in ['01','02','03','04','05','06']:o['static_environment']=True
(R/'validation'/'camera-route.json').write_text(json.dumps(camera_specs,indent=2))
(R/'validation'/'layout.json').write_text(json.dumps({'blender_axes':'X east, Y north, Z up; glTF X east, Y up, Z south','main_carriageway_m':6.5,'main_sidewalk_m':1.6,'lane_carriageway_m':4.5,'lane_sidewalk_m':1.2,'foundation_entrance_recess_m':.65,'shop_chamfer_m':1.4,'lamp_positions_blender':lamp_positions,'terraces':terrace_placements,'church_uniform_scale':.42,'church_origin':[-32,44,.16]},indent=2))
bpy.ops.wm.save_as_mainfile(filepath=str(R/'backlund.blend'))

# Export copies only; saved source objects and editable fonts are retained.
exec(compile(Path(__file__).with_name('export_backlund.py').read_text(),str(Path(__file__).with_name('export_backlund.py')),'exec'))
