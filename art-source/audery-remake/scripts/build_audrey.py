#!/usr/bin/env python3
"""
Build the remade Audrey Hall head, calm-smile expression, emerald eyes,
silky golden half-up wavy hair with 3-strand crown braids, and repositioned
white-rose headdress / pearl hairpins / emerald earrings on top of the
walk-variants working copy.

Run under Blender 4.5.16 LTS:
  wechat-blender -b --factory-startup --python-exit-code 1 \
    --python build_audrey.py -- <work_dir> <inputs_dir> <textures_dir>
"""
import bpy
import bmesh
import json
import math
import os
import random
import sys
from collections import Counter
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
WORK = argv[0] if len(argv) > 0 else "/root/wechat-modeling/audery-remake/work"
INP  = argv[1] if len(argv) > 1 else "/root/wechat-modeling/audery-remake/inputs"
TEX  = argv[2] if len(argv) > 2 else "/root/wechat-modeling/audery-remake/textures"
SCAN = os.path.join(INP, "scan")
os.makedirs(WORK, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=os.path.join(INP, "walk.blend"))
scene = bpy.context.scene
rig = bpy.data.objects["AudreyHall_Rig"]
body_obj = bpy.data.objects["AudreyHall_V3_SkinnedMesh"]
umb_obj = bpy.data.objects["Umbrella_Open"]

rig.data.pose_position = 'REST'
bpy.context.view_layer.update()

# ------------------------------------------------------------------
# 1. SEPARATE OLD HEAD/HAIR vs PRESERVED ACCESSORIES vs BODY
# ------------------------------------------------------------------
me = body_obj.data
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
visited = set(); del_verts = set()
acc_groups = {"rose_ribbon": set(), "earrings": set(), "back_pearls": set()}

for v in bm.verts:
    if v.index in visited:
        continue
    stack = [v]; visited.add(v.index)
    comp_v = []; f_mats = Counter()
    while stack:
        cur = stack.pop(); comp_v.append(cur.index)
        for f in cur.link_faces:
            mname = me.materials[f.material_index].name if f.material_index < len(me.materials) and me.materials[f.material_index] else "NONE"
            f_mats[mname] += 1
        for e in cur.link_edges:
            o = e.other_vert(cur)
            if o.index not in visited:
                visited.add(o.index); stack.append(o)
    pts = [me.vertices[i].co for i in comp_v]
    min_z = min(p.z for p in pts); max_z = max(p.z for p in pts)
    cx = sum(p.x for p in pts)/len(pts); cy = sum(p.y for p in pts)/len(pts); cz = sum(p.z for p in pts)/len(pts)
    pm = f_mats.most_common(1)[0][0] if f_mats else "NONE"
    vg_c = Counter()
    for i in comp_v[:100]:
        if me.vertices[i].groups:
            bg = max(me.vertices[i].groups, key=lambda g: g.weight)
            vg_c[body_obj.vertex_groups[bg.group].name] += 1
    top_vg = vg_c.most_common(1)[0][0] if vg_c else ""

    if pm in ("Honey blonde silk strands", "Eye whites", "V2 soft golden brown eyebrows"):
        del_verts.update(comp_v)
    elif pm == "Porcelain warm skin" and max_z > 1.342:
        del_verts.update(comp_v)
    elif pm == "Jade green gemstones" and min_z > 1.47:
        del_verts.update(comp_v)
    elif pm == "Lashes and dark leather" and min_z > 1.46:
        del_verts.update(comp_v)
    elif pm == "Pearl and white rose" and top_vg in ("eye.L", "eye.R"):
        del_verts.update(comp_v)
    elif max_z > 1.42 and pm in (
        "V2 layered ivory rose petals", "V2 satin green rose leaves",
        "V2 delicate ivory silk and lace", "V2 emerald satin ribbons",
        "Pearl and white rose", "Jade green gemstones",
    ):
        if (pm == "Jade green gemstones" and 1.42 <= cz <= 1.455 and abs(cx) > 0.055) or \
           (pm == "Pearl and white rose" and 1.45 <= cz <= 1.465 and abs(cx) > 0.062 and -0.045 < cy < -0.020):
            acc_groups["earrings"].update(comp_v)
        elif pm == "Pearl and white rose" and cy > -0.020 and cz > 1.50:
            acc_groups["back_pearls"].update(comp_v)
        else:
            acc_groups["rose_ribbon"].update(comp_v)

all_acc = acc_groups["rose_ribbon"] | acc_groups["earrings"] | acc_groups["back_pearls"]
acc_objs = {}
for gname, vset in acc_groups.items():
    o = body_obj.copy(); o.data = body_obj.data.copy()
    o.name = f"Audrey_Acc_{gname}"
    scene.collection.objects.link(o)
    bma = bmesh.new(); bma.from_mesh(o.data); bma.verts.ensure_lookup_table()
    bmesh.ops.delete(bma, geom=[v for v in bma.verts if v.index not in vset], context='VERTS')
    bma.to_mesh(o.data); bma.free(); o.data.update()
    acc_objs[gname] = o

bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v.index in del_verts or v.index in all_acc)], context='VERTS')
bm.to_mesh(me); bm.free(); me.update()

# ------------------------------------------------------------------
# 2. IMPORT & SCULPT OFFICIAL AUDREY FACE (3d-65p5s.png V-OVAL, DAINTY LIPS, CLEAR SERENE SMILE!)
# ------------------------------------------------------------------
def import_obj(fname, new_name):
    bpy.ops.wm.obj_import(filepath=os.path.join(SCAN, fname))
    o = bpy.context.selected_objects[0]; o.name = new_name
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o

head_obj   = import_obj("Head.obj", "Audrey_Head_New")
fem_avg_obj = import_obj("Female_Average_Head.obj", "_Temp_Fem_Avg_Head")
eye_l_obj  = import_obj("Realtime Eyeball Left.obj", "Audrey_Eye_L")
eye_r_obj  = import_obj("Realtime Eyeball Right.obj", "Audrey_Eye_R")
wet_obj    = import_obj("Eye Wet.obj", "Audrey_EyeWet")
raw_lashes = import_obj("Lashes.obj", "_Temp_Raw_Lashes")

# ------------------------------------------------------------------
# 2A. EXACT SAME-TOPOLOGY MOUTH GRAFT FROM 3D SCAN STORE FEMALE AVERAGE HEAD
#     (12,466 verts, 12,410 quads, identical vertex order & UV map, max_uv_diff=0.0)
# ------------------------------------------------------------------
assert len(head_obj.data.vertices) == len(fem_avg_obj.data.vertices), "Topology mismatch with Female_Average_Head.obj"

# Extract per-vertex UV in 2048x2048 pixel space (top-left origin)
v_uv_px = {}
uv_layer = head_obj.data.uv_layers.active.data
for poly in head_obj.data.polygons:
    for li in poly.loop_indices:
        vi = head_obj.data.loops[li].vertex_index
        uv = uv_layer[li].uv
        v_uv_px[vi] = (uv.x * 2048.0, (1.0 - uv.y) * 2048.0)

def smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)

# Optimal isotropic similarity alignment of Female_Average_Head perioral ring -> Head.obj perioral ring
def is_mouth_bag_vert(co, px, py):
    return (px > 1550.0 and py < 320.0 and co.y < -0.050 and 0.200 < co.z < 0.270 and abs(co.x) < 0.055)

ring_idx = []
for i, v in enumerate(head_obj.data.vertices):
    px, py = v_uv_px.get(i, (0.0, 0.0))
    if is_mouth_bag_vert(v.co, px, py):
        continue
    if v.co.y > -0.050 or v.co.z > 0.285 or v.co.z < 0.185:
        continue
    r_uv = math.hypot((px - 1024.0) / 115.0, (py - 1080.0) / 48.0)
    if 1.05 <= r_uv <= 1.55:
        ring_idx.append(i)

c_scan = sum((head_obj.data.vertices[i].co for i in ring_idx), Vector()) / len(ring_idx)
c_fem  = sum((fem_avg_obj.data.vertices[i].co for i in ring_idx), Vector()) / len(ring_idx)
num_s = sum((fem_avg_obj.data.vertices[i].co - c_fem).dot(head_obj.data.vertices[i].co - c_scan) for i in ring_idx)
den_s = sum((fem_avg_obj.data.vertices[i].co - c_fem).length_squared for i in ring_idx)
fem_scale = num_s / max(den_s, 1e-12)
print(f"Female_Average_Head perioral alignment: ring={len(ring_idx)} verts, scale={fem_scale:.5f}")

# Blend pure Female_Average_Head closed lips + mouth bag into Head.obj with C1 UV-ring feathering
# Strictly gated to anterior mouth zone in 3D space so back-of-head / crown vertices are 100% untouched!
for i, v in enumerate(head_obj.data.vertices):
    px, py = v_uv_px.get(i, (0.0, 0.0))
    if is_mouth_bag_vert(v.co, px, py):
        w_fem = 1.0
    elif v.co.y < -0.050 and 0.185 < v.co.z < 0.285 and abs(v.co.x) < 0.075:
        r_uv = math.hypot((px - 1024.0) / 122.0, (py - 1080.0) / 50.0)
        w_fem = 1.0 - smoothstep(1.02, 1.80, r_uv)
    else:
        w_fem = 0.0
    if w_fem > 0.0:
        p_fem_aligned = (fem_avg_obj.data.vertices[i].co - c_fem) * fem_scale + c_scan
        v.co = v.co.lerp(p_fem_aligned, w_fem)

