"""Blender 4.5: edit a COPY of accepted Walk; rigid bone-parented CC0 umbrella.
blender -b --python-exit-code 1 --python build_umbrella.py -- SOURCE.blend UMBRELLA.glb OUT
"""
import bpy, math, sys, json, hashlib
import numpy as np
from pathlib import Path
from mathutils import Vector,Matrix,Quaternion
source,asset,out=map(Path,sys.argv[sys.argv.index('--')+1:]);out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(source))
scene=bpy.context.scene;scene.render.fps=24;scene.frame_start=0;scene.frame_end=48
rig=next(o for o in scene.objects if o.type=='ARMATURE')
character=[o for o in scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' for m in o.modifiers)]
original=rig.animation_data.action
assert original.name=='Walk' and len(rig.data.bones)==200
walk=original.copy();walk.name='Walk_Umbrella_Work';walk.use_fake_user=True
idle=bpy.data.actions.new('Idle_Umbrella_Work');idle.use_fake_user=True
existing=set(scene.objects);bpy.ops.import_scene.gltf(filepath=str(asset))
parts=[o for o in scene.objects if o not in existing and o.type=='MESH']
# Original asset leans backwards 24 degrees. Undo this before fitting.
upright=Matrix.Rotation(math.radians(24),4,'X')
for o in parts:
 w=o.matrix_world.copy();o.parent=None;o.matrix_world=Matrix.Identity(4)
 for v in o.data.vertices:v.co=upright@w@v.co
# The steel ferrule identifies the shaft centre in the now vertical asset.
frame=next(o for o in parts if 'Frame' in o.name)
steel=[v.co for p in frame.data.polygons if p.material_index==1 for i in p.vertices for v in [frame.data.vertices[i]]]
shaft_y=sum(v.y for v in sorted(steel,key=lambda v:v.z)[-16:])/16
wood=[frame.data.vertices[i].co for p in frame.data.polygons if p.material_index==2 for i in p.vertices]
grip=Vector((0,shaft_y,max(v.z for v in wood)-.035))
print('CANONICAL_GRIP',list(grip),flush=True)
def mat(name,color,metal=0,rough=.5):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 return m
fabric=mat('Umbrella | Bechland forest silk',(.012,.048,.033),0,.42)
black=mat('Umbrella | Ebony fittings',(.009,.012,.01),.15,.36)
brass=mat('Umbrella | Aged brass',(.28,.18,.065),.75,.3)
woodmat=mat('Umbrella | Polished walnut',(.043,.018,.009),0,.27)
for o in parts:
 for i,m in enumerate(o.data.materials):o.data.materials[i]=fabric if 'canopy' in m.name.lower() else brass if 'steel' in m.name.lower() else woodmat if 'wood' in m.name.lower() else black
 for v in o.data.vertices:v.co=(v.co-grip)*1.08
 # Slim only the straight wooden grip to suit Audrey's gloved hand; keep the crook silhouette.
 if o==frame:
  ids={i for p in o.data.polygons if 'walnut' in o.data.materials[p.material_index].name.lower() for i in p.vertices}
  for i in ids:
   v=o.data.vertices[i];t=max(0,min(1,(v.co.z+.115)/.035)) if abs(v.co.x)<.025 else 0;v.co.x*=1-.5*t;v.co.y*=1-.5*t
  # Scale the small brass collar with the new grip while retaining the fine shaft.
  for v in o.data.vertices:
   radius=math.hypot(v.co.x,v.co.y)
   if .02<v.co.z<.065 and .011<radius<.025:v.co.x*=.65;v.co.y*=.65
 for p in o.data.polygons:p.use_smooth=True
# One independent rigid object, with origin exactly on the shaft's palm grip.
bpy.ops.object.select_all(action='DESELECT')
for o in parts:o.select_set(True)
bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();umbrella=bpy.context.object;umbrella.name='Umbrella_Open';umbrella.data.name='Umbrella_Open_9608tris'
for o in list(scene.objects):
 if o not in existing and o!=umbrella:bpy.data.objects.remove(o,do_unlink=True)
umbrella['source']='Innerscene open-umbrella-d212b822, CC0';umbrella['origin']='Palm grip on straight upper portion of J handle';umbrella['forward_axis']='-Y (Blender), +Z (glTF)'
# Place object on bone with an explicit inverse tail offset: object origin follows bone head.
socket=rig.pose.bones['UmbrellaSocket_R'];socket.rotation_mode='QUATERNION'
umbrella.parent=rig;umbrella.parent_type='BONE';umbrella.parent_bone=socket.name
umbrella.matrix_parent_inverse=Matrix.Translation((0,-socket.length,0));umbrella.matrix_basis=Matrix.Rotation(math.pi/2,4,'X')
# Bone local Y is its axis; object local Z is umbrella shaft.

def update():bpy.context.view_layer.update()
def aim(name,point,endname=None):
 b=rig.pose.bones[name];update();start=b.head.copy();end=rig.pose.bones[endname].head.copy() if endname else b.tail.copy()
 q=(end-start).rotation_difference(Vector(point)-start)
 b.matrix=Matrix.Translation(start)@q.to_matrix().to_4x4()@Matrix.Translation(-start)@b.matrix;update()
def set_world_q(b,q):
 update();b.matrix=Matrix.Translation(b.head)@q.to_matrix().to_4x4();update()
# Hand basis from the accepted skeleton. Fingers point forwards, index above pinky.
rest_long=(rig.data.bones['finger3-1.R'].head_local-rig.data.bones['wrist.R'].head_local).normalized()
rest_width=rig.data.bones['finger5-1.R'].head_local-rig.data.bones['finger2-1.R'].head_local
rest_width=(rest_width-rest_long*rest_width.dot(rest_long)).normalized();rest_normal=rest_long.cross(rest_width).normalized()
rest_basis=Matrix((rest_long,rest_width,rest_normal)).transposed()
long=Vector((0,-1,0));width=Vector((0,0,-1));normal=long.cross(width)
base_hand=Matrix((long,width,normal)).transposed()@rest_basis.inverted()@rig.data.bones['wrist.R'].matrix_local.to_3x3()
allnames=[b.name for b in rig.pose.bones]
held=[n for n in allnames if n.endswith('.R') and (n.startswith(('upperarm','lowerarm','wrist','finger','metacarpal')))] + ['UmbrellaSocket_R']
idle_slot=None
for label,action in [('Walk',walk),('Idle',idle)]:
 rig.animation_data.action=action
 for f in range(49):
  scene.frame_set(f)
  if label=='Idle':
   for b in rig.pose.bones:b.matrix_basis=Matrix.Identity(4)
   # relaxed free arm; keep existing skeleton and skin weights
   for n in ('upperarm01.L',):
    b=rig.pose.bones[n];r=b.bone.matrix_local.to_quaternion();b.rotation_quaternion=r.inverted()@Quaternion((0,1,0),math.radians(31))@r
  # Reset held chain before solving: copied curves must not compound.
  for n in held:rig.pose.bones[n].matrix_basis=Matrix.Identity(4)
  update();phase=2*math.pi*(f%48)/48
  bob=.003*math.sin(phase) if label=='Walk' else .0015*(1-math.cos(phase))
  target=Vector((-.255,-.175,1.225+bob))
  # Analytic two-link elbow, choosing an outward/downward bend plane.
  sh=rig.pose.bones['upperarm01.R'].head.copy()
  l1=(rig.data.bones['lowerarm01.R'].head_local-rig.data.bones['upperarm01.R'].head_local).length
  l2=(rig.data.bones['wrist.R'].head_local-rig.data.bones['lowerarm01.R'].head_local).length
  d=(target-sh).length;u=(target-sh).normalized();pole=Vector((-.7,.1,-1));v=(pole-u*pole.dot(u)).normalized();a=(l1*l1-l2*l2+d*d)/(2*d);h=math.sqrt(max(0,l1*l1-a*a));elbow=sh+u*a+v*h
  aim('upperarm01.R',elbow,'lowerarm01.R');aim('lowerarm01.R',target,'wrist.R')
  tilt=math.radians((10+.8*math.sin(phase)) if label=='Walk' else .3*math.sin(phase))
  tiltq=Quaternion((1,0,0),tilt)
  set_world_q(rig.pose.bones['wrist.R'],(tiltq.to_matrix()@base_hand).to_quaternion())
  wrist=rig.pose.bones['wrist.R'];palm=wrist.head+tiltq@(long*.073+normal*.037)
  # Socket is a fixed local grip relative to wrist; rotating wrist tilts both hand and prop.
  socket.matrix=Matrix.Translation(palm)@tiltq.to_matrix().to_4x4()@Matrix.Rotation(math.pi/2,4,'X').inverted()
  update()
  # Four curled fingers follow a small cylindrical arc around the wood handle.
  inv=tiltq.inverted()
  for finger in range(2,6):
   first=rig.pose.bones[f'finger{finger}-1.R'];local=inv@(first.head-palm);angle=math.atan2(local.y,local.x)
   for j in range(1,4):
    b=rig.pose.bones[f'finger{finger}-{j}.R'];current=inv@(b.head-palm)
    # Increasing angle curls the fingertips towards the palm normal around the shaft.
    ang=angle+math.radians([40,88,132][j-1]);r=.026
    point=palm+tiltq@Vector((r*math.cos(ang),r*math.sin(ang),local.z))
    aim(b.name,point)
  # Opposed thumb rests above the index finger on the handle.
  for j in range(1,4):
   point=palm+tiltq@Vector((.023,.009,.037-.009*j));aim(f'finger1-{j}.R',point)
  for n in (allnames if label=='Idle' else held):
   b=rig.pose.bones[n];b.keyframe_insert('rotation_quaternion',frame=f,group=n);b.keyframe_insert('location',frame=f,group=n)
  if f==0:print('POSE',label,'wrist',list(wrist.head),'grip',list(palm),'prop',list(umbrella.matrix_world.translation),flush=True)
 action.name=label;action.use_fake_user=True
 for layer in action.layers:
  for strip in layer.strips:
   for slot in action.slots:
    bag=strip.channelbag(slot)
    if bag:
     for curve in bag.fcurves:
      for key in curve.keyframe_points:key.interpolation='LINEAR'
# Keep exactly two export actions; original Walk is retained in the untouched source file.
rig.animation_data.action=idle
for a in list(bpy.data.actions):
 if a not in (walk,idle):bpy.data.actions.remove(a)
walk.name='Walk';idle.name='Idle'
scene.frame_set(0);update()
rig['umbrella_actions']='Idle and Walk, 24fps 0..48; -Y forward; fixed local grip; no horizontal root motion'
# NLA strips share clip names with export and make both clips discoverable in Blender.
rig.animation_data.action=None
for a in (idle,walk):
 t=rig.animation_data.nla_tracks.new();t.name=a.name;s=t.strips.new(a.name,0,a);s.action_slot=a.slots[0];t.mute=True
rig.animation_data.action=idle
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);umbrella.select_set(True)
for o in character:o.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.wm.save_as_mainfile(filepath=str(out/'audrey-umbrella.blend'))
bpy.ops.export_scene.gltf(filepath=str(out/'audrey-umbrella.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_range=True,export_skins=True,export_tangents=True,export_yup=True,export_extra_animations=False)
report={'blender':bpy.app.version_string,'source_blend_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'umbrella_source_sha256':hashlib.sha256(asset.read_bytes()).hexdigest(),'output_sha256':hashlib.sha256((out/'audrey-umbrella.glb').read_bytes()).hexdigest(),'umbrella_triangles':sum(len(p.vertices)-2 for p in umbrella.data.polygons),'umbrella_added_images':0,'bone_parent':umbrella.parent_bone,'bone_count':len(rig.data.bones),'actions':[a.name for a in bpy.data.actions],'forward':'Blender -Y; glTF +Z'}
(out/'build-report.json').write_text(json.dumps(report,indent=2));print('BUILD_REPORT',json.dumps(report),flush=True)
