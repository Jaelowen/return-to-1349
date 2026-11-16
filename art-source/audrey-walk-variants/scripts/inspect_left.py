import bpy,json
from mathutils import Vector
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
for t in rig.animation_data.nla_tracks:t.mute=True
rig.animation_data.action=bpy.data.actions['Walk']
for f in [0,12,24,36,48]:
 bpy.context.scene.frame_set(f);bpy.context.view_layer.update();print('FRAME',f,[(n,list(rig.pose.bones[n].head)) for n in ['upperarm01.L','lowerarm01.L','wrist.L','finger3-1.L','finger3-3.L']])
for i in range(1,6):
 for j in range(1,4):
  b=rig.data.bones[f'finger{i}-{j}.L'];print('FINGER',b.name,'head',list(b.head_local),'tail',list(b.tail_local),'axes',list(map(list,b.matrix_local.to_3x3())))
