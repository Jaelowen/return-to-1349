"""Blender 4.5: copy existing umbrella Walk, edit left arm/fingers only."""
import bpy,sys,math,json,hashlib
from pathlib import Path
from mathutils import Vector,Matrix,Quaternion
source,out=map(Path,sys.argv[sys.argv.index('--')+1:]);out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(source));scene=bpy.context.scene;scene.render.fps=24;scene.frame_start=0;scene.frame_end=48
rig=next(o for o in scene.objects if o.type=='ARMATURE');prop=bpy.data.objects['Umbrella_Open']
original=bpy.data.actions['Walk'];idle=bpy.data.actions['Idle'];assert len(rig.data.bones)==200
for t in list(rig.animation_data.nla_tracks):rig.animation_data.nla_tracks.remove(t)
# Sample source once; resetting the complete pose avoids unkeyed data leaking between actions.
names=[b.name for b in rig.pose.bones];baseline={};untouched={}
rig.animation_data.action=original
for f in range(49):
 scene.frame_set(f);bpy.context.view_layer.update();baseline[f]={b.name:b.matrix_basis.copy() for b in rig.pose.bones};untouched[f]={b.name:b.matrix.copy() for b in rig.pose.bones}
left=[n for n in names if n.endswith('.L') and n.startswith(('shoulder','upperarm','lowerarm','wrist','metacarpal','finger'))]
finger_names=[n for n in left if n.startswith('finger')]
def update():bpy.context.view_layer.update()
def aim(name,target,endname=None,max_angle=None):
 b=rig.pose.bones[name];update();start=b.head.copy();end=rig.pose.bones[endname].head.copy() if endname else b.tail.copy();q=(end-start).rotation_difference(Vector(target)-start)
 if max_angle and q.angle>max_angle:q=Quaternion(q.axis,max_angle)
 b.matrix=Matrix.Translation(start)@q.to_matrix().to_4x4()@Matrix.Translation(-start)@b.matrix;update()
# Closed but relaxed fingers, in a wrist-local pose shared by all variants.
rig.animation_data.action=None
for b in rig.pose.bones:b.matrix_basis=Matrix.Identity(4)
long=(rig.data.bones['finger3-1.L'].head_local-rig.data.bones['wrist.L'].head_local).normalized()
width=rig.data.bones['finger5-1.L'].head_local-rig.data.bones['finger2-1.L'].head_local;width=(width-long*width.dot(long)).normalized();palm=-long.cross(width).normalized()
angles={2:(24,34,18),3:(28,38,21),4:(31,41,24),5:(34,43,26)}
for i in range(2,6):
 for j,deg in enumerate(angles[i],1):
  b=rig.pose.bones[f'finger{i}-{j}.L'];axis=(b.bone.tail_local-b.bone.head_local).normalized().cross(palm).normalized();q=b.bone.matrix_local.to_quaternion();b.rotation_quaternion=q.inverted()@Quaternion(axis,math.radians(deg))@q
update()
# Bring thumb alongside the index proximal phalanx; limit joint deflection to avoid a clenched fist.
target=rig.pose.bones['finger2-1.L'].head.lerp(rig.pose.bones['finger2-1.L'].tail,.55)+palm*.006
for iteration in range(15):
 for j in (3,2,1):
  b=rig.pose.bones[f'finger1-{j}.L'];tip=rig.pose.bones['finger1-3.L'].tail.copy();q=(tip-b.head).rotation_difference(target-b.head)
  if q.angle>.07:q=Quaternion(q.axis,.07)
  b.matrix=Matrix.Translation(b.head)@q.to_matrix().to_4x4()@Matrix.Translation(-b.head)@b.matrix;update()
  q=b.rotation_quaternion.copy();cap=math.radians({1:48,2:36,3:25}[j])
  if q.angle>cap:b.rotation_quaternion=Quaternion(q.axis,cap);update()
grip={n:rig.pose.bones[n].rotation_quaternion.copy() for n in finger_names}
# Source wrist neutral basis; small follow-through is shared between three actions.
wrist_rest=rig.data.bones['wrist.L'].matrix_local.to_quaternion()
def smooth(x):x=max(0,min(1,x));return x*x*x*(x*(x*6-15)+10)
def lift_envelope(f):
 # Each one-second half uses 0.2s ease-in, 0.6s steady travel, 0.2s ease-out.
 # Integrating a smooth velocity ramp keeps wrist AND elbow quiet at the turn.
 t=(f%48)/24;u=t if t<=1 else 2-t;e=.2;speed=1/(1-e)
 def integrated(v):return 2.5*v**4-3*v**5+v**6
 if u<e:return speed*e*integrated(u/e)
 if u>1-e:return 1-speed*e*integrated((1-u)/e)
 return speed*(u-e/2)
