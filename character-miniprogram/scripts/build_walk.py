"""Blender 4.5: add a simple in-place Walk to the accepted, unmodified Audrey GLB.

wechat-blender -b --factory-startup --python-exit-code 1 --python build_walk.py -- INPUT.glb OUTPUT_DIR
"""
import bpy
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
from mathutils import Quaternion, Vector

source, output = map(Path, sys.argv[sys.argv.index('--') + 1:])
output.mkdir(parents=True, exist_ok=True)
source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
assert source_hash == 'e499fc8a843201e000581ae7b1c5c96f07084884551fe548c2ba394bd344e6c8', 'Use the accepted final Audrey GLB'
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(source))
rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' and m.object == rig for m in o.modifiers)]
for mesh in meshes:
    world = mesh.matrix_world.copy()
    mesh.parent = None
    mesh.matrix_world = world
for obj in list(bpy.context.scene.objects):
    if obj != rig and obj not in meshes:
        bpy.data.objects.remove(obj, do_unlink=True)
for action in list(bpy.data.actions):
    bpy.data.actions.remove(action)
for bone in rig.pose.bones:
    bone.rotation_mode = 'QUATERNION'
    bone.rotation_quaternion = (1, 0, 0, 0)
    bone.location = (0, 0, 0)
    bone.scale = (1, 1, 1)
scene = bpy.context.scene
scene.render.fps = 24
scene.frame_start, scene.frame_end = 0, 48

def turn(name, axis, degrees):
    bone = rig.pose.bones[name]
    rest = bone.bone.matrix_local.to_quaternion()
    bone.rotation_quaternion = rest.inverted() @ Quaternion(axis, math.radians(degrees)) @ rest

def positions():
    depsgraph = bpy.context.evaluated_depsgraph_get()
    arrays = []
    for obj in meshes:
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        coords = np.empty(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get('co', coords)
        arrays.append(coords.reshape(-1, 3))
        evaluated.to_mesh_clear()
    return np.concatenate(arrays)

bpy.context.view_layer.update()
rest_positions = positions()
rest_floor = float(rest_positions[:, 2].min())
animated = {'root', 'spine05', 'spine02', 'head'}
for side in ('L', 'R'):
    animated.update(f'{name}.{side}' for name in ('upperleg01', 'lowerleg01', 'foot', 'upperarm01', 'lowerarm01'))
animated.update(f'Skirt_{i:02d}_{j}' for i in range(12) for j in range(1, 4))

for frame in range(49):
    scene.frame_set(frame)
    # Frame 48 equals frame 0; export starts at t=0 without an extra hold frame.
    phase = 2 * math.pi * (frame % 48) / 48
    for side, offset, sign in [('L', 0, 1), ('R', math.pi, -1)]:
        p = phase + offset
        turn(f'upperleg01.{side}', (1, 0, 0), -19 * math.cos(p))
        turn(f'lowerleg01.{side}', (1, 0, 0), 3 + 29 * max(0, math.sin(p)))
        turn(f'foot.{side}', (1, 0, 0), 7 * math.cos(p) - 8 * max(0, math.sin(p)))
        bone = rig.pose.bones[f'upperarm01.{side}']
        rest = bone.bone.matrix_local.to_quaternion()
        rotation = Quaternion((1, 0, 0), math.radians(11 * math.cos(p))) @ Quaternion((0, 1, 0), math.radians(sign * 31))
        bone.rotation_quaternion = rest.inverted() @ rotation @ rest
        turn(f'lowerarm01.{side}', (1, 0, 0), -10 - 5 * math.cos(p))
    turn('spine05', (0, 0, 1), 2 * math.cos(phase))
    turn('spine02', (0, 0, 1), -3 * math.cos(phase))
    turn('head', (0, 0, 1), 1 * math.cos(phase))
    for i in range(12):
        azimuth = 2 * math.pi * i / 12
        for j in range(1, 4):
            amplitude = (2.6 if j == 1 else 1.2)
            turn(f'Skirt_{i:02d}_{j}', (1, 0, 0), amplitude * math.cos(phase - .3 * j) * math.cos(azimuth))
    root = rig.pose.bones['root']
    root.location = (0, 0, 0)
    bpy.context.view_layer.update()
    # Keep the lowest deformed sole on the original floor; no horizontal root motion.
    lift = rest_floor - float(positions()[:, 2].min())
    root.location = root.bone.matrix_local.to_quaternion().inverted() @ Vector((0, 0, lift))
    for name in sorted(animated):
        bone = rig.pose.bones[name]
        bone.keyframe_insert('rotation_quaternion', frame=frame, group=name)
        if name == 'root':
            bone.keyframe_insert('location', frame=frame, group=name)

action = rig.animation_data.action
action.name = 'Walk'
for slot in action.slots:
    for layer in action.layers:
        for strip in layer.strips:
            bag = strip.channelbag(slot)
            if bag:
                for curve in bag.fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = 'LINEAR'
scene.frame_set(0)
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
for obj in meshes:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.wm.save_as_mainfile(filepath=str(output / 'audrey-walk.blend'))
bpy.ops.export_scene.gltf(
    filepath=str(output / 'audrey-walk.glb'), export_format='GLB',
    use_selection=True, export_animations=True, export_animation_mode='ACTIONS',
    export_force_sampling=True, export_frame_range=True,
    export_skins=True, export_tangents=True, export_yup=True,
)
# Reload the exported GLB and measure actual deformed vertices over the cycle.
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(output / 'audrey-walk.glb'))
rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' and m.object == rig for m in o.modifiers)]
scene.frame_set(0)
bpy.context.view_layer.update()
start = positions()
samples = []
for frame in [0, 6, 12, 18, 24, 30, 36, 42, 48]:
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    coords = positions()
    samples.append({'frame': frame, 'max_vertex_displacement_m': float(np.linalg.norm(coords - start, axis=1).max()),
                    'floor_z_m': float(coords[:, 2].min()), 'finite': bool(np.isfinite(coords).all()),
                    'left_foot': list(rig.pose.bones['foot.L'].head), 'right_foot': list(rig.pose.bones['foot.R'].head)})
report = {'source_sha256': source_hash, 'output_sha256': hashlib.sha256((output / 'audrey-walk.glb').read_bytes()).hexdigest(),
          'blender': bpy.app.version_string, 'animation': 'Walk', 'duration_seconds': 2, 'fps': 24,
          'bone_count': len(rig.data.bones), 'root_motion': 'vertical sole correction only; horizontal position fixed',
          'seam_max_vertex_error_m': float(np.linalg.norm(positions() - start, axis=1).max()), 'samples': samples}
assert report['bone_count'] == 200 and report['seam_max_vertex_error_m'] < 1e-5
assert all(x['finite'] for x in samples) and max(x['max_vertex_displacement_m'] for x in samples) > .1
(output / 'walk-report.json').write_text(json.dumps(report, indent=2))
print('WALK_REPORT', json.dumps(report), flush=True)