head_obj.data.update()
bpy.data.objects.remove(fem_avg_obj, do_unlink=True)

el_c = sum((v.co for v in eye_l_obj.data.vertices), Vector()) / len(eye_l_obj.data.vertices)
er_c = sum((v.co for v in eye_r_obj.data.vertices), Vector()) / len(eye_r_obj.data.vertices)
eye_mid_scan = (el_c + er_c) * 0.5
eye_r_rad = (max(v.co.x for v in eye_l_obj.data.vertices) - min(v.co.x for v in eye_l_obj.data.vertices)) * 0.5

# Measured grafted closed-mouth center in scan space (seam Z ≈ 0.2365, front Y ≈ -0.1380)
z_seam = 0.2365
y_lip  = -0.1380

def gauss3(p, center, rx, ry, rz):
    dx = (p.x - center[0]) / rx; dy = (p.y - center[1]) / ry; dz = (p.z - center[2]) / rz
    d2 = dx*dx + dy*dy + dz*dz
    return math.exp(-d2) if d2 < 14.0 else 0.0

def sculpt_point(p):
    dp = Vector((0.0, 0.0, 0.0))

    # A. ROUNDER, SOFTER YOUTHFUL OVAL FACE + PLUMPER CHEEKS (脸型更圆润 + 脸腮更饱满)
    w_front = 1.0 / (1.0 + math.exp((p.y + 0.048) / 0.018))
    w_jaw = math.exp(-((p.z - 0.224) / 0.038) ** 2) * w_front
    dp.x += -p.x * 0.055 * w_jaw
    dp.z += 0.0014 * w_jaw * min(1.0, abs(p.x) / 0.045)

    w_chin = gauss3(p, (0.0, -0.112, 0.194), 0.044, 0.046, 0.028)
    dp.z += 0.0046 * w_chin
    dp.x += -p.x * 0.055 * w_chin
    dp.y -= 0.0008 * w_chin

    # Softly round outer cheeks & plump buccal/apple cheeks (脸腮鼓一些)
    w_cheek_side = gauss3(p, (math.copysign(0.062, p.x), -0.088, 0.256), 0.028, 0.038, 0.034)
    dp.x += p.x * 0.035 * w_cheek_side

    for sx in (-1.0, 1.0):
        # Upper apple cheeks (自然柔和苹果肌，四分之三视角不过度外突)
        w_apple = gauss3(p, (sx * 0.036, -0.114, 0.267), 0.025, 0.025, 0.020)
        dp.y -= 0.0024 * w_apple
        dp.x += sx * 0.0018 * w_apple
        dp.z += 0.0010 * w_apple

        # Lower cheek / buccal fullness (脸腮圆润鼓一些，柔和幼态轮廓)
        w_buccal = gauss3(p, (sx * 0.044, -0.100, 0.238), 0.026, 0.028, 0.024)
        dp.x += sx * 0.0052 * w_buccal
        dp.y -= 0.0032 * w_buccal

    # B. OFFICIAL DELICATE ARISTOCRATIC NOSE
    w_alae = gauss3(p, (0.0, -0.132, 0.268), 0.024, 0.024, 0.016)
    dp.x += -p.x * 0.195 * w_alae
    w_ntip = gauss3(p, (0.0, -0.147, 0.270), 0.015, 0.017, 0.013)
    dp.z += 0.0024 * w_ntip
    dp.y += 0.0020 * w_ntip
    w_bridge = gauss3(p, (0.0, -0.136, 0.285), 0.014, 0.018, 0.016)
    dp.x += -p.x * 0.14 * w_bridge

    # C. LUMINOUS, SLIGHTLY LARGER ALMOND EYES & GRACEFUL LOWER-SET NOBLE BROWS
    for sx, ec in ((1.0, el_c), (-1.0, er_c)):
        w_ulid = gauss3(p, (ec.x, ec.y - 0.015, ec.z + 0.0068), 0.013, 0.014, 0.0060)
        dp.z += 0.00030 * w_ulid
        dp.y -= 0.00040 * w_ulid
        w_uout = gauss3(p, (ec.x + sx * 0.012, ec.y - 0.012, ec.z + 0.0045), 0.011, 0.012, 0.0065)
        dp.z += 0.00140 * w_uout
        dp.x += sx * 0.0014 * w_uout
        w_llid = gauss3(p, (ec.x, ec.y - 0.015, ec.z - 0.0065), 0.012, 0.014, 0.0055)
        dp.z -= 0.00055 * w_llid
        w_brow = gauss3(p, (ec.x + sx * 0.006, ec.y - 0.022, ec.z + 0.020), 0.022, 0.018, 0.010)
        dp.z -= 0.0012 * w_brow

    # D. ANATOMICAL SERENE ARISTOCRATIC SMILE ON CLOSED FEMALE AVERAGE HEAD LIPS
    #    Preserve the grafted mesh's full Cupid's bow, philtrum, lower lip pillow & tight seal!
    #    1. Gentle petite mouth refinement (-7% width only -> graceful ~49.5mm width, zero pinching)
    w_lip_w = gauss3(p, (0.0, y_lip + 0.006, z_seam), 0.038, 0.028, 0.020)
    dp.x += -p.x * 0.075 * w_lip_w

    #    2. Subtle Cupid's bow definition & soft central lower-lip pillow fullness
    for sx in (-1.0, 1.0):
        w_bow = gauss3(p, (sx * 0.0058, y_lip - 0.0005, z_seam + 0.0085), 0.0055, 0.0070, 0.0042)
        dp.z += 0.00045 * w_bow
        dp.y -= 0.00055 * w_bow
    w_lo_pillow = gauss3(p, (0.0, y_lip + 0.001, z_seam - 0.0055), 0.0135, 0.010, 0.0055)
    dp.y -= 0.00065 * w_lo_pillow

    #    3. Coordinated zygomaticus serene smile:
    #       Upper & lower lips move TOGETHER smoothly upward & backward along the curved dental arch,
    #       peaking smoothly at/outside the mouth corners (|x| ~ 0.0265) -> ZERO kink, ZERO pinch, ZERO seam gap!
    ax = abs(p.x)
    s_lat = smoothstep(0.004, 0.027, ax) * math.exp(-((max(0.0, ax - 0.027)) / 0.020) ** 2)
    s_yz  = math.exp(-((p.z - z_seam) / 0.021) ** 2) * math.exp(-((p.y - (y_lip + 0.010)) / 0.028) ** 2)
    w_smile = s_lat * s_yz
    dp.z += 0.0039 * w_smile
    dp.y += 0.0030 * w_smile
    dp.x += math.copysign(0.0010, p.x) * w_smile

    #    4. Subtle warm cheek-pad response to the serene smile
    for sx in (-1.0, 1.0):
        w_sm_chk = gauss3(p, (sx * 0.034, y_lip + 0.018, z_seam + 0.015), 0.025, 0.026, 0.020)
        dp.z += 0.0015 * w_sm_chk
        dp.y -= 0.0011 * w_sm_chk

    return p + dp

for v in head_obj.data.vertices: v.co = sculpt_point(v.co)
for v in wet_obj.data.vertices:  v.co = sculpt_point(v.co)

# Ultra-gentle seal ONLY on the deep inner mouth contact strip (preserves exterior lip anatomy 100%)
for i, v in enumerate(head_obj.data.vertices):
    px, py = v_uv_px.get(i, (0.0, 0.0))
    if 925.0 <= px <= 1123.0 and 1074.0 <= py <= 1091.0 and -0.1362 < v.co.y < -0.080 and 0.220 < v.co.z < 0.255:
        u_s = (px - 1024.0) / 100.0
        wx = max(0.0, 1.0 - (u_s * u_s))
        z_local = z_seam + 0.0004 + 0.0033 * smoothstep(0.004, 0.026, abs(v.co.x))
        alpha_seal = 0.62 * wx * math.exp(-((py - 1082.0) / 6.0) ** 2)
        v.co.z = v.co.z * (1.0 - alpha_seal) + z_local * alpha_seal

for eo, ec in ((eye_l_obj, el_c), (eye_r_obj, er_c)):
    for v in eo.data.vertices:
        v.co = ec + (v.co - ec) * 1.05
    eo.data.update()
eye_r_rad_scaled = eye_r_rad * 1.05

for v in head_obj.data.vertices:
    for ec in (el_c, er_c):
        d = v.co - ec
        if d.y < -0.005 and d.length < (eye_r_rad_scaled + 0.0011):
            v.co = ec + d.normalized() * (eye_r_rad_scaled + 0.0012)

head_obj.data.update(); wet_obj.data.update()

