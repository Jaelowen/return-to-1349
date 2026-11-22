"""Re-import saint-samuel-cathedral.glb to verify hierarchy/doors/animations and render 6 Cycles previews.

Usage:
  blender --background --python validate_and_render_cathedral.py -- /path/to/Backlund
"""

from __future__ import annotations

import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector

if '--' in sys.argv:
    ROOT = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
else:
    ROOT = Path(__file__).resolve().parent.parent

VAL_DIR = ROOT / 'validation'
PREV_DIR = ROOT / 'previews'
VAL_DIR.mkdir(parents=True, exist_ok=True)
PREV_DIR.mkdir(parents=True, exist_ok=True)

CATHEDRAL_GLB = ROOT / 'saint-samuel-cathedral.glb'
BACKLUND_GLB = ROOT / 'backlund-street.glb'
AUDREY_GLB = ROOT / 'audrey-walk-variants.glb'
if not AUDREY_GLB.exists():
    # Fallback search
    for cand in [
        ROOT.parent.parent / 'character-miniprogram' / 'dist' / 'assets' / 'models' / 'audrey-walk-variants.glb',
        ROOT.parent / 'Audrey' / 'audrey-walk-variants.glb',
    ]:
        if cand.exists():
            AUDREY_GLB = cand
            break

SITE_ORIGIN = Vector((0.0, 42.0, 0.16))


# ---------------------------------------------------------------------------
# Phase 1: Pure Re-Import Verification of saint-samuel-cathedral.glb
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(CATHEDRAL_GLB))
bpy.context.view_layer.update()

scene = bpy.context.scene
raw_bytes = CATHEDRAL_GLB.read_bytes()
json_len = struct.unpack_from('<I', raw_bytes, 12)[0]
gltf_json = json.loads(raw_bytes[20:20 + json_len])

obj_by_name = {o.name: o for o in scene.objects}

# Check finite vertices across all imported meshes
non_finite_verts = 0
mesh_tris = 0
for o in scene.objects:
    if o.type != 'MESH':
        continue
    mesh_tris += sum(max(1, len(p.vertices) - 2) for p in o.data.polygons)
    for v in o.data.vertices:
        if not (math.isfinite(v.co.x) and math.isfinite(v.co.y) and math.isfinite(v.co.z)):
            non_finite_verts += 1


def find_obj(prefix: str) -> bpy.types.Object | None:
    if prefix in obj_by_name:
        return obj_by_name[prefix]
    return next((o for name, o in obj_by_name.items() if name.startswith(prefix)), None)


def world_x_bounds(obj: bpy.types.Object) -> tuple[float, float]:
    mw = obj.matrix_world
    xs = [(mw @ Vector(c)).x for c in obj.bound_box]
    return min(xs), max(xs)


door_left = find_obj('Door_Left')
door_right = find_obj('Door_Right')
if door_left is None or door_right is None:
    raise RuntimeError(f'Missing Door_Left or Door_Right in re-imported GLB! Keys: {sorted(obj_by_name.keys())[:30]}')

# Closed rest bounds
closed_left_x = world_x_bounds(door_left)
closed_right_x = world_x_bounds(door_right)
closed_center_gap = closed_right_x[0] - closed_left_x[1]

# Inspect GLB JSON animation channels/samplers & verify both Door_Open & Door_Close clips
anim_report = {}
nodes = gltf_json.get('nodes', [])
bin_start = 20 + json_len + 8


def read_accessor_vec(acc_idx: int):
    acc = gltf_json['accessors'][acc_idx]
    bv = gltf_json['bufferViews'][acc['bufferView']]
    off = bin_start + bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    fmt = '<f' if acc['type'] == 'SCALAR' else '<4f'
    stride = bv.get('byteStride', 4 if acc['type'] == 'SCALAR' else 16)
    vals = []
    for i in range(acc['count']):
        vals.append(struct.unpack_from(fmt, raw_bytes, off + i * stride))
    return vals


