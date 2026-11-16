import bpy,json,sys
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');prop=bpy.data.objects['Umbrella_Open'];char=next(o for o in bpy.context.scene.objects if o.type=='MESH' and o!=prop)
report={}
for label,f in [('Idle',0),('Walk',12)]:
 rig.animation_data.action=bpy.data.actions[label];bpy.context.scene.frame_set(f);bpy.context.view_layer.update();e=char.evaluated_get(bpy.context.evaluated_depsgraph_get());m=e.to_mesh()
 vertices=[e.matrix_world@v.co for v in m.vertices];polys=[tuple(p.vertices) for p in m.polygons];bvh=BVHTree.FromPolygons(vertices,polys)
 samples=[]
 for dz in [-.04,-.03,-.02,-.01,0,.01,.02,.03]:
  p=prop.matrix_world@Vector((0,0,dz));nearest,normal,index,distance=bvh.find_nearest(p);samples.append({'offset_m':dz,'distance_to_glove_m':distance,'signed_outside_m':(p-nearest).dot(normal), 'nearest_world':list(nearest), 'nearest_groups':[[char.vertex_groups[g.group].name for g in char.data.vertices[i].groups if g.weight>.3] for i in polys[index]], 'grip':list(p)})
 # Check actual wood surface vertices in the gripped straight section.
 woodids={i for p in prop.data.polygons if 'walnut' in prop.data.materials[p.material_index].name.lower() for i in p.vertices}
 surface=[]
 for i in woodids:
  local=prop.data.vertices[i].co
  if -.055<local.z<.03:
   p=prop.matrix_world@local;near,n,idx,d=bvh.find_nearest(p);surface.append((p-near).dot(n))
 print('WOOD_SURFACE',label,'min_signed_distance_m',min(surface),'samples',len(surface),flush=True)
 assert min(surface)>-.0001, 'Wood intersects glove beyond 0.1mm tolerance'
 e.to_mesh_clear();report[label]={'shaft_center_samples':samples,'wood_surface_min_signed_m':min(surface),'wood_surface_samples':len(surface)}
print('GRIP_REPORT',json.dumps(report),flush=True)
Path(sys.argv[sys.argv.index('--')+1]).write_text(json.dumps(report,indent=2))