# Extract lash curves from Lashes.obj
bm_rl = bmesh.new(); bm_rl.from_mesh(raw_lashes.data); bm_rl.verts.ensure_lookup_table()
seen_rl = set(); lash_roots = []
for v in bm_rl.verts:
    if v.index in seen_rl: continue
    st = [v]; seen_rl.add(v.index); comp = []
    while st:
        c = st.pop(); comp.append(c)
        for e in c.link_edges:
            o = e.other_vert(c)
            if o.index not in seen_rl: seen_rl.add(o.index); st.append(o)
    if len(comp) >= 3:
        lash_roots.append((max(comp, key=lambda x: x.co.y).co.copy(), min(comp, key=lambda x: x.co.y).co.copy()))
bm_rl.free(); bpy.data.objects.remove(raw_lashes, do_unlink=True)

def build_smooth_lid_curves(roots, is_left):
    side = [sculpt_point(r) for r, _ in roots if (r.x > 0 if is_left else r.x < 0)]
    side.sort(key=(lambda p: p.x) if is_left else (lambda p: -p.x))
    x0, x1 = side[0].x, side[-1].x
    up_curve, lo_curve = [], []
    for i in range(18):
        xa = x0 + (x1 - x0) * (i / 18); xb = x0 + (x1 - x0) * ((i + 1) / 18)
        lo_x, hi_x = min(xa, xb), max(xa, xb)
        grp = [p for p in side if lo_x - 0.0008 <= p.x <= hi_x + 0.0008]
        if not grp: continue
        z_lo, z_hi = min(p.z for p in grp), max(p.z for p in grp); z_mid = (z_lo + z_hi) * 0.5
        if z_hi - z_lo > 0.0018:
            ug = [p for p in grp if p.z >= z_mid]; lg = [p for p in grp if p.z < z_mid]
            if ug: up_curve.append(sum(ug, Vector()) / len(ug))
            if lg: lo_curve.append(sum(lg, Vector()) / len(lg))
        else:
            avg = sum(grp, Vector()) / len(grp); up_curve.append(avg); lo_curve.append(avg)
    for c in (up_curve, lo_curve):
        for _ in range(2):
            if len(c) >= 4:
                c[:] = [c[0]] + [c[k-1]*0.25 + c[k]*0.5 + c[k+1]*0.25 for k in range(1, len(c)-1)] + [c[-1]]
    return up_curve, lo_curve

ul_l_s, ll_l_s = build_smooth_lid_curves(lash_roots, True)
ul_r_s, ll_r_s = build_smooth_lid_curves(lash_roots, False)

# Align to walk.blend body
target_eye_l = rig.data.bones["eye.L"].head_local.copy()
target_eye_r = rig.data.bones["eye.R"].head_local.copy()
target_eye_mid = (target_eye_l + target_eye_r) * 0.5
scale_factor = ((target_eye_l - target_eye_r).length / (el_c - er_c).length) * 0.985
target_center = Vector((0.0, target_eye_mid.y + 0.004, target_eye_mid.z + 0.004))

def to_world_pt(pt): return (pt - eye_mid_scan) * scale_factor + target_center
for o in (head_obj, eye_l_obj, eye_r_obj, wet_obj):
    for v in o.data.vertices: v.co = to_world_pt(v.co)
    o.data.update()

ul_l = [to_world_pt(p) for p in ul_l_s]; ll_l = [to_world_pt(p) for p in ll_l_s]
ul_r = [to_world_pt(p) for p in ul_r_s]; ll_r = [to_world_pt(p) for p in ll_r_s]

# ------------------------------------------------------------------
# 3. SPOTLESS NECK-TO-CHEST FIT (ZERO BLACK SLITS, ZERO SAWTOOTH!)
# ------------------------------------------------------------------
bm_h = bmesh.new(); bm_h.from_mesh(head_obj.data); bm_h.verts.ensure_lookup_table()
bmesh.ops.delete(bm_h, geom=[v for v in bm_h.verts if v.co.z < 1.324], context='VERTS')
neck_center_y = -0.025
for v in bm_h.verts:
    if v.co.z < 1.396:
        t = smoothstep(1.396, 1.338, v.co.z)
        dx = v.co.x; dy = v.co.y - neck_center_y
        v.co.x = dx * (1.0 - 0.06 * t)
        v.co.y = neck_center_y + dy * (1.0 - 0.06 * t) - 0.004 * t
        if v.co.z < 1.344:
            # Gentle base flare seated smoothly behind the body chest skin (zero poke-through, zero gap)
            tb = smoothstep(1.344, 1.324, v.co.z)
            v.co.x *= (1.0 + 0.12 * tb)
            v.co.y = neck_center_y + (v.co.y - neck_center_y) * (1.0 + 0.10 * tb)
            v.co.z -= 0.004 * tb
bm_h.normal_update(); bm_h.to_mesh(head_obj.data); bm_h.free(); head_obj.data.update()

bm_hb = bmesh.new(); bm_hb.from_mesh(head_obj.data)
head_bvh = BVHTree.FromBMesh(bm_hb); bm_hb.free()

skin_slot_idx = next((i for i, s in enumerate(body_obj.material_slots) if s.material and s.material.name == "Porcelain warm skin"), -1)
bm_body = bmesh.new(); bm_body.from_mesh(body_obj.data); bm_body.verts.ensure_lookup_table()
for v in bm_body.verts:
    # ONLY nudge the tight inner neck-hole boundary loop (NEVER drag outer collarbone verts -> zero black slits!)
    if v.is_boundary and v.co.z >= 1.334 and abs(v.co.x) < 0.052 and -0.072 < v.co.y < 0.042:
        if any(f.material_index == skin_slot_idx for f in v.link_faces):
            loc, norm, idx, dist = head_bvh.find_nearest(v.co)
            if loc is not None and dist < 0.018:
                v.co = v.co.lerp(loc - norm.normalized() * 0.0003, 0.85)
bm_body.normal_update(); bm_body.to_mesh(body_obj.data); bm_body.free(); body_obj.data.update()

for o in (head_obj, eye_l_obj, eye_r_obj, wet_obj):
    for poly in o.data.polygons: poly.use_smooth = True

el_w = sum((v.co for v in eye_l_obj.data.vertices), Vector()) / len(eye_l_obj.data.vertices)
er_w = sum((v.co for v in eye_r_obj.data.vertices), Vector()) / len(eye_r_obj.data.vertices)
head_center = Vector((0.0, -0.036, 1.505))

def snap_curve(pts):
    out = []
    for p in pts:
        loc, norm, idx, dist = head_bvh.find_nearest(p)
        out.append((loc + Vector((0, 0.0002, 0))) if (loc is not None and dist < 0.006) else p)
    return out

ul_l = snap_curve(ul_l); ll_l = snap_curve(ll_l)
ul_r = snap_curve(ul_r); ll_r = snap_curve(ll_r)

def build_lash_mesh(name, curves_spec):
    me_l = bpy.data.meshes.new(name); obj_l = bpy.data.objects.new(name, me_l)
    scene.collection.objects.link(obj_l)
    bm = bmesh.new(); uv_lay = bm.loops.layers.uv.new("UVMap")
    for pts, is_upper, is_left in curves_spec:
        if len(pts) < 4: continue
        n = len(pts); sx = 1.0 if is_left else -1.0
        layers = [(0.0, 1.12, 0.65), (0.0003, 0.94, 0.45), (-0.0002, 0.78, 0.25)] if is_upper else [(0.0, 1.0, -0.40)]
        for z_off, len_mul, curl_z in layers:
            rows = []
            for t_row in (0.0, 0.33, 0.67, 1.0):
                row_v = []
                for i, p in enumerate(pts):
                    u = i / (n - 1)
                    if is_upper:
                        L = 0.0076 * len_mul * (0.44 + 0.72 * math.sin(u * math.pi * 0.80) + 0.16 * u)
                        out_x = sx * L * 0.24 * (u - 0.20) * (t_row ** 1.2)
                        fwd_y = -L * (0.84 * t_row - 0.20 * t_row * t_row)
                        up_z  = L * (-0.06 * t_row + curl_z * (t_row ** 1.75)) + z_off
                        base  = Vector((0.0, 0.0006, -0.0005))
                    else:
                        L = 0.0022 * (0.30 + 0.70 * math.sin(u * math.pi))
                        out_x = sx * L * 0.16 * (u - 0.3) * t_row
                        fwd_y = -L * 0.75 * t_row
                        up_z  = L * curl_z * (t_row ** 1.4)
                        base  = Vector((0.0, 0.0005, 0.0002))
                    row_v.append(bm.verts.new(p + base + Vector((out_x, fwd_y, up_z))))
                rows.append((t_row, row_v))
            for r in range(len(rows) - 1):
                t0, rv0 = rows[r]; t1, rv1 = rows[r + 1]
                for i in range(n - 1):
                    u0 = i / (n - 1); u1 = (i + 1) / (n - 1)
                    try:
                        f = bm.faces.new((rv0[i], rv0[i+1], rv1[i+1], rv1[i])); f.smooth = True
                        for loop, uv in zip(f.loops, [(u0, t0), (u1, t0), (u1, t1), (u0, t1)]): loop[uv_lay].uv = uv
                    except ValueError: pass
    bm.normal_update(); bm.to_mesh(me_l); bm.free(); me_l.update()
    return obj_l