def outward_envelope(f):return math.sin(math.pi*max(0,min(1,(f-6)/36)))**2 if 6<f<42 else 0
reports={};max_shared=0
for name in ['Walk_Swing','Walk_Lift','Walk_Outward']:
 action=original.copy();action.name=name;action.use_fake_user=True;rig.animation_data.action=action
 samples=[]
 for f in range(49):
  scene.frame_set(f)
  for n in names:rig.pose.bones[n].matrix_basis=baseline[f][n]
  update();phase=2*math.pi*(f%48)/48
  sh=rig.pose.bones['upperarm01.L'].head.copy()
  # Bend forward, extend on the return. Rear endpoint is only slightly behind the torso.
  l1=(rig.data.bones['lowerarm01.L'].head_local-rig.data.bones['upperarm01.L'].head_local).length
  l2=(rig.data.bones['wrist.L'].head_local-rig.data.bones['lowerarm01.L'].head_local).length
  forward=(1-math.cos(phase))/2
  flexion=math.radians(58*forward)
  reach=min(l1+l2-1e-6,math.sqrt(l1*l1+l2*l2+2*l1*l2*math.cos(flexion)))
  lateral=.18-.04*forward;radius=math.sqrt(reach*reach-lateral*lateral)
  theta=math.radians(22*math.cos(phase)-12)
  target=sh+Vector((lateral,radius*math.sin(theta),-radius*math.cos(theta)))
  envelope=0;pole=Vector((.20,.20,-1))
  if name=='Walk_Lift':
   envelope=lift_envelope(f)
   # Tucked upper arm; forearm folds along the torso towards the front waist.
   waist=Vector((.085,-.265,-.155))
   rear_radius=math.sqrt((l1+l2-1e-6)**2-.18**2)
   rear=Vector((.18,rear_radius*math.sin(math.radians(10)),-rear_radius*math.cos(math.radians(10))))
   target=sh+rear.lerp(waist,envelope)
   pole=pole.lerp(Vector((.02,.10,-1)),envelope)
  elif name=='Walk_Outward':
   envelope=outward_envelope(f);u=max(0,min(1,(f-6)/36));target+=Vector((.085*envelope,-.045*math.sin(2*math.pi*u)*envelope,.08*envelope))
   pole=pole.lerp(Vector((.50,.20,-1)),envelope)
  l1=(rig.data.bones['lowerarm01.L'].head_local-rig.data.bones['upperarm01.L'].head_local).length;l2=(rig.data.bones['wrist.L'].head_local-rig.data.bones['lowerarm01.L'].head_local).length
  d=(target-sh).length;assert d<=l1+l2+2e-6,(name,f,d,l1+l2)
  u=(target-sh).normalized();v=(pole-u*pole.dot(u)).normalized();a=(l1*l1-l2*l2+d*d)/(2*d);h=math.sqrt(max(0,l1*l1-a*a));elbow=sh+u*a+v*h
  aim('upperarm01.L',elbow,'lowerarm01.L');aim('lowerarm01.L',target,'wrist.L')
  # Gentle inward palm and wrist follow; forearm rotates with the outward arc.
  follow=4*(1-math.cos(phase))/2
  twist=8+(10*envelope if name=='Walk_Outward' else 0)
  rig.pose.bones['wrist.L'].rotation_quaternion=wrist_rest.inverted()@Quaternion(long,math.radians(twist))@Quaternion((1,0,0),math.radians(-follow))@wrist_rest
  for n,q in grip.items():rig.pose.bones[n].rotation_quaternion=q
  update()
  for n in names:
   if n not in left:max_shared=max(max_shared,max(abs(rig.pose.bones[n].matrix[i][j]-untouched[f][n][i][j]) for i in range(4) for j in range(4)))
  for n in left:
   b=rig.pose.bones[n];b.keyframe_insert('rotation_quaternion',frame=f,group=n);b.keyframe_insert('location',frame=f,group=n)
  u1=(rig.pose.bones['lowerarm01.L'].head-sh).normalized();u2=(rig.pose.bones['wrist.L'].head-rig.pose.bones['lowerarm01.L'].head).normalized()
  samples.append({'frame':f,'wrist':list(rig.pose.bones['wrist.L'].head),'elbow':list(rig.pose.bones['lowerarm01.L'].head),'elbow_flexion_degrees':math.degrees(math.acos(max(-1,min(1,u1.dot(u2))))),'shoulder_to_wrist_m':(rig.pose.bones['wrist.L'].head-sh).length,'upperarm_quaternion':list(rig.pose.bones['upperarm01.L'].rotation_quaternion),'envelope':envelope})
 for layer in action.layers:
  for strip in layer.strips:
   for slot in action.slots:
    bag=strip.channelbag(slot)
    if bag:
     for curve in bag.fcurves:
      for k in curve.keyframe_points:k.interpolation='LINEAR'
 reports[name]=samples
