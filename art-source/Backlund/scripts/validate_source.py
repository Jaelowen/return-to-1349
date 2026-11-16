import bpy,sys,json
from pathlib import Path
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
R=Path(sys.argv[sys.argv.index('--')+1]);S=bpy.context.scene
images=[i for i in bpy.data.images if i.source=='FILE']
fonts=[f for f in bpy.data.fonts if f.filepath and not f.filepath.startswith('<')]
texts={o.name:o.data.body for o in S.objects if o.type=='FONT'}
lamps=[o.name for o in S.objects if o.name.startswith('GasLamp_') and not o.name.endswith('_Mantle')]
camera=bpy.data.objects['04-foundation-towers']
targets={n:p for n,p in [('number_22',(-10.52,5.49,2.44)),('left_tower',(-37.2,21,25.5)),('right_tower',(-26.8,21,25.5)),('left_tower_tip',(-37.2,21,30.1)),('right_tower_tip',(-26.8,21,30.1))]}
projected={}
for name,point in targets.items():
    p=world_to_camera_view(S,camera,Vector(point));projected[name]={'ndc':list(p),'in_frame':0<p.x<1 and 0<p.y<1 and p.z>0}
o=bpy.data.objects['22 address EDITABLE'];p1=world_to_camera_view(S,camera,o.location+Vector((0,0,-.30)));p2=world_to_camera_view(S,camera,o.location+Vector((0,0,.30)))
deps=bpy.context.evaluated_depsgraph_get();body=[]
for obj in bpy.data.collections['90_Audrey_Scale_Reference'].objects:
    if obj.type=='MESH' and 'umbrella' not in obj.name.lower():
        evaluated=obj.evaluated_get(deps);m=evaluated.to_mesh();body.extend([obj.matrix_world@v.co for v in m.vertices]);evaluated.to_mesh_clear()
report={'blender':bpy.app.version_string,'images':len(images),'packed_images':sum(bool(i.packed_file)for i in images),'fonts':len(fonts),'packed_fonts':sum(bool(f.packed_file)for f in fonts),'unpacked_file_images':[i.name for i in images if not i.packed_file],'editable_texts':texts,'lamp_objects':lamps,'lamp_count':len(lamps),'main_road_object_width_m':bpy.data.objects['ROAD_MAIN_6.5m'].dimensions.y,'lane_road_object_width_m':bpy.data.objects['ROAD_SOUTH_4.5m'].dimensions.x,'projection_after_turn':projected,'number_22_approx_glyph_height_pixels_at_1440x900':abs(p2.y-p1.y)*900,'audrey_body_evaluated_height_m':max(p.z for p in body)-min(p.z for p in body),'source_collections':[c.name for c in S.collection.children]}
(R/'validation'/'blender-source.json').write_text(json.dumps(report,indent=2))
assert not report['unpacked_file_images'],'Unpacked image dependency'
assert report['packed_fonts']==len(fonts),'Unpacked font dependency'
assert len(lamps)==5 and '22'in texts.values() and 'PHELPS STREET'in texts.values() and 'LOEN CHARITY BURSARY FOUNDATION'in texts.values()
assert all(p['in_frame']for p in projected.values()),'Acceptance target is outside camera frame'
print(json.dumps(report),flush=True)
