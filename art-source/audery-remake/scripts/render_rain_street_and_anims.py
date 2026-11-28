#!/usr/bin/env python3
"""
Render:
  1. 4-Action animation verification shots (Idle, Walk_Swing, Walk_Lift, Walk_Outward)
     with umbrella from the ACTUAL exported audrey-remake.glb!
  2. Mobile landscape (1600x900) Rainy Backlund Street under-umbrella 3/4 close-up
     importing the ACTUAL backlund-street.glb + audrey-remake.glb and matching
     rainy-night-settings.ts lighting + misty rain streaks!
"""
import bpy
import bmesh
import math
import os
import random
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
WORK = argv[0] if len(argv) > 0 else "/root/wechat-modeling/audery-remake/work"
INP  = argv[1] if len(argv) > 1 else "/root/wechat-modeling/audery-remake/inputs"
RAIN_ONLY = "--rain-only" in argv
GLB  = os.path.join(WORK, "audrey-remake.glb")
STREET_GLB = os.path.join(INP, "street.glb")

# ------------------------------------------------------------------
# PART 1: 4-ACTION ANIMATION VERIFICATION FROM ACTUAL RE-IMPORTED GLB!
# ------------------------------------------------------------------
if not RAIN_ONLY:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=GLB)

    rig = next(o for o in scene.objects if o.type == 'ARMATURE')
    if not rig.animation_data:
        rig.animation_data_create()

    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.cycles.transparent_max_bounces = 18
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'None'

    scene.world = bpy.data.worlds.new("AnimWorld")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.18, 0.20, 0.24, 1.0)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.72

    def add_area(name, loc, rot_deg, energy, size=0.8, color=(1,1,1), glossy=True):
        ld = bpy.data.lights.new(name, type='AREA')
        ld.energy = energy; ld.color = color; ld.size = size
        lo = bpy.data.objects.new(name, ld); scene.collection.objects.link(lo)
        lo.location = loc; lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        lo.visible_glossy = glossy
        return lo

    add_area("Key",  (0.85, -1.25, 2.05), (54, 0, 32),  48, 0.65, (1.0, 0.97, 0.93), True)
    add_area("Fill", (-1.10, -0.90, 1.65),(72, 0, -52), 22, 1.10, (0.90, 0.94, 1.0), False)
    add_area("Rim",  (0.25,  1.20, 1.95), (118, 0, 170),36, 0.95, (1.0, 0.96, 0.88), True)

    cd = bpy.data.cameras.new("AnimCam"); cd.lens = 65
    co = bpy.data.objects.new("AnimCam", cd); scene.collection.objects.link(co); scene.camera = co

    def shoot(filepath, loc, tgt, lens=65):
        cd.lens = lens; co.location = Vector(loc)
        co.rotation_euler = (Vector(tgt) - co.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = filepath
        bpy.ops.render.render(write_still=True)

    for aname, fr, tag in [
        ("Idle",         0,  "anim_idle"),
        ("Walk_Swing",   24, "anim_walk_swing"),
        ("Walk_Lift",    24, "anim_walk_lift"),
        ("Walk_Outward", 24, "anim_walk_outward"),
    ]:
        rig.animation_data.action = bpy.data.actions[aname]
        scene.frame_set(fr)
        bpy.context.view_layer.update()
        shoot(os.path.join(WORK, f"{tag}.png"), (0.62, -1.18, 1.56), (0.0, -0.04, 1.44), 62)

    rig.animation_data.action = bpy.data.actions["Walk_Swing"]
    scene.frame_set(24)
    bpy.context.view_layer.update()
    shoot(os.path.join(WORK, "anim_walk_back3q.png"), (-0.58, 1.05, 1.48), (0.0, 0.02, 1.38), 65)

# ------------------------------------------------------------------
# PART 2: MOBILE LANDSCAPE (1600x900) RAINY BACKLUND STREET UNDER-UMBRELLA 3/4 CLOSE-UP!
#   Matches character-miniprogram/src/sub-pack-2/roam/helpers/rainy-night-settings.ts:
#   - Sky #283440, cold moonlight #afc5e0, warm gaslamp #ffbb78 (south-corner (-5.2, -3.94, 3.5))
#   - Slanted rain streaks with dry volume under Audrey's umbrella!
# ------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# 1. Import actual Backlund street GLB
bpy.ops.import_scene.gltf(filepath=STREET_GLB)
street_objs = list(scene.objects)

# Find ground Z near (-3.0, -5.0) in Blender Z-up (Three.js x=-3.0, z=5.0 -> Blender x=-3.0, y=-5.0)
# Check actual street bounding box first!
all_pts = []
for o in street_objs:
    if o.type == 'MESH' and len(o.data.vertices) > 0:
        nv = len(o.data.vertices)
        step = max(1, nv // 40)
        for idx in range(0, nv, step):
            all_pts.append(o.matrix_world @ o.data.vertices[idx].co)
if all_pts:
    sx = (min(p.x for p in all_pts), max(p.x for p in all_pts))
    sy = (min(p.y for p in all_pts), max(p.y for p in all_pts))
    sz = (min(p.z for p in all_pts), max(p.z for p in all_pts))
    print(f"Street bbox: x={sx}, y={sy}, z={sz}")

# 2. Import actual remade Audrey GLB
before = set(scene.objects)
bpy.ops.import_scene.gltf(filepath=GLB)
audrey_objs = [o for o in scene.objects if o not in before]
a_rig = next(o for o in audrey_objs if o.type == 'ARMATURE')
if not a_rig.animation_data:
    a_rig.animation_data_create()
a_rig.animation_data.action = bpy.data.actions["Walk_Swing"]
scene.frame_set(12)  # graceful walking poise under umbrella!

# Place Audrey on Backlund cobblestone sidewalk near south-corner gaslamp!
# In roam-scene.ts, south-corner lamp is Three.js (-5.2, 3.5, 3.94) -> Blender (-5.2, -3.94, 3.5),
# and player starts around Three.js (-2.9, 0.16, 14) or walks along x~-3.2, z~4..10 (Blender y~-4..-10, z~0.16).
# Let's place Audrey at (-3.2, -5.6, 0.16) facing slightly along street toward camera (-Y / +X)!
root_parent = a_rig
while root_parent.parent is not None:
    root_parent = root_parent.parent

audrey_pos = Vector((-3.2, -5.6, 0.16))
root_parent.location = audrey_pos
root_parent.rotation_euler = (0.0, 0.0, math.radians(-18.0))
bpy.context.view_layer.update()

# Query Audrey's actual world-space head/face center & facing direction!
head_bone = a_rig.pose.bones["head"]
head_world = a_rig.matrix_world @ head_bone.head
# Model faces local -Y; rotated -18 deg around Z
fwd = (a_rig.matrix_world.to_3x3() @ Vector((0.0, -1.0, 0.0))).normalized()
right = (a_rig.matrix_world.to_3x3() @ Vector((1.0, 0.0, 0.0))).normalized()
up = Vector((0.0, 0.0, 1.0))
face_target = head_world + fwd * 0.05 + up * 0.025
print(f"Audrey world head={head_world}, face_target={face_target}, fwd={fwd}")

# 3. Backlund Rainy Twilight-Night World & Volumetric Mist (rainy-night-settings.ts!)
scene.world = bpy.data.worlds.new("BacklundRainWorld")
scene.world.use_nodes = True
wnt = scene.world.node_tree
wbg = wnt.nodes["Background"]
# Deep misty rainy evening blue-slate (#283440 linear ~ 0.021, 0.034, 0.051)
wbg.inputs["Color"].default_value = (0.032, 0.052, 0.078, 1.0)
wbg.inputs["Strength"].default_value = 0.85

# 4. Authentic Backlund Rainy-Night Lighting (cold moonlight + warm Victorian amber gaslamps + subtle wet bounce!)
def add_point(name, loc, energy, radius, color):
    ld = bpy.data.lights.new(name, type='POINT')
    ld.energy = energy; ld.shadow_soft_size = radius; ld.color = color
    lo = bpy.data.objects.new(name, ld); scene.collection.objects.link(lo)
    lo.location = loc
    return lo

def add_sun(name, rot_deg, energy, color):
    ld = bpy.data.lights.new(name, type='SUN')
    ld.energy = energy; ld.color = color; ld.angle = math.radians(12)
    lo = bpy.data.objects.new(name, ld); scene.collection.objects.link(lo)
    lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    return lo

# Cold misty Backlund moonlight (#afc5e0)
add_sun("BacklundMoon", (42, 18, -32), 0.75, (0.68, 0.78, 0.94))

# Warm Victorian gaslamps along the street (#ffbb78)
# Near lamp just ahead-left casting warm golden glow under her umbrella brim!
add_point("GasLamp_Near", audrey_pos + fwd * 2.4 + right * 1.9 + up * 3.1, 420, 0.35, (1.0, 0.72, 0.42))
add_point("GasLamp_Mid",  audrey_pos - fwd * 4.5 - right * 2.2 + up * 3.4, 380, 0.40, (1.0, 0.68, 0.38))
add_point("GasLamp_Far",  audrey_pos - fwd * 11.0 + right * 2.8 + up * 3.5, 450, 0.45, (1.0, 0.70, 0.40))

# Subtle wet-cobblestone amber bounce & cool mist fill beneath the umbrella
# (keeps face & emerald eyes readable and luminous without washing out shadows or over-brightening iris!)
ld_b = bpy.data.lights.new("WetStreetBounce", type='AREA')
ld_b.energy = 8.5; ld_b.size = 0.95; ld_b.color = (1.0, 0.78, 0.56)
lo_b = bpy.data.objects.new("WetStreetBounce", ld_b); scene.collection.objects.link(lo_b)
lo_b.location = face_target + fwd * 1.15 + right * 0.65 - up * 0.18
lo_b.rotation_euler = (face_target - lo_b.location).to_track_quat('-Z', 'Y').to_euler()
lo_b.visible_glossy = True

# Subtle cool rain-mist rim from behind-left separating her golden hair & umbrella edge from dark street!
ld_r = bpy.data.lights.new("MistRim", type='AREA')
ld_r.energy = 16.0; ld_r.size = 1.2; ld_r.color = (0.66, 0.80, 1.0)
lo_r = bpy.data.objects.new("MistRim", ld_r); scene.collection.objects.link(lo_r)
lo_r.location = face_target - fwd * 1.35 - right * 0.95 + up * 0.45
lo_r.rotation_euler = (face_target - lo_r.location).to_track_quat('-Z', 'Y').to_euler()
lo_r.visible_glossy = False

# 5. Add 3D Slanted Rain Streaks (respecting Audrey's dry umbrella cone, just like rainy-night.ts!)
rain_me = bpy.data.meshes.new("BacklundRainStreaks")
rain_obj = bpy.data.objects.new("BacklundRainStreaks", rain_me)
scene.collection.objects.link(rain_obj)
bm_r = bmesh.new()
rrng = random.Random(1349)

# Camera position: 3/4 under-umbrella mobile landscape (16:9) close-up showing umbrella canopy + face + rainy Backlund street!
cam_loc = face_target + fwd * 1.12 + right * 0.54 - up * 0.04
cam_tgt = face_target - right * 0.04 + up * 0.05  # frames umbrella canopy overhead + Audrey heroically + rainy street!
cam_dir = (cam_tgt - cam_loc).normalized()
cam_right = cam_dir.cross(up).normalized()
rain_dir = Vector((-0.14, 0.05, -1.0)).normalized()

for _ in range(680):
    # Delicate silver-mist rain threads in mid-background and outer edges (dry cone r<0.85m under umbrella!)
    rad = rrng.uniform(0.90, 7.8)
    ang = rrng.uniform(0, 2 * math.pi)
    rx = audrey_pos.x + math.cos(ang) * rad
    ry = audrey_pos.y + math.sin(ang) * rad
    rz = rrng.uniform(0.5, 4.0)
    p = Vector((rx, ry, rz))
    if (Vector((rx, ry, 0)) - Vector((audrey_pos.x, audrey_pos.y, 0))).length < 0.85 and rz < audrey_pos.z + 2.10:
        continue
    if (p - cam_loc).length < 1.15:
        continue
    length = rrng.uniform(0.20, 0.34)
    width  = rrng.uniform(0.0007, 0.0014)
    side_v = rain_dir.cross((cam_loc - p).normalized())
    if side_v.length < 1e-4: continue
    side_v.normalize()
    v0 = bm_r.verts.new(p - side_v * width)
    v1 = bm_r.verts.new(p + side_v * width)
    v2 = bm_r.verts.new(p + rain_dir * length + side_v * width)
    v3 = bm_r.verts.new(p + rain_dir * length - side_v * width)
    bm_r.faces.new((v0, v1, v2, v3))

bm_r.to_mesh(rain_me); bm_r.free(); rain_me.update()
mat_rain = bpy.data.materials.new("RainStreakMat"); mat_rain.use_nodes = True; mat_rain.blend_method = 'BLEND'
rnt = mat_rain.node_tree; rbsdf = rnt.nodes["Principled BSDF"]
rbsdf.inputs["Base Color"].default_value = (0.80, 0.86, 0.94, 1.0)
if "Emission Color" in rbsdf.inputs:
    rbsdf.inputs["Emission Color"].default_value = (0.78, 0.84, 0.94, 1.0)
    rbsdf.inputs["Emission Strength"].default_value = 0.85
rbsdf.inputs["Alpha"].default_value = 0.22
rain_obj.data.materials.clear(); rain_obj.data.materials.append(mat_rain)
rain_obj.visible_shadow = False

# 6. Camera: Mobile Landscape 16:9 (1280x720), 50mm cinema portrait lens with natural bokeh!
cd2 = bpy.data.cameras.new("RainHeroCam")
cd2.lens = 50
cd2.dof.use_dof = True
cd2.dof.focus_distance = (face_target - cam_loc).length
cd2.dof.aperture_fstop = 2.8
co2 = bpy.data.objects.new("RainHeroCam", cd2)
scene.collection.objects.link(co2)
scene.camera = co2
co2.location = cam_loc
co2.rotation_euler = (cam_tgt - cam_loc).to_track_quat('-Z', 'Y').to_euler()

scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 28
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.03
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 2
scene.cycles.glossy_bounces = 3
scene.cycles.transparent_max_bounces = 10
scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = 0.35

hero_out = os.path.join(WORK, "rain-street-under-umbrella-3q.png")
scene.render.filepath = hero_out
bpy.ops.render.render(write_still=True)
print(f"Saved hero rainy street render: {hero_out}")
