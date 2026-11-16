import bpy,sys,json,math
import numpy as np
from pathlib import Path
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
out=Path(sys.argv[sys.argv.index('--')+1]);out.mkdir(parents=True,exist_ok=True)
scene=bpy.context.scene;rig=next(o for o in scene.objects if o.type=='ARMATURE');prop=bpy.data.objects['Umbrella_Open'];chars=[o for o in scene.objects if o.type=='MESH' and o!=prop]
# Clear lighting only; never change saved asset.
for o in list(scene.objects):
 if o.type in ('LIGHT','CAMERA'):bpy.data.objects.remove(o,do_unlink=True)
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=12;scene.cycles.use_denoising=True
scene.render.resolution_x=760;scene.render.resolution_y=1000;scene.render.resolution_percentage=100
scene.world.color=(.4,.4,.4);scene.view_settings.view_transform='AgX'
world=scene.world;world.use_nodes=True;world.node_tree.nodes['Background'].inputs[0].default_value=(.65,.69,.74,1);world.node_tree.nodes['Background'].inputs[1].default_value=.45
for name,loc,power,size in [('Key',(-3,-4,6),500,4),('Fill',(4,-1,3),350,3),('Rim',(1,4,5),600,3)]:
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;o=bpy.data.objects.new(name,d);scene.collection.objects.link(o);o.location=loc;o.rotation_euler=(Vector((0,0,1.2))-o.location).to_track_quat('-Z','Y').to_euler()
d=bpy.data.cameras.new('ReviewCamera');cam=bpy.data.objects.new('ReviewCamera',d);scene.collection.objects.link(cam);scene.camera=cam;d.type='ORTHO';d.ortho_scale=2.5
# floor
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.004));floor=bpy.context.object;m=bpy.data.materials.new('Review floor');m.diffuse_color=(.31,.33,.34,1);floor.data.materials.append(m)
def render(name,loc,focus,scale):
 cam.location=loc;cam.rotation_euler=(Vector(focus)-cam.location).to_track_quat('-Z','Y').to_euler();d.ortho_scale=scale;scene.render.filepath=str(out/(name+'.png'));bpy.ops.render.render(write_still=True)
for label in ('Walk_Swing','Walk_Lift','Walk_Outward'):
 rig.animation_data.action=bpy.data.actions[label];scene.frame_set(24);bpy.context.view_layer.update()
 render(label+'-front',(1.5,-6,2.1),(.05,-.05,1.13),2.55)
 render(label+'-side',(6,0,2.1),(0,-.05,1.13),2.55)
rig.animation_data.action=bpy.data.actions['Walk_Swing'];scene.frame_set(0);bpy.context.view_layer.update()
render('Walk_Swing-behind-side',(6,0,2.1),(0,-.05,1.13),2.55)
rig.animation_data.action=bpy.data.actions['Walk_Swing'];scene.frame_set(24);bpy.context.view_layer.update()
p=(rig.pose.bones['wrist.L'].head+rig.pose.bones['finger3-2.L'].head)/2
render('free-hand-closeup',p+Vector((1,-1,.4)),p,.30)
render('free-hand-palm',p+Vector((-1,-1,.3)),p,.30)
print('RENDERS_DONE',flush=True)