for anim in gltf_json.get('animations', []):
    aname = anim.get('name', 'unnamed')
    chans = {}
    for ch in anim.get('channels', []):
        tgt = ch.get('target', {})
        nname = nodes[tgt['node']].get('name', '?') if 'node' in tgt else '?'
        samp = anim['samplers'][ch['sampler']]
        times = [t[0] for t in read_accessor_vec(samp['input'])]
        quats = read_accessor_vec(samp['output'])
        # Yaw rotation angle around Y-up axis from quaternion (x,y,z,w) -> 2*atan2(y, w)
        ang0 = math.degrees(2.0 * math.atan2(quats[0][1], quats[0][3]))
        ang1 = math.degrees(2.0 * math.atan2(quats[-1][1], quats[-1][3]))
        chans[nname] = {
            'path': tgt.get('path'),
            't_start': round(times[0], 4),
            't_end': round(times[-1], 4),
            'keyframes': len(times),
            'rot_z_deg_start': round(ang0, 2),
            'rot_z_deg_end': round(ang1, 2),
        }
    anim_report[aname] = chans

# Test hinge invariance & open clear doorway width by evaluating Track 'Door_Open'
hinge_left_rest = Vector(door_left.matrix_world.translation)
hinge_right_rest = Vector(door_right.matrix_world.translation)

for d_obj in (door_left, door_right):
    if d_obj.animation_data:
        d_obj.animation_data.action = None
        for trk in d_obj.animation_data.nla_tracks:
            trk.mute = ('door_open' not in trk.name.lower())

scene.frame_set(45)
bpy.context.view_layer.update()
hinge_left_open = Vector(door_left.matrix_world.translation)
hinge_right_open = Vector(door_right.matrix_world.translation)
open_left_x = world_x_bounds(door_left)
open_right_x = world_x_bounds(door_right)
open_clear_gap = open_right_x[0] - open_left_x[1]

hinge_drift = max((hinge_left_open - hinge_left_rest).length, (hinge_right_open - hinge_right_rest).length)

# Check required anchors & StarLight nodes
starlight_status = {}
for i in range(1, 8):
    sname = f'StarLight_0{i}'
    so = find_obj(sname)
    starlight_status[sname] = {
        'present': so is not None,
        'material': so.data.materials[0].name if (so and so.data and so.data.materials) else None,
        'location': [round(v, 4) for v in so.location] if so else None,
    }

required_anchors = [
    'Trigger_Church_Door',
    'Trigger_Hall_Entry',
    'Trigger_Altar_Sanctuary',
    'Cam_Cutscene_Door',
    'Cam_Cutscene_Sanctuary',
    'Cam_Cutscene_StarLight',
    'Cathedral_WalkFloor',
]
anchor_status = {a: (find_obj(a) is not None) for a in required_anchors}

reimport_report = {
    'glb_bytes': len(raw_bytes),
    'reimported_tris': mesh_tris,
    'non_finite_verts': non_finite_verts,
    'extensions_used': gltf_json.get('extensionsUsed', []),
    'extensions_required': gltf_json.get('extensionsRequired', []),
    'door_left_hinge': [round(v, 4) for v in hinge_left_rest],
    'door_right_hinge': [round(v, 4) for v in hinge_right_rest],
    'door_hinge_drift_m': round(hinge_drift, 6),
    'door_closed_center_gap_m': round(closed_center_gap, 4),
    'door_open_clear_gap_m': round(open_clear_gap, 4),
    'animations': anim_report,
    'starlights': starlight_status,
    'anchors': anchor_status,
}
(VAL_DIR / 'cathedral-reimport.json').write_text(json.dumps(reimport_report, indent=2), encoding='utf-8')
print('REIMPORT_CHECK', json.dumps(reimport_report, indent=2), flush=True)

