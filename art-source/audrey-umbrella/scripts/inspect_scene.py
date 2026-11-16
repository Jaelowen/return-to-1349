import bpy,json
from pathlib import Path
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
print('RIG',rig.name,'MATRIX',list(map(list,rig.matrix_world)),'ACTIONS',[(a.name,list(a.frame_range)) for a in bpy.data.actions])
print('MESHES',[(o.name,len(o.data.vertices)) for o in bpy.context.scene.objects if o.type=='MESH'])
for b in rig.data.bones:
    if any(s in b.name.lower() for s in ('arm','wrist','finger','thumb','hand','socket','head','root')):
        print('BONE',b.name,'PARENT',b.parent.name if b.parent else None,'HEAD',list(b.head_local),'TAIL',list(b.tail_local))
for o in bpy.context.scene.objects:
    if o.type=='MESH' and o.name!='Icosphere':print('BBOX',o.name,[list(o.matrix_world@__import__('mathutils').Vector(v)) for v in o.bound_box])
print('BLENDER',bpy.app.version_string)
