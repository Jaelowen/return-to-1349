"""Independently reimport the final GLB and measure the actual resulting surfaces."""
import bpy,sys,json,hashlib,math
from pathlib import Path
from mathutils import Vector
R=Path(sys.argv[sys.argv.index('--')+1]);bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(R/'backlund-street.glb'))
S=bpy.context.scene;deps=bpy.context.evaluated_depsgraph_get()
def cast(x,y):
    ok,p,n,i,o,m=S.ray_cast(deps,Vector((x,y,1)),Vector((0,0,-1)),distance=2)
    return {'hit':ok,'z':round(p.z,5)if ok else None,'group':o.name if ok else None}
checks={}
for label,x,y,z in [('main_road_south',-16,-3.10,0),('main_road_north',-16,3.10,0),('main_sidewalk_south',-16,-4.75,.16),('main_sidewalk_north',-16,4.75,.16),('lane_road_west',-2.1,-23,0),('lane_road_east',2.1,-23,0),('lane_walk_west',-3.32,-23,.16),('lane_walk_east',3.32,-23,.16)]:
    c=cast(x,y);c['expected_z']=z;c['passed']=c['hit']and abs(c['z']-z)<.015;checks[label]=c
# Locate actual road-pavement transitions, excluding the raised rounded curb stones.
def transition(axis,fixed,start,end):
    lo,hi=start,end
    for i in range(22):
        mid=(lo+hi)/2;c=cast(fixed,mid)if axis=='y'else cast(mid,fixed)
        if c['hit'] and c['z']<.05:lo=mid
        else:hi=mid
    return (lo+hi)/2
main_edge=transition('y',-16,2.8,3.6);lane_edge=transition('x',-23,1.8,2.7)
# Kerbs sit fully on the pavement side; their inner faces bound the clear carriageway.
measurements={'main_clear_carriageway_m':2*main_edge,'lane_clear_carriageway_m':2*lane_edge,'specified_main_m':6.5,'specified_lane_m':4.5,'main_kerb_thickness_m':.19,'lane_kerb_thickness_m':.19}
route=json.loads((R/'validation'/'camera-route.json').read_text())
targets={'number_22':[-10.52,5.49,2.44],'left_tower':[-37.2,21.0,25.5],'right_tower':[-26.8,21.0,25.5]}
visibility={}
for name in ['03-shop-turn','04-foundation-towers']:
    origin=Vector(route[name]['position']);visibility[name]={}
    for key,point in targets.items():
        v=Vector(point)-origin;ok,p,n,i,obj,m=S.ray_cast(deps,origin,v.normalized(),distance=v.length)
        # A church hit is expected when aiming a few centimetres inside the tower wall.
        visible=(not ok)or(p-origin).length>=v.length-.45 or (key.endswith('tower') and obj.name.startswith('05_'))
        visibility[name][key]={'unoccluded':visible,'first_group':obj.name if ok else None,'hit_distance_m':(p-origin).length if ok else None,'target_distance_m':v.length}
triangles=0;vertices=0;finite=True
for o in S.objects:
    if o.type!='MESH':continue
    o.data.calc_loop_triangles();triangles+=len(o.data.loop_triangles);vertices+=len(o.data.vertices)
    finite=finite and all(all(math.isfinite(x)for x in v.co)for v in o.data.vertices)
report={'blender':bpy.app.version_string,'sha256':hashlib.sha256((R/'backlund-street.glb').read_bytes()).hexdigest(),'triangles':triangles,'vertices':vertices,'all_vertices_finite':finite,'objects':len(S.objects),'surface_probes':checks,'measurements':measurements,'sightlines':visibility,'reimport_success':True}
(R/'validation'/'blender-reimport.json').write_text(json.dumps(report,indent=2));print(json.dumps(report),flush=True)
assert finite and all(c['passed']for c in checks.values()),'Reimport surface or geometry check failed'
assert abs(2*main_edge-6.5)<.035 and abs(2*lane_edge-4.5)<.035,'Carriageway dimension mismatch'
assert all(c['unoccluded']for c in visibility['04-foundation-towers'].values()),'No.22 or twin tower sightline blocked'