# Assert critical programmatic checks
assert non_finite_verts == 0, f'Found {non_finite_verts} non-finite verts!'
assert len(raw_bytes) < 12 * 1024 * 1024, f'Cathedral GLB too large: {len(raw_bytes)} bytes'
assert mesh_tris <= 100000, f'Cathedral triangle count too high: {mesh_tris}'
assert gltf_json.get('extensionsRequired', []) == [], f"Unexpected extensionsRequired: {gltf_json.get('extensionsRequired')}"
assert 'Door_Open' in anim_report and 'Door_Close' in anim_report, f"Missing door clips: {list(anim_report.keys())}"
for clip_name, expected in [
    ('Door_Open', {'Door_Left': (0.0, 95.0), 'Door_Right': (0.0, -95.0)}),
    ('Door_Close', {'Door_Left': (95.0, 0.0), 'Door_Right': (-95.0, 0.0)}),
]:
    for dname, (e0, e1) in expected.items():
        ch = anim_report[clip_name].get(dname, {})
        assert abs(ch.get('rot_z_deg_start', 999) - e0) <= 2.0 and abs(ch.get('rot_z_deg_end', 999) - e1) <= 2.0, (
            f'Unexpected {clip_name}/{dname} endpoints: {ch}'
        )
assert hinge_drift < 1e-4, f'Door hinge drifted by {hinge_drift}'
assert open_clear_gap >= 3.40, f'Open clear doorway gap too narrow: {open_clear_gap}'
assert all(v['present'] for v in starlight_status.values()), f'Missing StarLight nodes: {starlight_status}'
assert all(anchor_status.values()), f'Missing anchors: {anchor_status}'


# ---------------------------------------------------------------------------
# Phase 2: Composite Backlund + Saint Samuel Cathedral + Audrey & Render 6 Previews
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# Configure Cycles GPU (Tesla T4) with CPU fallback
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.refresh_devices()
gpu_ok = False
for ctype in ('CUDA', 'OPTIX'):
    try:
        prefs.compute_device_type = ctype
        prefs.refresh_devices()
        gpus = [d for d in prefs.devices if d.type != 'CPU']
        if gpus:
            for d in prefs.devices:
                d.use = (d.type != 'CPU')
            scene.cycles.device = 'GPU'
            gpu_ok = True
            break
    except Exception:
        pass
if not gpu_ok:
    scene.cycles.device = 'CPU'

scene.cycles.samples = 32
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.render.resolution_x = 1440
scene.render.resolution_y = 900
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'

# 1. Import Backlund street
bpy.ops.import_scene.gltf(filepath=str(BACKLUND_GLB))

# 2. Import Cathedral & offset to Backlund world (0.0, 42.0, 0.16)
before_cat = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(CATHEDRAL_GLB))
cat_objs = [o for o in bpy.data.objects if o not in before_cat]
cat_root_objs = [o for o in cat_objs if o.parent is None]
for ro in cat_root_objs:
    ro.location = ro.location + SITE_ORIGIN

for o in cat_objs:
    if o.name.startswith('Cathedral_WalkFloor'):
        o.hide_render = True

c_door_left = next((o for o in cat_objs if o.name.startswith('Door_Left')), None)
c_door_right = next((o for o in cat_objs if o.name.startswith('Door_Right')), None)

# 3. Import Audrey scale reference (repositioned per shot, posed in Idle)
audrey_roots = []
if AUDREY_GLB.exists():
    before_aud = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(AUDREY_GLB))
    aud_objs = [o for o in bpy.data.objects if o not in before_aud]
    for o in aud_objs:
        if any(c.name == 'glTF_not_exported' for c in o.users_collection):
            o.hide_render = True
            o.hide_viewport = True
            continue
        if o.type == 'ARMATURE' and o.animation_data:
            for trk in o.animation_data.nla_tracks:
                trk.mute = True
            idle_act = bpy.data.actions.get('Idle')
            if idle_act is not None:
                o.animation_data.action = idle_act
    audrey_roots = [
        o for o in aud_objs
        if o.parent is None and not any(c.name == 'glTF_not_exported' for c in o.users_collection)
    ]
    scene.frame_set(0)
    bpy.context.view_layer.update()
    for ar in audrey_roots:
        ar.rotation_euler = (0.0, 0.0, math.pi)  # face north (+Y) into church
        ar.location = (0.0, 41.0, 0.172)

