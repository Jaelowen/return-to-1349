"""Validate actual exported GLB after fresh Blender import, not just the work scene."""
import bpy,sys,json,math,hashlib
import numpy as np
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
file,out=map(Path,sys.argv[sys.argv.index('--')+1:]);out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
for a in list(bpy.data.actions):bpy.data.actions.remove(a)
bpy.ops.import_scene.gltf(filepath=str(file))
scene=bpy.context.scene;scene.render.fps=24
rig=next(o for o in scene.objects if o.type=='ARMATURE');prop=bpy.data.objects.get('Umbrella_Open')
assert prop and prop.parent_type=='BONE' and prop.parent_bone=='UmbrellaSocket_R'
meshes=[o for o in scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' for m in o.modifiers)]
print('IMPORTED_ACTIONS',[(a.name,len(a.slots)) for a in bpy.data.actions],flush=True)
# Importer puts animation references in NLA tracks; evaluate each action on the rig.
for t in rig.animation_data.nla_tracks:t.mute=True
acts={}
for a in bpy.data.actions:
 for label in ('Idle','Walk'):
  if a.name==label or a.name.startswith(label+'_') or a.name.startswith(label+'.'):acts[label]=a
assert set(acts)=={'Idle','Walk'}
def coords(o):
 e=o.evaluated_get(bpy.context.evaluated_depsgraph_get());m=e.to_mesh();raw=np.empty(len(m.vertices)*3);m.vertices.foreach_get('co',raw);mat=np.array(e.matrix_world);x=raw.reshape(-1,3)@mat[:3,:3].T+mat[:3,3];e.to_mesh_clear();return x
# Indexes of head/hair + shoulder vertices from the unchanged original skin groups.
regions={}
for o in meshes:
 groups={g.index:g.name for g in o.vertex_groups}
 ids=[v.index for v in o.data.vertices if any((groups.get(g.group,'').startswith(('head','neck','shoulder','upperarm01')) and g.weight>.25) for g in v.groups)]
 regions[o.name]=ids
report={'file_sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'blender':bpy.app.version_string,'bones':len(rig.data.bones),'parent':prop.parent_bone,'actions':{},'samples_per_clip':49}
hand_local=[];pole_local=[]
for name,action in acts.items():
 rig.animation_data.action=action
 if action.slots:rig.animation_data.action_slot=next((s for s in action.slots if s.target_id_type=='OBJECT'),action.slots[0])
 samples=[];start=None;startprop=None;minclear=10;minhandle=10;maxroot=0
 for f in range(49):
  scene.frame_set(f);bpy.context.view_layer.update()
  arrays=[coords(o) for o in meshes];points=np.concatenate(arrays)
  if start is None:start=points.copy();startprop=prop.matrix_world.copy()
  pm=prop.matrix_world;hand=rig.matrix_world@rig.pose.bones['wrist.R'].matrix
  local=hand.inverted()@pm;hand_local.append(local)
  # Local GLB/Blender reimport object shaft +Z; measure from canopy centroid versus grip.
  canopyids={i for p in prop.data.polygons if 'forest' in prop.data.materials[p.material_index].name.lower() for i in p.vertices}
  canopy=[pm@prop.data.vertices[i].co for i in canopyids]
  canopymin=min(v.z for v in canopy)
  # BVH distance from hair/shoulder skin vertices to the actual transformed canopy.
  polygons=[list(p.vertices) for p in prop.data.polygons if 'forest' in prop.data.materials[p.material_index].name.lower()]
  bvh=BVHTree.FromPolygons([pm@v.co for v in prop.data.vertices],polygons)
  distances=[]
  for o,arr in zip(meshes,arrays):
   for i in regions[o.name][::5]:
    hit=bvh.find_nearest(Vector(arr[i]));distances.append(hit[3])
  clearance=min(distances);minclear=min(minclear,clearance)
  tip=np.mean(np.array([v for v in canopy]),axis=0)-np.array(pm.translation);axis=tip/np.linalg.norm(tip);tilt=math.degrees(math.acos(np.clip(axis[2],-1,1)))
  root=rig.pose.bones['root'].head-rig.data.bones['root'].head_local;maxroot=max(maxroot,math.hypot(root.x,root.y))
  samples.append({'frame':f,'canopy_clearance_m':clearance,'tilt_degrees':tilt,'grip_world':list(pm.translation),'finite':bool(np.isfinite(points).all())})
 seam=float(np.linalg.norm(points-start,axis=1).max());propseam=max(abs(prop.matrix_world[i][j]-startprop[i][j]) for i in range(4) for j in range(4))
 report['actions'][name]={'frames':list(action.frame_range),'duration_seconds':2,'vertex_seam_error_m':seam,'prop_matrix_seam_error':propseam,'canopy_head_shoulders_min_clearance_m':minclear,'root_horizontal_local_max_m':maxroot,'samples':samples}
 assert seam<2e-5 and propseam<2e-5 and minclear>.02 and all(s['finite'] for s in samples)
# A single fixed palm-relative matrix must hold across ALL samples and BOTH clips.
ref=hand_local[0];drift=max(max(abs(m[i][j]-ref[i][j]) for i in range(4) for j in range(4)) for m in hand_local)
report['max_palm_relative_matrix_drift']=drift
assert drift<2e-5 and len(rig.data.bones)==200
(out/'blender-validation.json').write_text(json.dumps(report,indent=2));print('VALIDATED',json.dumps({k:v for k,v in report.items() if k!='actions'}),flush=True)
for name,a in report['actions'].items():print(name,{k:v for k,v in a.items() if k!='samples'},flush=True)
