import bpy, json, sys
from pathlib import Path
from mathutils import Vector
root=Path(sys.argv[sys.argv.index('--')+1])
report={}
for name in ['terrace','cathedral','street-lamp']:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(root/'sources'/f'{name}.glb'))
    meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
    allpoints=[o.matrix_world@Vector(v) for o in meshes for v in o.bound_box]
    report[name]={'min':[min(v[k] for v in allpoints) for k in range(3)],'max':[max(v[k] for v in allpoints) for k in range(3)],'objects':[]}
    for o in meshes:
        p=[o.matrix_world@Vector(v) for v in o.bound_box]
        report[name]['objects'].append({'name':o.name,'min':[min(v[k] for v in p) for k in range(3)],'max':[max(v[k] for v in p) for k in range(3)],'materials':[m.name for m in o.data.materials]})
    print(name,report[name]['min'],report[name]['max'])
(root/'validation'/'source-assets.json').write_text(json.dumps(report,indent=2))