assert max_shared<1e-6,max_shared
# Ease the shoulder and elbow themselves, rather than only easing an IK end target.
# Near a straight elbow, small target travel can otherwise cause a fast shoulder tuck.
lift=bpy.data.actions['Walk_Lift'];rig.animation_data.action=lift
scene.frame_set(0);update();fk_names=['upperarm01.L','lowerarm01.L','wrist.L']
rear_pose={n:rig.pose.bones[n].rotation_quaternion.copy() for n in fk_names}
scene.frame_set(24);update();front_pose={n:rig.pose.bones[n].rotation_quaternion.copy() for n in fk_names}
old_lift=reports['Walk_Lift'];new_samples=[]
for f in range(49):
 scene.frame_set(f);w=lift_envelope(f)
 for n in fk_names:
  b=rig.pose.bones[n];b.rotation_quaternion=rear_pose[n].slerp(front_pose[n],w);b.keyframe_insert('rotation_quaternion',frame=f,group=n)
 update();sh=rig.pose.bones['upperarm01.L'].head.copy();u1=(rig.pose.bones['lowerarm01.L'].head-sh).normalized();u2=(rig.pose.bones['wrist.L'].head-rig.pose.bones['lowerarm01.L'].head).normalized()
 new_samples.append({'frame':f,'wrist':list(rig.pose.bones['wrist.L'].head),'elbow':list(rig.pose.bones['lowerarm01.L'].head),'elbow_flexion_degrees':math.degrees(math.acos(max(-1,min(1,u1.dot(u2))))),'shoulder_to_wrist_m':(rig.pose.bones['wrist.L'].head-sh).length,'upperarm_quaternion':list(rig.pose.bones['upperarm01.L'].rotation_quaternion),'envelope':w})
reports['Walk_Lift']=new_samples
def upper_speed(samples):
 return max(math.degrees(2*math.acos(max(-1,min(1,abs(Quaternion(a['upperarm_quaternion']).dot(Quaternion(b['upperarm_quaternion'])))))))*24 for a,b in zip(samples,samples[1:]))
upper_before=upper_speed(old_lift);upper_after=upper_speed(new_samples)
print('UPPER_ARM_SPEED',upper_before,upper_after,flush=True)
assert upper_after<upper_before*.8,(upper_before,upper_after)
rig.animation_data.action=idle
for a in list(bpy.data.actions):
 if a.name not in ['Idle','Walk_Swing','Walk_Lift','Walk_Outward']:bpy.data.actions.remove(a)
for a in bpy.data.actions:
 a.use_fake_user=True;t=rig.animation_data.nla_tracks.new();t.name=a.name;s=t.strips.new(a.name,0,a);s.action_slot=a.slots[0];t.mute=True
scene.frame_set(0);update()
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);prop.select_set(True)
for o in scene.objects:
 if o.type=='MESH' and any(m.type=='ARMATURE' for m in o.modifiers):o.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.wm.save_as_mainfile(filepath=str(out/'audrey-walk-variants.blend'))
bpy.ops.export_scene.gltf(filepath=str(out/'audrey-walk-variants.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_range=True,export_skins=True,export_tangents=True,export_yup=True,export_extra_animations=False)
report={'source_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'output_sha256':hashlib.sha256((out/'audrey-walk-variants.glb').read_bytes()).hexdigest(),'blender':bpy.app.version_string,'actions':[a.name for a in bpy.data.actions],'shared_bones_max_source_matrix_error':max_shared,'modified_bones':left,'fps':24,'duration_seconds':2,'grip_angles_degrees':angles,'lift_upperarm_peak_deg_s_before_joint_easing':upper_before,'lift_upperarm_peak_deg_s_after_joint_easing':upper_after,'samples':reports}
(out/'build-report.json').write_text(json.dumps(report,indent=2));print('BUILD_OK',json.dumps({k:v for k,v in report.items() if k not in ('samples','modified_bones')}),flush=True)
