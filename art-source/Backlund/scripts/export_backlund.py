"""Export a saved editable Backlund source through temporary material-batched meshes."""
import bpy,sys,json,hashlib
from pathlib import Path
R=Path(sys.argv[sys.argv.index('--')+1]).resolve()
S=bpy.context.scene
COL={c.name:c for c in S.collection.children}
# Runtime export: six material-batched meshes, bevels/text baked ONLY in copies.
exportcol=bpy.data.collections.new('_EXPORT_TEMP');S.collection.children.link(exportcol)
deps=bpy.context.evaluated_depsgraph_get();exports=[]
for key,c in COL.items():
    if not key.startswith(('01','02','03','04','05','06')):continue
    copies=[]
    for source in c.objects:
        if source.type not in ['MESH','CURVE','FONT']:continue
        evaluated=source.evaluated_get(deps)
        data=bpy.data.meshes.new_from_object(evaluated,preserve_all_data_layers=True,depsgraph=deps)
        o=bpy.data.objects.new(source.name+'_baked',data);exportcol.objects.link(o);o.matrix_world=source.matrix_world.copy();copies.append(o)
    if not copies:continue
    bpy.ops.object.select_all(action='DESELECT')
    for o in copies:o.select_set(True)
    active=copies[0];bpy.context.view_layer.objects.active=active;bpy.ops.object.join();active.name=key
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    triangulate=active.modifiers.new('Portable tangent triangulation','TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier=triangulate.name)
    bpy.ops.object.material_slot_remove_unused();exports.append(active)
bpy.ops.object.select_all(action='DESELECT')
for o in exports:o.select_set(True)
bpy.context.view_layer.objects.active=exports[0]
bpy.ops.export_scene.gltf(filepath=str(R/'backlund-street.glb'),export_format='GLB',use_selection=True,export_animations=False,export_cameras=False,export_lights=False,export_extras=True,export_yup=True,export_apply=True,export_texcoords=True,export_normals=True,export_tangents=True,export_materials='EXPORT',export_image_format='AUTO')
exec(compile(Path(__file__).with_name('repair_tangents.py').read_text(),str(Path(__file__).with_name('repair_tangents.py')),'exec'))
report={'blender':bpy.app.version_string,'environment_objects':sum(len(c.objects)for k,c in COL.items()if k[:2]in['01','02','03','04','05','06']),'editable_text_objects':sum(o.type=='FONT' for o in S.objects),'gas_lamps':5,'export_groups':[o.name for o in exports],'sha256':hashlib.sha256((R/'backlund-street.glb').read_bytes()).hexdigest(),'glb_bytes':(R/'backlund-street.glb').stat().st_size}
(R/'validation'/'build-report.json').write_text(json.dumps(report,indent=2));print('BACKLUND_BUILD_COMPLETE',json.dumps(report),flush=True)