# World twilight overcast lighting so black ashlar cathedral stands out against rainy evening sky
world = bpy.data.worlds.new('Backlund_Dusk')
scene.world = world
world.use_nodes = True
wnodes = world.node_tree.nodes
wlinks = world.node_tree.links
wnodes.clear()
w_out = wnodes.new('ShaderNodeOutputWorld')
w_bg = wnodes.new('ShaderNodeBackground')
w_bg.inputs['Color'].default_value = (0.048, 0.062, 0.098, 1.0)
w_bg.inputs['Strength'].default_value = 0.72
wlinks.new(w_bg.outputs['Background'], w_out.inputs['Surface'])


def add_light(name: str, ltype: str, loc, energy: float, color, size: float = 1.0, rot=(0, 0, 0), target=None, spot_size=1.0):
    ldata = bpy.data.lights.new(name=name, type=ltype)
    ldata.energy = energy
    ldata.color = color
    if ltype == 'AREA':
        ldata.size = size
    elif ltype == 'POINT':
        ldata.shadow_soft_size = size
    elif ltype == 'SPOT':
        ldata.shadow_soft_size = size
        ldata.spot_size = spot_size
        ldata.spot_blend = 0.45
    elif ltype == 'SUN':
        ldata.angle = math.radians(8.0)
    lobj = bpy.data.objects.new(name, ldata)
    lobj.location = loc
    if target is not None:
        lobj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    else:
        lobj.rotation_euler = rot
    scene.collection.objects.link(lobj)
    return lobj


# Pale Backlund twilight moonlight rim from SW + gentle top cool skylight bounce
add_light('Moon_Rim_Sun', 'SUN', (0, 0, 40), 2.1, (0.70, 0.78, 0.96), rot=(math.radians(52), math.radians(-18), math.radians(-35)))
add_light('Crossroads_Gaslamp_Key', 'POINT', (0.0, 12.0, 4.8), 1800.0, (1.0, 0.76, 0.45), size=0.6)
add_light('Forecourt_Lamp_L', 'POINT', (-5.9, 41.6, 3.0), 420.0, (1.0, 0.74, 0.42), size=0.3)
add_light('Forecourt_Lamp_R', 'POINT', (5.9, 41.6, 3.0), 420.0, (1.0, 0.74, 0.42), size=0.3)

# Subtle exterior facade uplights aiming cleanly at the South rose window & twin towers
add_light('Facade_Wash_L', 'AREA', (-9.5, 31.0, 4.5), 1100.0, (0.55, 0.65, 0.88), size=6.0, target=(-4.5, 47.2, 14.0))
add_light('Facade_Wash_R', 'AREA', (9.5, 31.0, 4.5), 1100.0, (0.55, 0.65, 0.88), size=6.0, target=(4.5, 47.2, 14.0))

# Dim peaceful interior glow (warm altar candles + aisle sconces + nave depth light + 7 starlight beams through real apertures!)
add_light('Narthex_Sconce', 'POINT', (0.0, 50.0, 5.2), 200.0, (1.0, 0.78, 0.50), size=0.6)
add_light('Chandelier_Glow_1', 'POINT', (0.0, 55.0, 9.5), 280.0, (1.0, 0.78, 0.48), size=0.8)
add_light('Chandelier_Glow_2', 'POINT', (0.0, 62.5, 9.5), 280.0, (1.0, 0.78, 0.48), size=0.8)
add_light('Aisle_Sconce_W', 'POINT', (-7.2, 58.0, 3.6), 140.0, (1.0, 0.76, 0.46), size=0.5)
add_light('Aisle_Sconce_E', 'POINT', (7.2, 58.0, 3.6), 140.0, (1.0, 0.76, 0.46), size=0.5)
add_light('Nave_Fill_Mid', 'POINT', (0.0, 61.0, 7.0), 220.0, (0.55, 0.65, 0.88), size=2.0)
add_light('Altar_Candle_L', 'POINT', (-2.6, 75.2, 2.8), 260.0, (1.0, 0.75, 0.42), size=0.25)
add_light('Altar_Candle_R', 'POINT', (2.6, 75.2, 2.8), 260.0, (1.0, 0.75, 0.42), size=0.25)
add_light('Sanctuary_Emblem_Accent', 'SPOT', (0.0, 70.5, 11.0), 1100.0, (0.80, 0.88, 1.0), size=0.5, target=(0.0, 76.7, 5.55), spot_size=math.radians(52))