lashes_obj = build_lash_mesh("Audrey_Lashes", [(ul_l, True, True), (ll_l, False, True), (ul_r, True, False), (ll_r, False, False)])

def build_brow_mesh(name, bvh):
    me_b = bpy.data.meshes.new(name); obj_b = bpy.data.objects.new(name, me_b)
    scene.collection.objects.link(obj_b)
    bm = bmesh.new(); uv_lay = bm.loops.layers.uv.new("UVMap")
    for is_left in (True, False):
        sx = 1.0 if is_left else -1.0; ec = el_w if is_left else er_w
        Nu, Nv = 16, 4; grid = []
        for iv in range(Nv):
            v_frac = iv / (Nv - 1); row = []
            for iu in range(Nu):
                u = iu / (Nu - 1)
                x = sx * (0.0095 + 0.0415 * u)
                arch = 0.0036 * math.sin(u * math.pi * 0.92) + 0.0012 * math.sin(u * math.pi * 0.5)
                half_h = 0.0032 * (1.0 - 0.55 * (u ** 1.3))
                z = ec.z + 0.0136 + arch + (v_frac - 0.5) * 2.0 * half_h
                hit, norm, idx, dist = bvh.ray_cast(Vector((x, ec.y - 0.08, z)), Vector((0, 1, 0)), 0.15)
                co = (hit + norm.normalized() * 0.00055) if hit is not None else Vector((x, ec.y - 0.025, z))
                row.append(bm.verts.new(co))
            grid.append((v_frac, row))
        for iv in range(Nv - 1):
            v0, r0 = grid[iv]; v1, r1 = grid[iv + 1]
            for iu in range(Nu - 1):
                u0 = iu / (Nu - 1); u1 = (iu + 1) / (Nu - 1)
                f = bm.faces.new((r0[iu], r0[iu+1], r1[iu+1], r1[iu])); f.smooth = True
                for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]): loop[uv_lay].uv = uv
    bm.normal_update(); bm.to_mesh(me_b); bm.free(); me_b.update()
    return obj_b

brows_obj = build_brow_mesh("Audrey_Brows", head_bvh)

# ------------------------------------------------------------------
# 4. FULL, VOLUMINOUS OFFICIAL AUDREY GOLDEN HAIR (ZERO CENTER FOREHEAD GAP!)
# ------------------------------------------------------------------
def skull_surface(direction, offset=0.003):
    d = direction.normalized()
    origin = head_center + d * 0.25
    hit, norm, idx, dist = head_bvh.ray_cast(origin, -d, 0.26)
    if hit is not None:
        return hit + norm.normalized() * offset, norm.normalized()
    return head_center + d * (0.088 + offset), d

def add_hair_ribbon(bm, uv_lay, pts, widths, normals, u_range, arch=0.0038, cross_segs=3):
    n = len(pts)
    if n < 2: return
    u0, u1 = u_range
    grid = []
    for i in range(n):
        p = pts[i]
        if i == 0: tang = (pts[1] - pts[0]).normalized()
        elif i == n - 1: tang = (pts[-1] - pts[-2]).normalized()
        else: tang = (pts[i+1] - pts[i-1]).normalized()
        nrm = normals[i].normalized()
        side = tang.cross(nrm)
        if side.length < 1e-5: side = tang.cross(Vector((0, 0, 1)))
        side.normalize(); nrm = side.cross(tang).normalized()
        hw = widths[i]; v_coord = 1.0 - (i / (n - 1))
        row = []
        for j in range(cross_segs + 1):
            s = (j / cross_segs) * 2.0 - 1.0
            row.append(bm.verts.new(p + side * (s * hw) + nrm * (arch * (1.0 - s * s))))
        grid.append((v_coord, row))
    for i in range(n - 1):
        v0, r0 = grid[i]; v1, r1 = grid[i + 1]
        for j in range(cross_segs):
            ua = u0 + (u1 - u0) * (j / cross_segs); ub = u0 + (u1 - u0) * ((j + 1) / cross_segs)
            try:
                f = bm.faces.new((r0[j], r0[j+1], r1[j+1], r1[j])); f.smooth = True
                for loop, uv in zip(f.loops, [(ua, v0), (ub, v0), (ub, v1), (ua, v1)]): loop[uv_lay].uv = uv
            except ValueError: pass

scalp_me = bpy.data.meshes.new("Audrey_Hair_Scalp_Mesh")
scalp_obj = bpy.data.objects.new("Audrey_Hair_Scalp", scalp_me)
scene.collection.objects.link(scalp_obj)
bm_sc = bmesh.new(); bm_sc.from_mesh(head_obj.data); bm_sc.verts.ensure_lookup_table(); bm_sc.faces.ensure_lookup_table()
def in_hairline(p):
    if p.y < -0.088: return p.z >= 1.564 - 0.025 * min(1.0, (abs(p.x) / 0.062) ** 2)
    if p.y < -0.045: return p.z >= 1.545 - 0.040 * min(1.0, (abs(p.x) / 0.068) ** 2)
    if p.y < -0.005: return p.z >= 1.495 - 0.032 * ((p.y + 0.045) / 0.040)
    return p.z >= 1.430
bmesh.ops.delete(bm_sc, geom=[f for f in bm_sc.faces if not in_hairline(f.calc_center_median())], context='FACES')
bmesh.ops.delete(bm_sc, geom=[v for v in bm_sc.verts if not v.link_faces], context='VERTS')
bm_sc.normal_update()
uv_sc = bm_sc.loops.layers.uv.verify()
for v in bm_sc.verts:
    loft = 0.0015 if v.co.z > 1.568 else (0.0028 if v.co.z > 1.55 else 0.0022)
    if v.is_boundary: loft = -0.0005
    v.co += v.normal * loft
for f in bm_sc.faces:
    f.smooth = True
    for loop in f.loops:
        co = loop.vert.co
        loop[uv_sc].uv = (0.5 + max(-0.48, min(0.48, co.x / 0.18)), max(0.02, min(0.98, (co.y + 0.13) / 0.24)))
bm_sc.normal_update(); bm_sc.to_mesh(scalp_me); bm_sc.free(); scalp_me.update()

rng = random.Random(134909)
hair_me = bpy.data.meshes.new("Audrey_Hair_Cards_Mesh")
hair_obj = bpy.data.objects.new("Audrey_Hair_Cards", hair_me)
scene.collection.objects.link(hair_obj)
bm_hair = bmesh.new(); uv_hair = bm_hair.loops.layers.uv.new("UVMap")

def smooth_back_y(x, y, z):
    s_down = smoothstep(1.50, 1.22, z)
    sleeve_bump = 0.026 * math.exp(-((abs(x) - 0.135) / 0.075) ** 2) * math.exp(-((z - 1.25) / 0.12) ** 2)
    target_y = 0.025 + 0.074 * s_down + sleeve_bump
    if y < target_y + 0.025:
        blend = smoothstep(1.50, 1.34, z)
        y = y * (1.0 - blend) + max(y, target_y) * blend
    return y

# 2A. LUSH FLUFFY VOLUMINOUS CROWN LAYER
for side_s in (-1.0, 1.0):
    for i in range(22):
        frac = i / 21.0
        y_root = -0.106 + 0.160 * frac
        pts, nrms, wds = [], [], []
        for k in range(14):
            t = k / 13.0
            ang = math.radians(0.5 + t * (78.0 + 8.0 * frac))
            y_k = y_root + (0.056 - y_root) * (t ** 1.15) * (0.52 + 0.42 * frac)
            d_k = Vector((side_s * math.sin(ang), (y_k - head_center.y) / 0.092, math.cos(ang) - 0.14 * (t ** 1.3)))
            loft = 0.0040 + 0.0115 * math.sin(t * math.pi * 0.88) + 0.003 * t
            pk, nk = skull_surface(d_k, offset=loft)
            pts.append(pk); nrms.append(nk)
            wds.append(0.0185 * (0.76 + 0.34 * math.sin(t * math.pi)))
        add_hair_ribbon(bm_hair, uv_hair, pts, wds, nrms, (0.01, 0.27) if (i % 2 == 0) else (0.29, 0.53), arch=0.0034, cross_segs=3)

# 2A-Back. SMOOTH BACK CROWN VEIL (CLOSES DARK ARCH SHADOW ABOVE CROWN BRAID!)
for i in range(18):
    frac = (i + 0.5) / 18.0
    az = math.radians(-68.0 + 136.0 * frac)
    pts, nrms, wds = [], [], []
    for k in range(12):
        t = k / 11.0
        # Flow from top crown part smoothly down behind the crown braid to z ~ 1.455
        ang_el = math.radians(8.0 + t * 84.0)
        d_k = Vector((math.sin(az) * math.sin(ang_el), math.cos(az) * math.sin(ang_el), math.cos(ang_el)))
        loft = 0.006 + 0.0085 * math.sin(t * math.pi * 0.85)
        pk, nk = skull_surface(d_k, offset=loft)
        pts.append(pk); nrms.append(nk)
        wds.append(0.020 * (0.75 + 0.35 * math.sin(t * math.pi * 0.8)))
    add_hair_ribbon(bm_hair, uv_hair, pts, wds, nrms, (0.01, 0.27) if (i % 2 == 0) else (0.29, 0.53), arch=0.0032, cross_segs=3)

