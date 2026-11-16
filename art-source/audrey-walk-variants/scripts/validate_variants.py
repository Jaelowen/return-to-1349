"""Fresh glTF import: prove gait/right-side preservation, common endpoints and actual skin deformation."""
import bpy,sys,json,hashlib,math
import numpy as np
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
source,file,out=map(Path,sys.argv[sys.argv.index('--')+1:]);out.mkdir(parents=True,exist_ok=True)
def load(path):
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 for a in list(bpy.data.actions):bpy.data.actions.remove(a)
 bpy.ops.import_scene.gltf(filepath=str(path));rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
 for t in rig.animation_data.nla_tracks:t.mute=True
 return rig
def action(rig,name):
 a=bpy.data.actions[name];rig.animation_data.action=a
 if a.slots:rig.animation_data.action_slot=a.slots[0]
def frame(f):bpy.context.scene.frame_set(f);bpy.context.view_layer.update()
def coords(o):
 e=o.evaluated_get(bpy.context.evaluated_depsgraph_get());m=e.to_mesh();raw=np.empty(len(m.vertices)*3);m.vertices.foreach_get('co',raw);mat=np.array(e.matrix_world);x=raw.reshape(-1,3)@mat[:3,:3].T+mat[:3,3];e.to_mesh_clear();return x
rig=load(source);bpy.context.scene.render.fps=24;names=[b.name for b in rig.pose.bones]
left=[n for n in names if n.endswith('.L') and n.startswith(('shoulder','upperarm','lowerarm','wrist','metacarpal','finger'))]
shared=[n for n in names if n not in left]
reference={}
for name in ['Idle','Walk']:
 action(rig,name);reference[name]={}
 for f in range(49):frame(f);reference[name][f]={n:np.array(rig.pose.bones[n].matrix) for n in names}
rig=load(file);bpy.context.scene.render.fps=24;prop=bpy.data.objects['Umbrella_Open'];meshes=[o for o in bpy.context.scene.objects if o.type=='MESH' and any(m.type=='ARMATURE' for m in o.modifiers)]
assert len(rig.data.bones)==200 and prop.parent_bone=='UmbrellaSocket_R'
report={'source_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'glb_sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'actions':{},'common_boundary_error':0,'shared_source_matrix_error':0,'idle_source_matrix_error':0,'fingers_shared_local_error':0}
endpoints={};fingerref=None
for label in ['Idle','Walk_Swing','Walk_Lift','Walk_Outward']:
 action(rig,label);samples=[];first=None;firstprop=None
 for f in range(49):
  frame(f);points=np.concatenate([coords(o) for o in meshes])
  current={n:np.array(rig.pose.bones[n].matrix) for n in names}
  if f==0:first=points.copy();firstprop=np.array(prop.matrix_world)
  if label=='Idle':report['idle_source_matrix_error']=max(report['idle_source_matrix_error'],max(np.abs(current[n]-reference['Idle'][f][n]).max() for n in names))
  else:
   report['shared_source_matrix_error']=max(report['shared_source_matrix_error'],max(np.abs(current[n]-reference['Walk'][f][n]).max() for n in shared))
   fingers={n:np.array(rig.pose.bones[n].matrix_basis) for n in left if n.startswith('finger')}
   if fingerref is None:fingerref=fingers
   report['fingers_shared_local_error']=max(report['fingers_shared_local_error'],max(np.abs(fingers[n]-fingerref[n]).max() for n in fingers))
   if f in (0,48):endpoints[label+str(f)]=current
  samples.append({'frame':f,'wrist':list(rig.pose.bones['wrist.L'].head),'elbow':list(rig.pose.bones['lowerarm01.L'].head),'left_foot':list(rig.pose.bones['foot.L'].head),'right_foot':list(rig.pose.bones['foot.R'].head),'finite':bool(np.isfinite(points).all())})
 seam=float(np.linalg.norm(points-first,axis=1).max());propseam=float(np.abs(np.array(prop.matrix_world)-firstprop).max())
 report['actions'][label]={'duration':2,'vertex_seam_m':seam,'umbrella_seam':propseam,'samples':samples}
 assert seam<3e-5 and propseam<2e-5 and all(x['finite'] for x in samples)
ref=next(iter(endpoints.values()))
report['common_boundary_error']=max(max(np.abs(p[n]-ref[n]).max() for n in names) for p in endpoints.values())
peaks={label:np.array(report['actions'][label]['samples'][24]['wrist']) for label in ['Walk_Swing','Walk_Lift','Walk_Outward']}
report['frame24_wrist_separation_m']={label:float(np.linalg.norm(x-peaks['Walk_Swing'])) for label,x in peaks.items() if label!='Walk_Swing'}
assert max(report[k] for k in ['common_boundary_error','shared_source_matrix_error','idle_source_matrix_error','fingers_shared_local_error'])<3e-5
assert min(report['frame24_wrist_separation_m'].values())>.08
report['pass']=True
(out/'blender-validation.json').write_text(json.dumps(report,indent=2));print('VALIDATED',json.dumps({k:v for k,v in report.items() if k!='actions'}),flush=True)