# Real exterior starlight shafts entering ONLY through the 7 punched holes in NORTH_WALL_Y (world Y = 77.0)
starlight_holes = [
    (-3.15, 8.55), (-2.10, 9.35), (-1.05, 9.95), (0.00, 10.25),
    (1.05, 9.95), (2.10, 9.35), (3.15, 8.55),
]
for idx, (hx, hz) in enumerate(starlight_holes, start=1):
    # Aim spot directly through the aperture center into the sanctuary & pews below
    add_light(
        f'StarShaft_{idx:02d}',
        'SPOT',
        (hx, 78.6, hz + 0.16),
        1800.0,
        (0.84, 0.92, 1.00),
        size=0.14,
        target=(hx * 0.65, 74.0, 2.5),
        spot_size=math.radians(26),
    )

# Camera setup helper
cam_data = bpy.data.cameras.new('RenderCam')
cam_data.clip_start = 0.1
cam_data.clip_end = 500.0
cam_obj = bpy.data.objects.new('RenderCam', cam_data)
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj


def aim_camera(loc, target, lens_mm: float = 28.0):
    cam_data.lens = lens_mm
    cam_obj.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def set_doors_open(is_open: bool):
    for obj, ang in [(c_door_left, math.radians(95.0) if is_open else 0.0), (c_door_right, math.radians(-95.0) if is_open else 0.0)]:
        if obj is None:
            continue
        if obj.animation_data:
            obj.animation_data.action = None
            for trk in obj.animation_data.nla_tracks:
                trk.mute = True
        obj.rotation_mode = 'XYZ'
        obj.rotation_euler = (0.0, 0.0, ang)
    bpy.context.view_layer.update()


def set_audrey(visible: bool, loc=(0, 41.0, 0.172), rot_z=math.pi):
    for ar in audrey_roots:
        ar.hide_render = not visible
        ar.location = loc
        ar.rotation_euler = (0.0, 0.0, rot_z)
        for ch in ar.children_recursive:
            ch.hide_render = not visible


def render_view(filename: str, loc, target, lens_mm: float = 28.0, doors_open: bool = False, show_audrey: bool = False, audrey_loc=(0, 41.0, 0.172)):
    set_doors_open(doors_open)
    set_audrey(show_audrey, loc=audrey_loc)
    aim_camera(loc, target, lens_mm=lens_mm)
    bpy.context.view_layer.update()
    out_path = PREV_DIR / filename
    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)
    print('RENDERED', out_path.name, flush=True)


ONLY_08 = '--only-08' in sys.argv
if not ONLY_08:
    render_view('01-overview.png', (-42.0, -34.0, 52.0), (0.0, 32.0, 8.0), lens_mm=26.0, doors_open=False, show_audrey=False)
    render_view('07-cathedral-street-approach.png', (0.0, -2.5, 2.0), (0.0, 48.0, 14.5), lens_mm=28.0, doors_open=False, show_audrey=True, audrey_loc=(0.0, 12.0, 0.0))
render_view('08-cathedral-exterior-plaza.png', (6.8, 36.2, 2.5), (0.0, 48.0, 10.5), lens_mm=18.0, doors_open=False, show_audrey=True, audrey_loc=(0.0, 40.5, 0.172))
if not ONLY_08:
    render_view('09-cathedral-doors-open.png', (0.0, 40.0, 2.15), (0.0, 62.0, 3.2), lens_mm=26.0, doors_open=True, show_audrey=True, audrey_loc=(-0.9, 45.8, 0.80))
    render_view('10-cathedral-interior-nave.png', (0.0, 52.8, 2.35), (0.0, 77.0, 5.8), lens_mm=20.0, doors_open=True, show_audrey=False)
    render_view('11-cathedral-altar-emblem.png', (0.0, 64.5, 2.25), (0.0, 77.0, 6.2), lens_mm=22.0, doors_open=True, show_audrey=False)

print('VALIDATE_AND_RENDER_COMPLETE', {'cycles_device': scene.cycles.device}, flush=True)