# 2B. FULL CENTER-PARTED CURTAIN BANGS & FOREHEAD FRINGE (CLOSING THE EMPTY MIDDLE COMPLETELY!)
for side_s in (-1.0, 1.0):
    # Tier B1: CENTER FOREHEAD ARCHING BANGS (6 lush overlapping wisps/side closing the bare forehead triangle!)
    for b in range(6):
        bf = b / 5.0
        d_r = Vector((side_s * (0.0005 + 0.008 * bf), -0.105 + 0.008 * bf - head_center.y, 0.084 - 0.006 * bf))
        p0, _ = skull_surface(d_r, offset=0.0055 + 0.004 * bf)
        pts, nrms, wds = [], [], []
        end_z = 1.510 - 0.024 * bf + rng.uniform(-0.003, 0.003)
        end_x = side_s * (0.014 + 0.036 * bf)
        end_y = -0.125 + 0.018 * bf
        for k in range(13):
            t = k / 12.0
            x = p0.x + (end_x - p0.x) * (t ** 1.15) + side_s * 0.005 * math.sin(t * math.pi * 1.2)
            y = p0.y + (end_y - p0.y) * (t ** 0.90) - 0.014 * math.sin(t * math.pi * 0.75)
            z = p0.z + (end_z - p0.z) * (t ** 1.22) + 0.008 * math.sin(t * math.pi * 0.55)
            pk = Vector((x, y, z))
            loc, norm, idx, dist = head_bvh.find_nearest(pk)
            if loc is not None and (pk - head_center).length < (loc - head_center).length + 0.0048:
                pk = loc + norm.normalized() * 0.0056
            pts.append(pk); nrms.append(Vector((side_s * 0.28, -0.94, 0.18)).normalized())
            wds.append((0.0145 + 0.003 * bf) * (0.88 + 0.22 * math.sin(t * math.pi * 0.8)) * (1.0 - 0.62 * (t ** 1.8)))
        add_hair_ribbon(bm_hair, uv_hair, pts, wds, nrms, (0.29, 0.53) if b >= 2 else (0.55, 0.77), arch=0.0030, cross_segs=3)

    # Tier B2: FLUFFY VOLUMINOUS OUTER CURTAIN BANGS & CHEEKBONE SWEEPS (8/side)
    for b in range(8):
        bf = b / 7.0
        d_r = Vector((side_s * (0.002 + 0.022 * bf), -0.102 + 0.024 * bf - head_center.y, 0.082 - 0.012 * bf))
        p0, _ = skull_surface(d_r, offset=0.0065 + 0.005 * bf)
        pts, nrms, wds = [], [], []
        end_z = 1.482 - 0.095 * (bf ** 1.05) + rng.uniform(-0.005, 0.005)
        end_x = side_s * (0.046 + 0.040 * bf)
        end_y = -0.114 + 0.058 * bf
        for k in range(15):
            t = k / 14.0
            x = p0.x + (end_x - p0.x) * (t ** 0.75) + side_s * 0.013 * math.sin(t * math.pi * 1.15)
            y = p0.y + (end_y - p0.y) * (t ** 1.05) - 0.013 * math.sin(t * math.pi * 0.78) + 0.005 * math.sin(t * math.pi * 2.1)
            z = p0.z + (end_z - p0.z) * (t ** 1.16) + 0.009 * math.sin(t * math.pi * 0.50)
            pk = Vector((x, y, z))
            loc, norm, idx, dist = head_bvh.find_nearest(pk)
            if loc is not None and (pk - head_center).length < (loc - head_center).length + 0.0055:
                pk = loc + norm.normalized() * 0.0065
            pts.append(pk); nrms.append(Vector((side_s * 0.52, -0.84, 0.16)).normalized())
            wds.append((0.0155 + 0.0040 * bf) * (0.86 + 0.24 * math.sin(t * math.pi)) * (1.0 - 0.58 * (t ** 2.0)))
        add_hair_ribbon(bm_hair, uv_hair, pts, wds, nrms, (0.01, 0.27) if (b >= 3 and b % 2 == 0) else (0.29, 0.53), arch=0.0034, cross_segs=3)

    # Tier B3: 2 delicate wispy center forehead strands
    for mw in range(2):
        d_r = Vector((side_s * (0.002 + 0.006 * mw), -0.106 - head_center.y, 0.080))
        p0, _ = skull_surface(d_r, offset=0.0060)
        pts, nrms, wds = [], [], []
        for k in range(11):
            t = k / 10.0
            x = p0.x + side_s * (0.006 + 0.012 * mw) * (t ** 1.0) + side_s * 0.003 * math.sin(t * math.pi * 1.6)
            y = p0.y - 0.011 * math.sin(t * math.pi * 0.72) + 0.005 * t
            z = p0.z - (0.056 + 0.008 * mw) * (t ** 1.15)
            pk = Vector((x, y, z))
            loc, norm, idx, dist = head_bvh.find_nearest(pk)
            if loc is not None and (pk - head_center).length < (loc - head_center).length + 0.0045:
                pk = loc + norm.normalized() * 0.0052
            pts.append(pk); nrms.append(Vector((side_s * 0.18, -0.97, 0.14)).normalized())
            wds.append(0.0085 * (1.0 - 0.70 * (t ** 1.6)))
        add_hair_ribbon(bm_hair, uv_hair, pts, wds, nrms, (0.79, 0.99), arch=0.0020, cross_segs=2)

    # Tier B4: 7 LUSH OVERLAPPING SIDE-FRAMING WAVY LOCKS PER SIDE
    for r_i in range(7):
        rf = r_i / 6.0
        d_r = Vector((side_s * (0.064 + 0.008 * math.sin(rf * math.pi)), -0.062 + 0.058 * rf - head_center.y, 0.032 - 0.014 * rf))
        p0, _ = skull_surface(d_r, offset=0.011 + 0.006 * math.sin(rf * math.pi))
        pts, nrms, wds = [], [], []
        end_z = 1.245 - 0.045 * rf + rng.uniform(-0.012, 0.012)
        phase = rng.uniform(0, 2 * math.pi)
        for k in range(18):
            t = k / 17.0
            z = p0.z + (end_z - p0.z) * t
            wave_amp = 0.007 + 0.009 * math.sin(t * math.pi * 0.85)
            x = p0.x + side_s * (0.024 * (t ** 1.15)) + wave_amp * math.sin(t * 2.5 * math.pi + phase)
            y = p0.y - 0.012 * (1.0 - rf) * math.sin(t * math.pi * 0.70) + 0.040 * rf * (t ** 1.1) + wave_amp * 0.65 * math.cos(t * 2.5 * math.pi + phase)
            min_x = 0.058 + 0.026 * smoothstep(1.42, 1.24, z)
            if abs(x) < min_x: x = math.copysign(min_x, x)
            if rf > 0.55:
                y = smooth_back_y(x, y, z)
            pts.append(Vector((x, y, z)))
            nrms.append(Vector((side_s * 0.72, -0.68 + 0.90 * rf, 0.06)).normalized())
            wds.append((0.0155 + 0.004 * rf) * (0.94 - 0.52 * (t ** 1.8)))
        u_col = (0.01, 0.27) if r_i >= 4 else ((0.29, 0.53) if r_i >= 1 else (0.55, 0.77))
        add_hair_ribbon(bm_hair, uv_hair, pts, wds, nrms, u_col, arch=0.0042, cross_segs=3)

