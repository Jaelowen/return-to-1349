import bpy,sys,json
from pathlib import Path
from mathutils import Vector
R=Path(sys.argv[sys.argv.index('--')+1]);S=bpy.context.scene
specs=json.loads((R/'validation'/'camera-route.json').read_text())
chosen=sys.argv[sys.argv.index('--')+2:] or list(specs)
sky_lights={name:bpy.data.lights[name].energy for name in ['Clouded dusk key','Soft street ambient','South alley sky opening','Cathedral silhouette rim']}
for name in chosen:
    spec=specs[name];S.camera=bpy.data.objects[name]
    root=bpy.data.objects['AUDREY reference placement'];root.location=spec['audrey'];root.rotation_euler.z=spec['heading']
    S.render.resolution_x=1440;S.render.resolution_y=1000 if 'overview'in name else 900
    if 'overview'in name:
        S.world.node_tree.nodes['Background'].inputs[1].default_value=.8
    else:S.world.node_tree.nodes['Background'].inputs[1].default_value=.16 if name in ['04-foundation-towers','06-number-22']else .45
    for key,power in sky_lights.items():bpy.data.lights[key].energy=power*(.35 if name in ['04-foundation-towers','06-number-22']else 1)
    S.render.filepath=str(R/'previews'/(name+'.png'));bpy.ops.render.render(write_still=True);print('RENDERED',name,flush=True)
