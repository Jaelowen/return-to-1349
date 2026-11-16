import bpy,numpy as np
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='/root/wechat-modeling/audrey-umbrella/source-umbrella.glb')
for o in bpy.context.scene.objects:
 if o.type!='MESH':continue
 print('OBJECT',o.name,'matrix',list(map(list,o.matrix_world)))
 for mi,mat in enumerate(o.data.materials):
  ids={i for p in o.data.polygons if p.material_index==mi for i in p.vertices};vs=np.array([o.matrix_world@o.data.vertices[i].co for i in ids]);print('MATERIAL',mi,mat.name,'n',len(vs),'min',vs.min(axis=0).tolist(),'max',vs.max(axis=0).tolist())
  if 'steel' in mat.name.lower():
   _,_,v=np.linalg.svd(vs-vs.mean(axis=0),full_matrices=False);print('PCA',v.tolist())