# 2C. LONG CASCADING VICTORIAN S-WAVE BACK HAIR
tiers = [
    (24, 0.007, 1.490, 0.40, 0.44, 0.023, 0.014, [(0.01, 0.27)], 3),
    (32, 0.014, 1.494, 0.41, 0.47, 0.020, 0.019, [(0.01, 0.27), (0.29, 0.53)], 3),
    (22, 0.020, 1.486, 0.39, 0.46, 0.016, 0.022, [(0.29, 0.53), (0.55, 0.77)], 3),
]
for tier_idx, (n_locks, base_loft, z_start, lmin, lmax, w_base, w_amp, u_cols, csegs) in enumerate(tiers):
    for i in range(n_locks):
        frac = (i + 0.5) / n_locks
        az = math.radians(-80.0 + 160.0 * frac) + rng.uniform(-0.03, 0.03)
        length = rng.uniform(lmin, lmax) + 0.048 * (math.cos(az * 0.90) ** 1.4)
        phase = rng.uniform(0, 2 * math.pi); freq = rng.uniform(2.4, 3.1)
        sx_a = math.sin(az); cy_a = math.cos(az)
        z_r = z_start - 0.008 * (1.0 - max(0.0, cy_a)) + rng.uniform(-0.006, 0.006)
        p0, _ = skull_surface(Vector((sx_a * 0.09, cy_a * 0.09, z_r - head_center.z)), offset=base_loft)
        pts, nrms, wds = [], [], []
        for k in range(20):
            t = k / 19.0
            z = p0.z - length * (t ** 1.03)
            flare = (0.018 + 0.008 * tier_idx) * (t ** 1.2)
            az_t = az * (1.0 - 0.18 * (t ** 1.2))
            rad_x = math.sin(az_t); rad_y = math.cos(az_t)
            wave_env = math.sin(t * math.pi * 0.92) * (0.18 + 0.82 * (t ** 0.9))
            w_rad = w_amp * wave_env * math.sin(t * freq * math.pi + phase)
            w_tan = w_amp * 0.82 * wave_env * math.cos(t * freq * math.pi + phase * 0.75)
            base_r = Vector((p0.x, p0.y - head_center.y, 0.0)).length + flare
            x = rad_x * (base_r + w_rad) + rad_y * w_tan
            y = head_center.y + rad_y * (base_r + w_rad) - rad_x * w_tan + 0.018 * math.sin(t * math.pi * 0.85) * max(0.25, rad_y)
            y = smooth_back_y(x, y, z)
            pk = Vector((x, y, z))
            if z > 1.42:
                loc, norm, idx, dist = head_bvh.find_nearest(pk)
                if loc is not None and (pk - head_center).length < (loc - head_center).length + base_loft * 0.7:
                    pk = loc + norm.normalized() * (base_loft * 0.85)
            pts.append(pk); nrms.append(Vector((rad_x, max(0.32, rad_y), 0.10)).normalized())
            wds.append(w_base * (0.85 + 0.25 * math.sin(t * math.pi * 0.85)) * (1.0 - 0.50 * (t ** 2.2)))
        add_hair_ribbon(bm_hair, uv_hair, pts, wds, nrms, u_cols[i % len(u_cols)], arch=0.0045, cross_segs=csegs)

bm_hair.normal_update(); bm_hair.to_mesh(hair_me); bm_hair.free(); hair_me.update()

# LAYER 3: REAL 3-STRAND INTERTWINED 3D CROWN BRAIDS
braid_me = bpy.data.meshes.new("Audrey_Hair_Braids_Mesh")
braid_obj = bpy.data.objects.new("Audrey_Hair_Braids", braid_me)
scene.collection.objects.link(braid_obj)
bm_br = bmesh.new(); uv_br = bm_br.loops.layers.uv.new("UVMap")

def add_real_3strand_braid(bm, uv_lay, spine_pts, width_list, n_plaits=8.0, ring_segs=6):
    n = len(spine_pts)
    frames = []
    for i in range(n):
        p = spine_pts[i]
        if i == 0: tang = (spine_pts[1] - spine_pts[0]).normalized()
        elif i == n - 1: tang = (spine_pts[-1] - spine_pts[-2]).normalized()
        else: tang = (spine_pts[i+1] - spine_pts[i-1]).normalized()
        out = (p - head_center).normalized()
        up = tang.cross(out)
        if up.length < 1e-5: up = Vector((0, 0, 1))
        up.normalize(); out = up.cross(tang).normalized()
        frames.append((p, tang, out, up))
    for strand_k in range(3):
        phi0 = strand_k * (2.0 * math.pi / 3.0)
        rings = []
        for i in range(n):
            p, tang, out, up = frames[i]
            t = i / (n - 1); w = width_list[i]
            ang_p = t * n_plaits * 2.0 * math.pi + phi0
            c_pt = p + up * (w * 0.60 * math.sin(ang_p)) + out * (w * 0.30 * math.sin(2.0 * ang_p))
            r_strand = w * 0.44
            ring = []
            for j in range(ring_segs + 1):
                a = (j / ring_segs) * 2.0 * math.pi
                ring.append(bm.verts.new(c_pt + out * (math.cos(a) * r_strand * 0.85) + up * (math.sin(a) * r_strand * 1.05)))
            rings.append((t, ring))
        strand_faces = []
        for i in range(n - 1):
            v0, r0 = rings[i]; v1, r1 = rings[i + 1]
            # Map V strictly inside dense opaque middle fiber band [0.22 .. 0.78] so braid tips NEVER hit transparent/dark atlas borders!
            tv0 = 0.22 + 0.56 * v0
            tv1 = 0.22 + 0.56 * v1
            for j in range(ring_segs):
                u0 = 0.05 + 0.18 * (j / ring_segs); u1 = 0.05 + 0.18 * ((j + 1) / ring_segs)
                f = bm.faces.new((r0[j], r0[j+1], r1[j+1], r1[j])); f.smooth = True
                strand_faces.append(f)
                for loop, uv in zip(f.loops, [(u0, tv0), (u1, tv0), (u1, tv1), (u0, tv1)]):
                    loop[uv_lay].uv = uv
        # Explicitly orient every strand face normal outward away from local strand axis!
        bm.normal_update()
        for idx_f, f in enumerate(strand_faces):
            seg_i = min(n - 1, idx_f // ring_segs)
            p_axis = frames[seg_i][0]
            if f.normal.dot(f.calc_center_median() - p_axis) < 0:
                f.normal_flip()

for side_s in (-1.0, 1.0):
    pts, wds = [], []
    N_b = 46
    for k in range(N_b):
        t = k / (N_b - 1)
        az = math.radians(side_s * (96.0 * (1.0 - t) - 18.0 * t))
        z = 1.532 - 0.044 * (t ** 1.05) + 0.006 * math.sin(t * math.pi) + (0.003 * side_s if t > 0.72 else 0.0)
        d = Vector((math.sin(az) * 0.095, math.cos(az) * 0.095, z - head_center.z))
        cross_off = (0.003 if side_s > 0 else 0.0) * smoothstep(0.68, 0.88, t)
        off = 0.008 + 0.015 * smoothstep(0.0, 0.35, t) + 0.003 * math.sin(t * math.pi) + cross_off
        pk, _ = skull_surface(d, offset=off)
        pts.append(pk)
        taper = smoothstep(0.0, 0.18, t) * (1.0 - 0.45 * smoothstep(0.82, 1.0, t))
        wds.append(0.002 + 0.0074 * taper)
    add_real_3strand_braid(bm_br, uv_br, pts, wds, n_plaits=8.0, ring_segs=6)

bmesh.ops.recalc_face_normals(bm_br, faces=bm_br.faces)
bm_br.normal_update(); bm_br.to_mesh(braid_me); bm_br.free(); braid_me.update()

# LAYER 5: REPOSITION WHITE ROSE HEADDRESS, BACK PEARLS & EARRINGS
rose_o = acc_objs["rose_ribbon"]
for v in rose_o.data.vertices:
    v.co.x += 0.015; v.co.y += 0.006; v.co.z += 0.008
    s_rib_y = smoothstep(-0.025, 0.035, v.co.y)
    s_rib_z = smoothstep(1.53, 1.28, v.co.z)
    v.co.y += 0.034 * s_rib_y * (0.28 + 0.72 * s_rib_z)
    v.co.x += 0.010 * s_rib_y * s_rib_z
rose_o.data.update()

bm_br_bvh = bmesh.new(); bm_br_bvh.from_mesh(braid_obj.data)
braid_bvh = BVHTree.FromBMesh(bm_br_bvh); bm_br_bvh.free()

pearls_o = acc_objs["back_pearls"]
bm_p = bmesh.new(); bm_p.from_mesh(pearls_o.data); bm_p.verts.ensure_lookup_table()
seen_p = set()
for v in bm_p.verts:
    if v.index in seen_p: continue
    st = [v]; seen_p.add(v.index); comp = []
    while st:
        c = st.pop(); comp.append(c)
        for e in c.link_edges:
            o = e.other_vert(c)
            if o.index not in seen_p: seen_p.add(o.index); st.append(o)
    ctr = sum((x.co for x in comp), Vector()) / len(comp)
    loc, norm, idx, dist = braid_bvh.find_nearest(ctr + Vector((0, 0.04, -0.04)))
    if loc is not None:
        out_dir = (loc - head_center).normalized()
        delta = (loc + out_dir * 0.003) - ctr
        for x in comp: x.co += delta
bm_p.to_mesh(pearls_o.data); bm_p.free(); pearls_o.data.update()

ear_l_pts = [v.co for v in head_obj.data.vertices if v.co.x > 0.066 and -0.055 < v.co.y < -0.005 and 1.445 < v.co.z < 1.495]
ear_r_pts = [v.co for v in head_obj.data.vertices if v.co.x < -0.066 and -0.055 < v.co.y < -0.005 and 1.445 < v.co.z < 1.495]
lobe_l = min(ear_l_pts, key=lambda p: p.z) if ear_l_pts else Vector((0.068, -0.043, 1.446))
lobe_r = min(ear_r_pts, key=lambda p: p.z) if ear_r_pts else Vector((-0.068, -0.045, 1.447))
ear_o = acc_objs["earrings"]
for side_cond, target_lobe in [(lambda p: p.x > 0, lobe_l), (lambda p: p.x < 0, lobe_r)]:
    s_verts = [v for v in ear_o.data.vertices if side_cond(v.co)]
    if s_verts:
        top_pt = max(s_verts, key=lambda v: v.co.z).co.copy()
        delta = (target_lobe + Vector((math.copysign(0.003, target_lobe.x), 0.0, 0.001))) - top_pt
        for v in s_verts: v.co += delta
ear_o.data.update()

# ------------------------------------------------------------------
# 5. RIGGING & SKINNING WEIGHTS ON AUDREYHALL_RIG
# ------------------------------------------------------------------
def bind_rigid_to_bone(obj, bone_name="head"):
    obj.parent = rig; obj.matrix_parent_inverse = rig.matrix_world.inverted()
    obj.vertex_groups.clear()
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
    mod = next((m for m in obj.modifiers if m.type == 'ARMATURE'), None)
    if mod is None: mod = obj.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = rig

for o in (eye_l_obj, eye_r_obj, wet_obj, lashes_obj, brows_obj, scalp_obj, braid_obj,
          acc_objs["rose_ribbon"], acc_objs["earrings"], acc_objs["back_pearls"]):
    bind_rigid_to_bone(o, "head")

head_obj.parent = rig; head_obj.matrix_parent_inverse = rig.matrix_world.inverted()
head_obj.vertex_groups.clear()
vg_map = {bn: head_obj.vertex_groups.new(name=bn) for bn in ("spine01", "neck01", "neck02", "neck03", "head")}
mod_h = head_obj.modifiers.new(name="Armature", type='ARMATURE'); mod_h.object = rig
z_knots = [("spine01", 1.324), ("neck01", 1.356), ("neck02", 1.388), ("neck03", 1.416), ("head", 1.442)]
for v in head_obj.data.vertices:
    z = v.co.z
    if z >= 1.442 or (z >= 1.402 and v.co.y < -0.072):
        vg_map["head"].add([v.index], 1.0, 'REPLACE')
    elif z <= 1.328:
        vg_map["spine01"].add([v.index], 1.0, 'REPLACE')
    else:
        weights = {}
        for k in range(len(z_knots) - 1):
            b0, z0 = z_knots[k]; b1, z1 = z_knots[k + 1]
            if z0 <= z <= z1:
                u = smoothstep(z0, z1, z)
                weights[b0] = 1.0 - u; weights[b1] = u; break
        if not weights: weights["head"] = 1.0
        for bn, w in weights.items():
            if w > 1e-4: vg_map[bn].add([v.index], w, 'REPLACE')

hair_obj.parent = rig; hair_obj.matrix_parent_inverse = rig.matrix_world.inverted()
hair_obj.vertex_groups.clear()
h_vg_head = hair_obj.vertex_groups.new(name="head")
h_vg_n2   = hair_obj.vertex_groups.new(name="neck02")
h_vg_sp1  = hair_obj.vertex_groups.new(name="spine01")
mod_hr = hair_obj.modifiers.new(name="Armature", type='ARMATURE'); mod_hr.object = rig
for v in hair_obj.data.vertices:
    z = v.co.z
    if z >= 1.40:
        h_vg_head.add([v.index], 1.0, 'REPLACE')
    else:
        t_down = smoothstep(1.40, 1.15, z)
        w_sp = 0.55 * t_down; w_n2 = 0.20 * math.sin(t_down * math.pi); w_hd = max(0.0, 1.0 - w_sp - w_n2)
        tot = w_hd + w_n2 + w_sp
        h_vg_head.add([v.index], w_hd / tot, 'REPLACE')
        if w_n2 > 1e-4: h_vg_n2.add([v.index], w_n2 / tot, 'REPLACE')
        if w_sp > 1e-4: h_vg_sp1.add([v.index], w_sp / tot, 'REPLACE')

# ------------------------------------------------------------------
# 6. PBR MATERIALS
# ------------------------------------------------------------------
def make_img_tex(nt, filepath, colorspace="sRGB"):
    node = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(filepath, check_existing=True)
    img.colorspace_settings.name = colorspace
    node.image = img
    return node

mat_face = bpy.data.materials.new("Audrey_Face_Skin"); mat_face.use_nodes = True
nt = mat_face.node_tree; bsdf = nt.nodes["Principled BSDF"]
t_alb = make_img_tex(nt, os.path.join(TEX, "audrey_face_albedo.jpg"), "sRGB")
t_nrm = make_img_tex(nt, os.path.join(TEX, "audrey_face_normal.jpg"), "Non-Color")
t_rgh = make_img_tex(nt, os.path.join(TEX, "audrey_face_roughness.jpg"), "Non-Color")
nrm_n = nt.nodes.new("ShaderNodeNormalMap"); nrm_n.inputs["Strength"].default_value = 0.72
nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])
nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])
nt.links.new(t_nrm.outputs["Color"], nrm_n.inputs["Color"])
nt.links.new(nrm_n.outputs["Normal"], bsdf.inputs["Normal"])
bsdf.inputs["Specular IOR Level"].default_value = 0.42
if "Subsurface Weight" in bsdf.inputs:
    bsdf.inputs["Subsurface Weight"].default_value = 0.14; bsdf.inputs["Subsurface Scale"].default_value = 0.008
