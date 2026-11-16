"""Refresh saved source framing without rebuilding any authored environment geometry."""
import bpy,sys,json,math
from pathlib import Path
from mathutils import Vector
R=Path(sys.argv[sys.argv.index('--')+1]);S=bpy.context.scene
specs=json.loads((R/'validation'/'camera-route.json').read_text())
specs['01-overview'].update(position=[0,-.001,130],target=[0,0,0],ortho=220)
specs['04-foundation-towers'].update(target=[-21,10,7],lens=18)
specs['06-number-22'].update(position=[-8.3,-3.5,2.5])
# The glTF importer keeps a shapekey construction mesh in a hidden collection.
# Keep it hidden when reorganising the imported character; it is not the character.
hidden=bpy.data.collections.get('glTF_not_exported')
reference=bpy.data.collections['90_Audrey_Scale_Reference']
for obj in list(reference.objects):
    if obj.type=='MESH' and obj.name not in ['Umbrella_Open','AudreyHall_V3_SkinnedMesh']:
        print('RESTORE_HIDDEN_IMPORT_HELPER',obj.name,flush=True)
        reference.objects.unlink(obj);hidden.objects.link(obj)
        obj.parent=None
for name,spec in specs.items():
    cam=bpy.data.objects[name];cam.location=spec['position'];cam.rotation_euler=(Vector(spec['target'])-cam.location).to_track_quat('-Z','Y').to_euler()
    if 'ortho'in spec:cam.data.type='ORTHO';cam.data.ortho_scale=spec['ortho']
    elif 'lens'in spec:cam.data.lens=spec['lens']
root=bpy.data.objects['AUDREY reference placement'];root.location=specs['04-foundation-towers']['audrey'];root.rotation_euler.z=specs['04-foundation-towers']['heading'];S.camera=bpy.data.objects['04-foundation-towers']
(R/'validation'/'camera-route.json').write_text(json.dumps(specs,indent=2))
bpy.ops.wm.save_as_mainfile(filepath=str(R/'backlund.blend'))