head_obj.data.materials.clear(); head_obj.data.materials.append(mat_face)

mat_eye = bpy.data.materials.new("Audrey_Eye_Emerald_Iris"); mat_eye.use_nodes = True
nt = mat_eye.node_tree; bsdf = nt.nodes["Principled BSDF"]
t_ea = make_img_tex(nt, os.path.join(TEX, "audrey_eye_emerald.jpg"), "sRGB")
t_en = make_img_tex(nt, os.path.join(TEX, "audrey_eye_normal.jpg"), "Non-Color")
en_n = nt.nodes.new("ShaderNodeNormalMap"); en_n.inputs["Strength"].default_value = 0.25
nt.links.new(t_ea.outputs["Color"], bsdf.inputs["Base Color"])
nt.links.new(t_en.outputs["Color"], en_n.inputs["Color"])
nt.links.new(en_n.outputs["Normal"], bsdf.inputs["Normal"])
bsdf.inputs["Roughness"].default_value = 0.05; bsdf.inputs["Specular IOR Level"].default_value = 0.72
if "Coat Weight" in bsdf.inputs:
    bsdf.inputs["Coat Weight"].default_value = 0.90; bsdf.inputs["Coat Roughness"].default_value = 0.02
for eo in (eye_l_obj, eye_r_obj): eo.data.materials.clear(); eo.data.materials.append(mat_eye)

mat_wet = bpy.data.materials.new("Audrey_Eye_Wet"); mat_wet.use_nodes = True; mat_wet.blend_method = 'BLEND'
bsdf = mat_wet.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.85, 0.72, 0.70, 1.0)
bsdf.inputs["Roughness"].default_value = 0.04; bsdf.inputs["Alpha"].default_value = 0.14
wet_obj.data.materials.clear(); wet_obj.data.materials.append(mat_wet); wet_obj.visible_shadow = False

mat_lash = bpy.data.materials.new("Audrey_Eyelashes"); mat_lash.use_nodes = True; mat_lash.blend_method = 'BLEND'
nt = mat_lash.node_tree; bsdf = nt.nodes["Principled BSDF"]
t_l = make_img_tex(nt, os.path.join(TEX, "audrey_lashes.png"), "sRGB")
nt.links.new(t_l.outputs["Color"], bsdf.inputs["Base Color"])
nt.links.new(t_l.outputs["Alpha"], bsdf.inputs["Alpha"])
bsdf.inputs["Roughness"].default_value = 0.42
lashes_obj.data.materials.clear(); lashes_obj.data.materials.append(mat_lash); lashes_obj.visible_shadow = False

mat_brow = bpy.data.materials.new("Audrey_Eyebrows"); mat_brow.use_nodes = True; mat_brow.blend_method = 'BLEND'
nt = mat_brow.node_tree; bsdf = nt.nodes["Principled BSDF"]
t_b = make_img_tex(nt, os.path.join(TEX, "audrey_brows.png"), "sRGB")
nt.links.new(t_b.outputs["Color"], bsdf.inputs["Base Color"])
nt.links.new(t_b.outputs["Alpha"], bsdf.inputs["Alpha"])
bsdf.inputs["Roughness"].default_value = 0.60
brows_obj.data.materials.clear(); brows_obj.data.materials.append(mat_brow); brows_obj.visible_shadow = False

mat_scalp = bpy.data.materials.new("Audrey_Hair_Scalp_Mat"); mat_scalp.use_nodes = True
nt = mat_scalp.node_tree; bsdf = nt.nodes["Principled BSDF"]
t_sc = make_img_tex(nt, os.path.join(TEX, "audrey_hair_scalp_diff.jpg"), "sRGB")
nt.links.new(t_sc.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.44; bsdf.inputs["Specular IOR Level"].default_value = 0.45
scalp_obj.data.materials.clear(); scalp_obj.data.materials.append(mat_scalp)

mat_hcards = bpy.data.materials.new("Audrey_Golden_Hair_Cards"); mat_hcards.use_nodes = True
mat_hcards.blend_method = 'CLIP'; mat_hcards.alpha_threshold = 0.25
nt = mat_hcards.node_tree; bsdf = nt.nodes["Principled BSDF"]
t_hc = make_img_tex(nt, os.path.join(TEX, "audrey_hair_cards_diff.png"), "sRGB")
t_hn = make_img_tex(nt, os.path.join(TEX, "audrey_hair_cards_norm.png"), "Non-Color")
hn_n = nt.nodes.new("ShaderNodeNormalMap"); hn_n.inputs["Strength"].default_value = 0.68
nt.links.new(t_hc.outputs["Color"], bsdf.inputs["Base Color"])
nt.links.new(t_hc.outputs["Alpha"], bsdf.inputs["Alpha"])
nt.links.new(t_hn.outputs["Color"], hn_n.inputs["Color"])
nt.links.new(hn_n.outputs["Normal"], bsdf.inputs["Normal"])
bsdf.inputs["Roughness"].default_value = 0.38; bsdf.inputs["Specular IOR Level"].default_value = 0.50
if "Sheen Weight" in bsdf.inputs: bsdf.inputs["Sheen Weight"].default_value = 0.22
hair_obj.data.materials.clear(); hair_obj.data.materials.append(mat_hcards)

# Solid golden braid material using audrey_hair_scalp_diff.jpg (100% opaque silky golden fibers, zero dark tip artifacts!)
mat_braid = bpy.data.materials.new("Audrey_Golden_Hair_Braid"); mat_braid.use_nodes = True
nt = mat_braid.node_tree; bsdf = nt.nodes["Principled BSDF"]
t_bd = make_img_tex(nt, os.path.join(TEX, "audrey_hair_scalp_diff.jpg"), "sRGB")
t_bn = make_img_tex(nt, os.path.join(TEX, "audrey_hair_cards_norm.png"), "Non-Color")
bn_n = nt.nodes.new("ShaderNodeNormalMap"); bn_n.inputs["Strength"].default_value = 0.65
nt.links.new(t_bd.outputs["Color"], bsdf.inputs["Base Color"])
nt.links.new(t_bn.outputs["Color"], bn_n.inputs["Color"])
nt.links.new(bn_n.outputs["Normal"], bsdf.inputs["Normal"])
bsdf.inputs["Roughness"].default_value = 0.38; bsdf.inputs["Specular IOR Level"].default_value = 0.50
if "Sheen Weight" in bsdf.inputs: bsdf.inputs["Sheen Weight"].default_value = 0.22
braid_obj.data.materials.clear(); braid_obj.data.materials.append(mat_braid)

# Remove any stray unused primitives (e.g. Icosphere from walk.blend)
for stray in list(bpy.data.objects):
    if stray.name.startswith("Icosphere") or stray.name.startswith("Cube") or stray.name.startswith("Sphere"):
        bpy.data.objects.remove(stray, do_unlink=True)

bpy.ops.file.pack_all()
rig.data.pose_position = 'POSE'
rig.animation_data.action = bpy.data.actions["Idle"]
scene.frame_set(0)
bpy.context.view_layer.update()

blend_out = os.path.join(WORK, "audrey-remake.blend")
glb_out   = os.path.join(WORK, "audrey-remake.glb")
bpy.ops.wm.save_as_mainfile(filepath=blend_out)

bpy.ops.export_scene.gltf(
    filepath=glb_out,
    export_format='GLB',
    export_texcoords=True,
    export_normals=True,
    export_materials='EXPORT',
    export_image_format='AUTO',
    export_skins=True,
    export_all_influences=False,
    export_animations=True,
    export_animation_mode='ACTIONS',
    export_frame_range=False,
    export_force_sampling=True,
    export_def_bones=False,
    export_nla_strips=False,
)
print(f"Exported GLB: {glb_out} ({os.path.getsize(glb_out)} bytes)")

# Render 5 studio turnaround views (matching old baseline cameras!)
scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = 24
scene.cycles.use_denoising = True; scene.cycles.transparent_max_bounces = 18
scene.render.resolution_x = 640; scene.render.resolution_y = 640
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'None'

if not scene.world: scene.world = bpy.data.worlds.new("StudioWorld")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.18, 0.20, 0.24, 1.0)
scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.72

def add_light(name, loc, rot_deg, energy, size=0.8, color=(1,1,1), glossy=True):
    ld = bpy.data.lights.new(name, type='AREA')
    ld.energy = energy; ld.color = color; ld.size = size
    lo = bpy.data.objects.new(name, ld); scene.collection.objects.link(lo)
    lo.location = loc; lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    lo.visible_glossy = glossy

add_light("Key",      (0.75, -1.15, 2.00), (54, 0, 32),  44, 0.55, (1.0, 0.97, 0.93), True)
add_light("Fill",     (-1.05, -0.85, 1.65),(72, 0, -52), 20, 1.10, (0.90, 0.94, 1.0), False)
add_light("Rim",      (0.20,  1.15, 1.95), (118, 0, 170),36, 0.95, (1.0, 0.96, 0.88), True)
add_light("EyeCatch", (0.28, -0.75, 1.72), (68, 0, 20),  3.2, 0.06, (1.0, 0.99, 0.97), True)

cd = bpy.data.cameras.new("Cam"); cd.lens = 85
co = bpy.data.objects.new("Cam", cd); scene.collection.objects.link(co); scene.camera = co

def shoot(name, loc, tgt, lens=85):
    cd.lens = lens; co.location = Vector(loc)
    co.rotation_euler = (Vector(tgt) - co.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(WORK, f"{name}.png")
    bpy.ops.render.render(write_still=True)

umb_obj.hide_render = True
tgt = (0.0, -0.05, 1.46)
shoot("final_front",   (0.0,  -0.82, 1.48), tgt, 85)
shoot("final_3q",      (0.46, -0.68, 1.49), tgt, 85)
shoot("final_side",    (0.82, -0.05, 1.48), tgt, 85)
shoot("final_back",    (0.0,   0.78, 1.46), (0.0, -0.02, 1.44), 85)
shoot("final_closeup", (0.08, -0.46, 1.488), (0.0, -0.10, 1.472), 105)
shoot("final_mouth_closeup", (0.04, -0.34, 1.452), (0.0, -0.11, 1.448), 120)

# GLB Round-trip Validation
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_out)
rt_scene = bpy.context.scene
rt_meshes = [o for o in rt_scene.objects if o.type == 'MESH']
rt_rigs   = [o for o in rt_scene.objects if o.type == 'ARMATURE']
rt_actions = sorted([a.name for a in bpy.data.actions])
rt_mats = sorted([m.name for m in bpy.data.materials])
rt_imgs = [(im.name, list(im.size)) for im in bpy.data.images if im.size[0] > 0]

total_verts = sum(len(o.data.vertices) for o in rt_meshes)
total_tris  = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in rt_meshes)
mesh_stats = {o.name: {"verts": len(o.data.vertices), "tris": sum(len(p.vertices)-2 for p in o.data.polygons), "mats": [m.name for m in o.data.materials if m]} for o in rt_meshes}

anim_check = {}
rt_rig = rt_rigs[0] if rt_rigs else None
if rt_rig:
    if not rt_rig.animation_data: rt_rig.animation_data_create()
    for aname in ["Idle", "Walk_Swing", "Walk_Lift", "Walk_Outward"]:
        act = bpy.data.actions.get(aname)
        if not act: anim_check[aname] = {"present": False}; continue
        rt_rig.animation_data.action = act
        finite_ok = True; head_z_range = [999.0, -999.0]
        for fr in (0, 12, 24, 36, 48):
            rt_scene.frame_set(fr)
            deps = bpy.context.evaluated_depsgraph_get()
            hb = rt_rig.pose.bones.get("head")
            if hb:
                hz = (rt_rig.matrix_world @ hb.head).z
                head_z_range[0] = min(head_z_range[0], hz); head_z_range[1] = max(head_z_range[1], hz)
            for mo in rt_meshes:
                em = mo.evaluated_get(deps).to_mesh()
                for v in em.vertices:
                    if not (math.isfinite(v.co.x) and math.isfinite(v.co.y) and math.isfinite(v.co.z)):
                        finite_ok = False; break
                mo.evaluated_get(deps).to_mesh_clear()
        anim_check[aname] = {
            "present": True, "frame_range": [round(act.frame_range[0], 2), round(act.frame_range[1], 2)],
            "all_vertices_finite": finite_ok, "head_z_range": [round(head_z_range[0], 4), round(head_z_range[1], 4)],
        }

report = {
    "glb_bytes": os.path.getsize(glb_out), "blend_bytes": os.path.getsize(blend_out),
    "armature_bones": len(rt_rig.data.bones) if rt_rig else 0,
    "mesh_count": len(rt_meshes), "total_verts": total_verts, "total_tris": total_tris,
    "meshes": mesh_stats, "materials_count": len(rt_mats), "materials": rt_mats,
    "embedded_images_count": len(rt_imgs), "embedded_images": rt_imgs,
    "actions": rt_actions, "animation_roundtrip": anim_check,
}
with open(os.path.join(WORK, "glb_roundtrip_validation.json"), "w", encoding="utf-8") as f:
    json.dump(report, f, indent=2, ensure_ascii=False)
print("GLB ROUNDTRIP SUMMARY:", json.dumps({k: report[k] for k in ("glb_bytes", "armature_bones", "mesh_count", "total_verts", "total_tris", "materials_count", "embedded_images_count", "actions", "animation_roundtrip")}, indent=2))
