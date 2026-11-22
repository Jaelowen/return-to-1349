"""Build the modular Saint Samuel Cathedral (.blend + .glb) for Return to 1349.

Site alignment in Backlund world coordinates (Blender Z-up, Y-north, X-east):
- Origin (0, 0, 0) of Saint Samuel Cathedral maps to Backlund (0.0, 42.0, 0.16),
  i.e. centered on the North Lane centerline at the base of the entrance steps.
- Cathedral faces South (-Y in Blender / +Z in glTF/Three.js), with twin
  symmetrical bell towers at X = +/-7.65 m, central portal doorway at X = 0,
  walkable forecourt/steps/vestibule/nave/side aisles/sanctuary platform,
  3D Dark Sacred Emblem (obsidian field, crimson crescent moon, starry dots),
  and 7 real recessed upper front-wall apertures (StarLight_01..07).

Usage:
  blender --background --python build_saint_samuel.py -- /path/to/Backlund
"""

from __future__ import annotations

import json
import math
import os
import struct
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

# ---------------------------------------------------------------------------
# Paths & constants
# ---------------------------------------------------------------------------
if '--' in sys.argv:
    ROOT = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
else:
    ROOT = Path(__file__).resolve().parent.parent

KIT_DIRS = [
    ROOT / 'reference' / 'models' / '3dassets-gothic-cathedral',
    ROOT / 'models' / '3dassets-gothic-cathedral',
]
KIT_DIR = next((d for d in KIT_DIRS if d.exists()), None)
if KIT_DIR is None:
    raise FileNotFoundError(f'Gothic cathedral kit directory not found under {KIT_DIRS}')

VAL_DIR = ROOT / 'validation'
VAL_DIR.mkdir(parents=True, exist_ok=True)
TEX_CACHE = ROOT / 'validation' / '_tex_tmp'
TEX_CACHE.mkdir(parents=True, exist_ok=True)

SITE_ORIGIN_BLENDER = Vector((0.0, 42.0, 0.16))
S = 1.25  # Uniform architectural kit scale (4 m bay -> 5.0 m bay)
S_PORTAL = 1.34  # Slightly wider central portal doorway for >= 3.40 m clear open gap
FLOOR_Z = 0.64  # Main nave floor height above forecourt surface (z=0.0 local -> 0.16 world)
CHANCEL_Z = 0.96  # Sanctuary platform height (+0.32 m over 2 steps)
PORTAL_Y = 5.10
SOUTH_FACADE_Y = 5.20
NORTH_WALL_Y = 35.00
BAY_Y_CENTERS = [8.0, 13.0, 18.0, 23.0, 28.0, 33.0]

# 7 real front-wall apertures above altar & Dark Sacred Emblem (visible below 11.14 m nave vault springline)
STARLIGHT_SPECS = [
    ('StarLight_01', 'StarLight_Mat_01', (-3.15, 8.55), 0.23),
    ('StarLight_02', 'StarLight_Mat_02', (-2.10, 9.35), 0.23),
    ('StarLight_03', 'StarLight_Mat_03', (-1.05, 9.95), 0.23),
    ('StarLight_04', 'StarLight_Mat_04', (0.00, 10.25), 0.25),
    ('StarLight_05', 'StarLight_Mat_05', (1.05, 9.95), 0.23),
    ('StarLight_06', 'StarLight_Mat_06', (2.10, 9.35), 0.23),
    ('StarLight_07', 'StarLight_Mat_07', (3.15, 8.55), 0.23),
]

DOOR_OPEN_DEG = 95.0
DOOR_FRAMES = 45

# ---------------------------------------------------------------------------
# Reset scene & create clean collections
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0
scene.render.fps = 24

col_root = bpy.data.collections.new('Saint_Samuel_Cathedral')
scene.collection.children.link(col_root)

SUBCOLS = {}
for cname in [
    '01_Plaza_Steps',
    '02_Exterior_Shell',
    '03_Portal_Doors',
    '04_Sanctuary_Walls',
    '05_Interior_Furnishings',
    '06_Sacred_Emblem',
    '07_StarLights',
    '08_Anchors_Collider',
]:
    c = bpy.data.collections.new(cname)
    col_root.children.link(c)
    SUBCOLS[cname] = c


def link_obj(obj: bpy.types.Object, col_key: str) -> bpy.types.Object:
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    SUBCOLS[col_key].objects.link(obj)
    return obj


# ---------------------------------------------------------------------------
# Procedural packed 512x512 PNG textures (pure ashlar grain + somber mural)
# ---------------------------------------------------------------------------
def make_packed_image(name: str, rgba: np.ndarray, colorspace: str = 'sRGB') -> bpy.types.Image:
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(rgba.ravel())
    out_png = TEX_CACHE / f'{name}.png'
    img.filepath_raw = str(out_png)
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def generate_textures():
    rng = np.random.default_rng(1349)
    # 1. Weathered black ashlar blocks (256x256, tileable -> compact size, crisp at 4 m UV scale)
    res_stone = 256
    yy, xx = np.mgrid[0:res_stone, 0:res_stone]
    rows = 8
    row_h = res_stone // rows
    row_idx = yy // row_h
    col_shift = (row_idx % 2) * (res_stone // 8)
    col_w = res_stone // 4
    local_y = yy % row_h
    local_x = (xx + col_shift) % col_w
    mortar = (local_y < 2) | (local_x < 2)

    # Subtle per-block tonal variation & vertical rain streaks
    block_id = row_idx * 17 + ((xx + col_shift) // col_w) * 31
    block_tone = 0.036 + 0.010 * np.sin(block_id * 1.73)
    noise = rng.normal(0.0, 0.004, size=(res_stone, res_stone))
    streak = 0.004 * np.sin(xx * (2 * np.pi / res_stone) * 18.0 + 0.4 * np.sin(yy * 0.06))
    val = np.clip(block_tone + noise + streak, 0.015, 0.068)
    val = np.where(mortar, val * 0.62, val)

    ashlar = np.zeros((res_stone, res_stone, 4), dtype=np.float32)
    ashlar[..., 0] = val * 0.94
    ashlar[..., 1] = val * 0.97
    ashlar[..., 2] = val * 1.12  # cool Backlund slate-soot undertone
    ashlar[..., 3] = 1.0
    img_ashlar = make_packed_image('saint_samuel_black_ashlar', ashlar, 'sRGB')

    # 2. Somber Evernight Narthex mural (512x512, midnight spire & starry dusk)
    res_mural = 512
    yy_m, xx_m = np.mgrid[0:res_mural, 0:res_mural]
    u = xx_m / float(res_mural - 1)
    v = yy_m / float(res_mural - 1)  # v=0 bottom, v=1 top in Blender pixel buffer
    bg_r = 0.025 + 0.030 * (1.0 - v)
    bg_g = 0.030 + 0.032 * (1.0 - v)
    bg_b = 0.055 + 0.050 * v

    # Muted crimson moon halo in upper center
    cx, cy = 0.50, 0.70
    dist = np.sqrt((u - cx) ** 2 + (v - cy) ** 2)
    cx2, cy2 = 0.545, 0.72
    dist2 = np.sqrt((u - cx2) ** 2 + (v - cy2) ** 2)
    crescent = (dist < 0.14) & (dist2 > 0.115)
    halo = np.exp(-((dist / 0.22) ** 2)) * 0.09
    bg_r = np.where(crescent, 0.36, bg_r + halo * 0.9)
    bg_g = np.where(crescent, 0.09, bg_g + halo * 0.3)
    bg_b = np.where(crescent, 0.11, bg_b + halo * 0.35)

    # Silhouette Gothic towers at bottom of mural
    tower_l = (np.abs(u - 0.30) < 0.045) & (v < 0.42)
    spire_l = (np.abs(u - 0.30) < np.maximum(0.0, (0.58 - v) * 0.26)) & (v >= 0.42) & (v < 0.58)
    tower_r = (np.abs(u - 0.70) < 0.045) & (v < 0.42)
    spire_r = (np.abs(u - 0.70) < np.maximum(0.0, (0.58 - v) * 0.26)) & (v >= 0.42) & (v < 0.58)
    nave_body = (np.abs(u - 0.50) < 0.22) & (v < 0.28)
    sil = tower_l | spire_l | tower_r | spire_r | nave_body
    bg_r = np.where(sil, 0.012, bg_r)
    bg_g = np.where(sil, 0.013, bg_g)
    bg_b = np.where(sil, 0.018, bg_b)

    # Subtle silver star dots in upper sky
    for sx, sy, sr in [
        (0.20, 0.84, 0.008), (0.34, 0.88, 0.007), (0.44, 0.91, 0.009),
        (0.60, 0.89, 0.007), (0.76, 0.84, 0.008), (0.24, 0.71, 0.006), (0.79, 0.68, 0.007),
    ]:
        sd = np.sqrt((u - sx) ** 2 + (v - sy) ** 2)
        star = np.exp(-((sd / sr) ** 2)) * 0.45
        bg_r += star * 0.85
        bg_g += star * 0.90
        bg_b += star * 1.00

    # Painted canvas grain
    canvas = rng.normal(0.0, 0.008, size=(res_mural, res_mural))
    mural = np.zeros((res_mural, res_mural, 4), dtype=np.float32)
    mural[..., 0] = np.clip(bg_r + canvas, 0.0, 1.0)
    mural[..., 1] = np.clip(bg_g + canvas, 0.0, 1.0)
    mural[..., 2] = np.clip(bg_b + canvas, 0.0, 1.0)
    mural[..., 3] = 1.0
    img_mural = make_packed_image('saint_samuel_narthex_mural', mural, 'sRGB')
    return img_ashlar, img_mural


IMG_ASHLAR, IMG_MURAL = generate_textures()


# ---------------------------------------------------------------------------
# Materials (Saint Samuel Pure-Black Ashlar & Sanctuary Palette)
# ---------------------------------------------------------------------------
def build_pbr_mat(
    name: str,
    base_color,
    roughness: float = 0.72,
    metallic: float = 0.0,
    image: bpy.types.Image | None = None,
    uv_scale: float = 1.0,
    emission_color=None,
    emission_strength: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic

    if image is not None:
        tex_coord = nt.nodes.new('ShaderNodeTexCoord')
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = image
        # Direct UV link avoids KHR_texture_transform in exported glTF; scale baked into box UVs
        nt.links.new(tex_coord.outputs['UV'], tex.inputs['Vector'])
        if base_color is not None:
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1.0
            mix.inputs['B'].default_value = (*base_color, 1.0)
            nt.links.new(tex.outputs['Color'], mix.inputs['A'])
            nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
        else:
            nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = (*base_color, 1.0)

    if emission_color is not None and emission_strength > 0.0:
        bsdf.inputs['Emission Color'].default_value = (*emission_color, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emission_strength

    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


MAT_ASHLAR = build_pbr_mat(
    'Cathedral_Black_Ashlar', None, roughness=0.78, image=IMG_ASHLAR
)
MAT_TRIM = build_pbr_mat(
    'Cathedral_Charcoal_Trim', (0.048, 0.052, 0.064), roughness=0.66
)
MAT_SLATE = build_pbr_mat(
    'Cathedral_Slate_Roof', (0.016, 0.018, 0.024), roughness=0.44
)
MAT_TIMBER = build_pbr_mat(
    'Cathedral_Ebon_Timber', (0.030, 0.020, 0.016), roughness=0.56
)
MAT_IRON = build_pbr_mat(
    'Cathedral_Blackened_Iron', (0.026, 0.029, 0.036), roughness=0.38, metallic=0.85
)
MAT_BRONZE = build_pbr_mat(
    'Cathedral_Tarnished_Bronze', (0.26, 0.20, 0.10), roughness=0.42, metallic=0.80
)
MAT_GLASS = build_pbr_mat(
    'Cathedral_Midnight_Glass', (0.018, 0.028, 0.058), roughness=0.16, metallic=0.05
)
MAT_CRIMSON = build_pbr_mat(
    'Cathedral_Velvet_Crimson', (0.14, 0.022, 0.028), roughness=0.86
)
MAT_FLOOR = build_pbr_mat(
    'Cathedral_Dark_Marble_Floor', (0.024, 0.026, 0.034), roughness=0.34
)
MAT_RUNNER = build_pbr_mat(
    'Cathedral_Aisle_Runner', (0.042, 0.015, 0.020), roughness=0.82
)
MAT_EMBLEM_FIELD = build_pbr_mat(
    'Cathedral_Emblem_Field', (0.009, 0.010, 0.015), roughness=0.55
)
MAT_EMBLEM_MOON = build_pbr_mat(
    'Cathedral_Emblem_Moon', (0.38, 0.055, 0.070), roughness=0.34, metallic=0.20
)
MAT_EMBLEM_STARS = build_pbr_mat(
    'Cathedral_Emblem_Stars',
    (0.65, 0.72, 0.84),
    roughness=0.24,
    metallic=0.75,
    emission_color=(0.35, 0.40, 0.50),
    emission_strength=1.0,  # core glTF emissiveFactor for moonlit readability
)
MAT_MURAL = build_pbr_mat(
    'Cathedral_Mural_Dark', None, roughness=0.68, image=IMG_MURAL, uv_scale=1.0
)

STARLIGHT_MATS = {
    mat_name: build_pbr_mat(
        mat_name,
        (0.05, 0.06, 0.09),
        roughness=0.25,
        emission_color=(0.94, 0.97, 1.00),
        emission_strength=1.0,  # core glTF emissiveFactor, no extra extension needed
    )
    for _, mat_name, _, _ in STARLIGHT_SPECS
}


def map_kit_material(src_name: str) -> bpy.types.Material:
    n = src_name.lower()
    if 'slate' in n or 'shadow' in n:
        return MAT_ASHLAR
    if 'bone' in n:
        return MAT_TRIM
    if 'timber' in n:
        return MAT_TIMBER
    if 'iron' in n:
        return MAT_IRON
    if 'glass' in n:
        return MAT_GLASS
    if 'crimson' in n:
        return MAT_CRIMSON
    if 'gold' in n:
        return MAT_BRONZE
    return MAT_ASHLAR


# ---------------------------------------------------------------------------
# UV box projection & geometry helpers
# ---------------------------------------------------------------------------
def apply_box_uvs(mesh: bpy.types.Mesh, scale: float = 0.25) -> None:
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ay >= ax:
                u, v = co.x * scale, co.z * scale
            else:
                u, v = co.y * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def set_flat_box_uv(mesh: bpy.types.Mesh) -> None:
    """Assign [0..1] planar UVs to a quad plane/canvas along X/Y/Z bounds."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    xs = [v.co.x for v in bm.verts]
    dy = max(max(ys) - min(ys), 1e-5)
    dz = max(max(zs) - min(zs), 1e-5)
    dx = max(max(xs) - min(xs), 1e-5)
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            u = ((co.y - min(ys)) / dy) if dy > dx else ((co.x - min(xs)) / dx)
            v = (co.z - min(zs)) / dz
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def make_box(
    name: str,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    mat: bpy.types.Material,
    col_key: str,
    bevel: float = 0.0,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name + '_mesh')
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.translate(bm, vec=center, verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            segments=1,
            affect='EDGES',
        )
    bm.to_mesh(mesh)
    bm.free()
    apply_box_uvs(mesh)
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    link_obj(obj, col_key)
    return obj


# ---------------------------------------------------------------------------
# Kit GLB importer + module cache + cleaning rules
# ---------------------------------------------------------------------------
KIT_CACHE: dict[str, list[tuple[bpy.types.Mesh, str]]] = {}


def load_kit_parts(
    filename: str,
    *,
    drop_gold_cross: bool = False,
    rose_wall_cleanup: bool = False,
    altar_cleanup: bool = False,
    roof_recolor: bool = False,
    decimate_ratio: float | None = None,
) -> list[tuple[bpy.types.Mesh, str]]:
    cache_key = f'{filename}|{drop_gold_cross}|{rose_wall_cleanup}|{altar_cleanup}|{roof_recolor}|{decimate_ratio}'
    if cache_key in KIT_CACHE:
        return KIT_CACHE[cache_key]

    path = KIT_DIR / filename
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    imported = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()

    parts: list[tuple[bpy.types.Mesh, str]] = []
    for obj in imported:
        if obj.type != 'MESH':
            continue
        src_mat = obj.data.materials[0].name if obj.data.materials else 'slate'
        oname = obj.name.lower()

        # Drop obvious gable/spire crosses (`gold` submesh on walls/spires/transept)
        if drop_gold_cross and 'gold' in src_mat.lower():
            continue

        # Clone & bake world matrix into mesh at module origin, then weld quantized duplicate vertices
        mesh = obj.data.copy()
        mesh.name = f'kit_{Path(filename).stem}_{obj.name}'
        mesh.transform(obj.matrix_world)
        weld_bm = bmesh.new()
        weld_bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(weld_bm, verts=weld_bm.verts, dist=1e-4)
        weld_bm.to_mesh(mesh)
        weld_bm.free()
        mesh.update()

        # Strip obstructing lower glass & low doorway blockage on rose-window-wall
        if rose_wall_cleanup:
            bm = bmesh.new()
            bm.from_mesh(mesh)
            if 'glass' in src_mat.lower():
                del_faces = [f for f in bm.faces if f.calc_center_median().z < 5.05]
                if del_faces:
                    bmesh.ops.delete(bm, geom=del_faces, context='FACES')
            else:
                # Clear widened portal walkway |x| < 1.62, z < 3.55 (unscaled)
                del_faces = [
                    f for f in bm.faces
                    if abs(f.calc_center_median().x) < 1.62 and 0.04 < f.calc_center_median().z < 3.55
                ]
                if del_faces:
                    bmesh.ops.delete(bm, geom=del_faces, context='FACES')
            bm.to_mesh(mesh)
            bm.free()
            mesh.update()
            if len(mesh.polygons) == 0:
                bpy.data.meshes.remove(mesh)
                continue

        # Remove central Christian cross from 23002-altar `gold` submesh while keeping candlesticks & frontal trim
        if altar_cleanup and 'gold' in src_mat.lower():
            bm = bmesh.new()
            bm.from_mesh(mesh)
            # Keep vertices belonging to left/right candlesticks (|cx|>0.42) or low trim (z<1.16)
            del_faces = []
            for f in bm.faces:
                c = f.calc_center_median()
                if abs(c.x) <= 0.42 and c.z >= 1.15:
                    del_faces.append(f)
            if del_faces:
                bmesh.ops.delete(bm, geom=del_faces, context='FACES')
            bm.to_mesh(mesh)
            bm.free()
            mesh.update()
            if len(mesh.polygons) == 0:
                bpy.data.meshes.remove(mesh)
                continue

        # Optional polygon decimation for high-poly repeated masonry templates
        if decimate_ratio is not None and len(mesh.polygons) > 250:
            tmp_obj = bpy.data.objects.new('_tmp_dec', mesh)
            scene.collection.objects.link(tmp_obj)
            mod = tmp_obj.modifiers.new('Decimate', 'DECIMATE')
            mod.ratio = decimate_ratio
            mod.use_collapse_triangulate = True
            deps = bpy.context.evaluated_depsgraph_get()
            new_mesh = bpy.data.meshes.new_from_object(tmp_obj.evaluated_get(deps))
            new_mesh.name = mesh.name + '_dec'
            scene.collection.objects.unlink(tmp_obj)
            bpy.data.objects.remove(tmp_obj, do_unlink=True)
            bpy.data.meshes.remove(mesh)
            mesh = new_mesh

        # Replace kit material & normalize box UVs
        target_mat = MAT_SLATE if (roof_recolor and 'slate' in src_mat.lower()) else map_kit_material(src_mat)
        if 'glass' in src_mat.lower() and ('nave-bay' in filename or 'aisle-bay' in filename):
            target_mat = MAT_GLASS
        if 'nave-vault' in filename or 'rib-vault' in filename:
            if 'gold' in src_mat.lower():
                target_mat = MAT_IRON  # replace bright gold ceiling boss with pewter-iron
        mesh.materials.clear()
        mesh.materials.append(target_mat)
        apply_box_uvs(mesh, scale=0.25)
        parts.append((mesh, oname))

    # Delete imported raw objects cleanly
    for o in imported:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    KIT_CACHE[cache_key] = parts
    return parts


def place_kit_instance(
    name: str,
    parts: list[tuple[bpy.types.Mesh, str]],
    loc: tuple[float, float, float],
    rot_z: float = 0.0,
    scale: tuple[float, float, float] = (S, S, S),
    col_key: str = '02_Exterior_Shell',
) -> bpy.types.Object:
    """Instantiate combined module parts baked cleanly at world location/rotation/scale."""
    mesh_objs = []
    mat_rot = Matrix.Rotation(rot_z, 4, 'Z')
    mat_scale = Matrix.Diagonal((*scale, 1.0))
    mat_trans = Matrix.Translation(loc)
    xf = mat_trans @ mat_rot @ mat_scale

    bm_all = bmesh.new()
    mats: list[bpy.types.Material] = []
    for mesh, _ in parts:
        base_mat = mesh.materials[0] if mesh.materials else MAT_ASHLAR
        if base_mat not in mats:
            mats.append(base_mat)
        midx = mats.index(base_mat)
        # Transform copy of submesh into combined bmesh and assign material index explicitly
        sub_bm = bmesh.new()
        sub_bm.from_mesh(mesh)
        bmesh.ops.transform(sub_bm, matrix=xf, verts=sub_bm.verts)
        tmp = bpy.data.meshes.new('_tmp_merge')
        sub_bm.to_mesh(tmp)
        sub_bm.free()
        prev_n = len(bm_all.faces)
        bm_all.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        bm_all.faces.ensure_lookup_table()
        for f in bm_all.faces[prev_n:]:
            f.material_index = midx

    final_mesh = bpy.data.meshes.new(name + '_mesh')
    bm_all.to_mesh(final_mesh)
    bm_all.free()
    apply_box_uvs(final_mesh, scale=0.25)
    for m in mats:
        final_mesh.materials.append(m)

    obj = bpy.data.objects.new(name, final_mesh)
    link_obj(obj, col_key)
    mesh_objs.append(obj)
    return obj


# ---------------------------------------------------------------------------
# 1. Forecourt Plaza, 4 Entry Steps, Cheek Balustrades, Portico Landing
# ---------------------------------------------------------------------------
def build_plaza_and_steps():
    # Decorative forecourt stone apron & pavers (proud by +1.2 cm over Backlund 0.16 pavement -> zero Z-fighting)
    make_box('Forecourt_Plaza_Base', (0.0, -3.50, 0.006), (22.6, 7.0, 0.012), MAT_ASHLAR, '01_Plaza_Steps')
    # Subtle beveled border runner & dark slate central ceremonial walkway along X in [-2.8, +2.8]
    make_box('Forecourt_Processional_Strip', (0.0, -3.50, 0.011), (5.6, 6.95, 0.012), MAT_TRIM, '01_Plaza_Steps')
    for sx in (-1.0, 1.0):
        make_box(f'Forecourt_Plinth_Kerbing_{"L" if sx < 0 else "R"}', (sx * 11.45, -3.50, 0.06), (0.35, 7.0, 0.12), MAT_TRIM, '01_Plaza_Steps', bevel=0.015)

    # 4 grand stone entrance steps: y in [0.0, 2.0], z rising 0.0 -> 0.64 (4 * 0.16 m)
    for i in range(4):
        y_center = 0.25 + i * 0.50
        top_z = (i + 1) * 0.16
        make_box(
            f'Entrance_Step_{i+1:02d}',
            (0.0, y_center, top_z * 0.5),
            (9.6, 0.50, top_z),
            MAT_TRIM if i % 2 == 0 else MAT_ASHLAR,
            '01_Plaza_Steps',
            bevel=0.012,
        )

    # Stepped granite cheek balustrades flanking stairs
    for sx in (-1.0, 1.0):
        side = 'West' if sx < 0 else 'East'
        make_box(f'Stair_Cheek_{side}', (sx * 5.15, 1.00, 0.56), (0.70, 2.15, 1.12), MAT_TRIM, '01_Plaza_Steps', bevel=0.02)
        make_box(f'Stair_Newel_Post_{side}', (sx * 5.15, -0.15, 0.72), (0.86, 0.86, 1.44), MAT_ASHLAR, '01_Plaza_Steps', bevel=0.025)

    # Continuous solid portico + cathedral structural floor plinth from y=2.0 to y=36.0 (x in [-10.5, +10.5])
    make_box('Cathedral_Foundation_Plinth', (0.0, 19.00, 0.295), (21.2, 34.2, 0.69), MAT_ASHLAR, '01_Plaza_Steps')

    # Interior dark polished slate & aisle runner finish inside church (y in [5.2, 28.5])
    make_box('Interior_Slate_Floor_Overlay', (0.0, 16.85, FLOOR_Z + 0.004), (19.6, 23.3, 0.008), MAT_FLOOR, '01_Plaza_Steps')
    make_box('Central_Aisle_Runner', (0.0, 16.85, FLOOR_Z + 0.009), (2.75, 23.1, 0.006), MAT_RUNNER, '01_Plaza_Steps')

    # Chancel steps (2 gentle steps at y=28.5..29.3 rising 0.64 -> 0.80 -> 0.96) + Sanctuary Dais (y=29.3..35.0)
    make_box('Chancel_Step_01', (0.0, 28.70, (FLOOR_Z + 0.16) * 0.5), (10.0, 0.42, FLOOR_Z + 0.16), MAT_TRIM, '01_Plaza_Steps', bevel=0.01)
    make_box('Sanctuary_Dais', (0.0, 32.10, CHANCEL_Z * 0.5), (10.4, 6.40, CHANCEL_Z), MAT_FLOOR, '01_Plaza_Steps', bevel=0.01)
    make_box('Sanctuary_Carpet', (0.0, 31.80, CHANCEL_Z + 0.005), (5.8, 5.20, 0.008), MAT_RUNNER, '01_Plaza_Steps')

    # Forecourt iron lantern posts (4 symmetrical Gothic lamps framing approach)
    lantern_parts = load_kit_parts('23050-lantern-post.glb')
    for idx, (lx, ly, rz) in enumerate([
        (-5.90, -0.40, 0.0), (5.90, -0.40, math.pi),
        (-9.40, -5.80, 0.0), (9.40, -5.80, math.pi),
    ], start=1):
        place_kit_instance(f'Forecourt_Lantern_{idx:02d}', lantern_parts, (lx, ly, 0.012), rot_z=rz, scale=(1.15, 1.15, 1.15), col_key='01_Plaza_Steps')


# ---------------------------------------------------------------------------
# 2. Exterior Shell & Twin Bell Towers & Vaults & Roofs
# ---------------------------------------------------------------------------
def build_exterior_and_towers():
    rose_parts = load_kit_parts('22941-rose-window-wall.glb', drop_gold_cross=True, rose_wall_cleanup=True)
    portal_frame_parts = [
        p for p in load_kit_parts('22956-portal-door.glb')
        if 'door-leaf-' not in p[1]
    ]
    tower_base_parts = load_kit_parts('22950-bell-tower-base.glb')
    tower_stage_parts = load_kit_parts('22947-bell-tower-stage.glb', decimate_ratio=0.45)
    tower_parapet_parts = load_kit_parts('22951-bell-tower-parapet.glb', decimate_ratio=0.36)
    spire_parts = load_kit_parts('22948-spire.glb', drop_gold_cross=True, roof_recolor=True)
    bell_parts = load_kit_parts('23017-bell.glb')

    nave_blind_parts = load_kit_parts('22935-nave-bay-blind.glb', decimate_ratio=0.60)
    nave_open_parts = load_kit_parts('22938-nave-bay.glb', decimate_ratio=0.60)
    aisle_parts = load_kit_parts('22937-aisle-bay.glb')
    buttress_parts = load_kit_parts('22936-flying-buttress.glb')
    nave_vault_parts = load_kit_parts('22954-rib-vault-tile-nave.glb', decimate_ratio=0.45)
    aisle_vault_parts = load_kit_parts('22955-rib-vault-tile.glb', decimate_ratio=0.45)
    nave_roof_parts = load_kit_parts('22967-nave-roof-bay.glb', roof_recolor=True)
    aisle_roof_parts = load_kit_parts('22968-aisle-roof-bay.glb', roof_recolor=True)

    # South Rose Window Facade + Portal Frame + Flanking Ashlar Reveal Jambs
    place_kit_instance('South_Rose_Window_Wall', rose_parts, (0.0, SOUTH_FACADE_Y, FLOOR_Z), rot_z=0.0, scale=(S, S, S), col_key='02_Exterior_Shell')
    place_kit_instance('Portal_Arch_Frame', portal_frame_parts, (0.0, PORTAL_Y, FLOOR_Z), rot_z=0.0, scale=(S_PORTAL, S, S_PORTAL), col_key='02_Exterior_Shell')
    for sx in (-1.0, 1.0):
        side = 'West' if sx < 0 else 'East'
        make_box(f'Portal_Reveal_Jamb_{side}', (sx * 2.18, PORTAL_Y + 0.10, FLOOR_Z + 2.45), (0.36, 0.95, 4.90), MAT_ASHLAR, '02_Exterior_Shell')
    # Black iron gable finial replacing removed cross at top of rose window gable
    make_box('South_Gable_Finial_Shaft', (0.0, SOUTH_FACADE_Y - 0.15, FLOOR_Z + 20.55), (0.14, 0.14, 1.35), MAT_IRON, '02_Exterior_Shell', bevel=0.02)

    # Twin Symmetrical Bell Towers (X = +/-7.65, Y = 5.60)
    h_stage = 4.06 * S
    for sx, tname in [(-1.0, 'Tower_West'), (1.0, 'Tower_East')]:
        tx, ty = sx * 7.65, 5.60
        place_kit_instance(f'{tname}_Base', tower_base_parts, (tx, ty, FLOOR_Z), rot_z=0.0, scale=(S, S, S), col_key='02_Exterior_Shell')
        place_kit_instance(f'{tname}_Stage_Lower', tower_stage_parts, (tx, ty, FLOOR_Z + h_stage), rot_z=0.0, scale=(S, S, S), col_key='02_Exterior_Shell')
        place_kit_instance(f'{tname}_Stage_Belfry', tower_stage_parts, (tx, ty, FLOOR_Z + 2 * h_stage), rot_z=0.0, scale=(S, S, S), col_key='02_Exterior_Shell')
        place_kit_instance(f'{tname}_Bell', bell_parts, (tx, ty, FLOOR_Z + 2 * h_stage + 0.55), rot_z=0.0, scale=(1.05, 1.05, 1.05), col_key='02_Exterior_Shell')
        # Solid belfry roof deck sealing the open-center parapet crown ring and seating the spire cleanly
        make_box(f'{tname}_Belfry_Deck', (tx, ty, FLOOR_Z + 3 * h_stage), (4.85, 4.85, 0.35), MAT_ASHLAR, '02_Exterior_Shell')
        place_kit_instance(f'{tname}_Parapet', tower_parapet_parts, (tx, ty, FLOOR_Z + 3 * h_stage), rot_z=0.0, scale=(S, S, S), col_key='02_Exterior_Shell')
        place_kit_instance(f'{tname}_Spire', spire_parts, (tx, ty, FLOOR_Z + 3 * h_stage + 0.15), rot_z=0.0, scale=(S, S, 1.15), col_key='02_Exterior_Shell')
        # Spire apex obsidian needle tip replacing removed gold cross
        make_box(f'{tname}_Spire_Finial', (tx, ty, FLOOR_Z + 3 * h_stage + 0.15 + 11.9 * 1.15 + 0.45), (0.12, 0.12, 1.10), MAT_IRON, '02_Exterior_Shell', bevel=0.02)

        # Solid masonry infill plugging south/north faces behind tower base & closing narthex side aisle south end (y=8.2)
        make_box(f'{tname}_Aisle_South_Closure', (sx * 7.60, 8.35, FLOOR_Z + 3.10), (5.50, 0.65, 6.20), MAT_ASHLAR, '02_Exterior_Shell')
        # Outer wall continuation from tower rear y=8.35 to Bay 1 aisle start y=10.5
        make_box(f'{tname}_Outer_Bay0_Wall', (sx * 10.10, 9.42, FLOOR_Z + 3.10), (0.70, 2.25, 6.20), MAT_ASHLAR, '02_Exterior_Shell')

    # Nave bays, Vaults, Roofs (6 bays y = 8.0..33.0) + Side Aisles (bays 1..5, y = 13.0..33.0)
    NAVE_SCALE = (S, S, 1.35)
    ROOF_SCALE = (S, S, 1.38)
    for b_idx, by in enumerate(BAY_Y_CENTERS):
        # West & East nave arcade walls at X = +/-5.0
        parts_nave = nave_blind_parts if b_idx == 0 else nave_open_parts
        place_kit_instance(f'Nave_West_Bay_{b_idx}', parts_nave, (-5.00, by, FLOOR_Z), rot_z=-math.pi / 2, scale=NAVE_SCALE, col_key='02_Exterior_Shell')
        place_kit_instance(f'Nave_East_Bay_{b_idx}', parts_nave, (5.00, by, FLOOR_Z), rot_z=math.pi / 2, scale=NAVE_SCALE, col_key='02_Exterior_Shell')

        # Nave rib vault + pitched slate roof above
        place_kit_instance(f'Nave_Vault_{b_idx}', nave_vault_parts, (0.0, by, FLOOR_Z + 10.50), rot_z=math.pi / 2, scale=(S, S, S), col_key='02_Exterior_Shell')
        place_kit_instance(f'Nave_Roof_{b_idx}', nave_roof_parts, (0.0, by, FLOOR_Z + 10.80), rot_z=math.pi / 2, scale=ROOF_SCALE, col_key='02_Exterior_Shell')

        if b_idx >= 1:
            # Side aisle outer stained-glass walls at X = +/-10.0
            place_kit_instance(f'Aisle_West_Bay_{b_idx}', aisle_parts, (-10.00, by, FLOOR_Z), rot_z=-math.pi / 2, scale=(S, S, S), col_key='02_Exterior_Shell')
            place_kit_instance(f'Aisle_East_Bay_{b_idx}', aisle_parts, (10.00, by, FLOOR_Z), rot_z=math.pi / 2, scale=(S, S, S), col_key='02_Exterior_Shell')

            # Side aisle rib vaults + lean-to slate roofs
            place_kit_instance(f'Aisle_West_Vault_{b_idx}', aisle_vault_parts, (-7.50, by, FLOOR_Z + 4.90), rot_z=0.0, scale=(S, S, S), col_key='02_Exterior_Shell')
            place_kit_instance(f'Aisle_East_Vault_{b_idx}', aisle_vault_parts, (7.50, by, FLOOR_Z + 4.90), rot_z=0.0, scale=(S, S, S), col_key='02_Exterior_Shell')

            place_kit_instance(f'Aisle_West_Roof_{b_idx}', aisle_roof_parts, (-5.10, by, FLOOR_Z + 4.95), rot_z=-math.pi / 2, scale=(S, 1.56, S), col_key='02_Exterior_Shell')
            place_kit_instance(f'Aisle_East_Roof_{b_idx}', aisle_roof_parts, (5.10, by, FLOOR_Z + 4.95), rot_z=math.pi / 2, scale=(S, 1.56, S), col_key='02_Exterior_Shell')

    # Flying buttresses along nave bay piers (y = 10.5, 15.5, 20.5, 25.5, 30.5)
    # 22936 spans X in [0, 3.2]: high arch tip sits at X=0 (nave wall), heavy pier stands at X=+3.2 (outer wall)
    for pi, py in enumerate([10.5, 15.5, 20.5, 25.5, 30.5], start=1):
        place_kit_instance(f'Flying_Buttress_West_{pi}', buttress_parts, (-5.10, py, FLOOR_Z), rot_z=math.pi, scale=(1.55, 1.15, 1.20), col_key='02_Exterior_Shell')
        place_kit_instance(f'Flying_Buttress_East_{pi}', buttress_parts, (5.10, py, FLOOR_Z), rot_z=0.0, scale=(1.55, 1.15, 1.20), col_key='02_Exterior_Shell')

    # North closures of side aisles (y = 35.4) so exterior rain/sky never enters side aisles
    for sx, sname in [(-1.0, 'West'), (1.0, 'East')]:
        make_box(f'Aisle_North_Closure_{sname}', (sx * 7.60, NORTH_WALL_Y + 0.45, FLOOR_Z + 3.15), (5.50, 0.90, 6.30), MAT_ASHLAR, '02_Exterior_Shell')

    # Solid black stone corner square piers along nave arcade so collision & visual columns match cleanly
    for py in [10.5, 15.5, 20.5, 25.5, 30.5]:
        for sx in (-1.0, 1.0):
            side = 'W' if sx < 0 else 'E'
            make_box(f'Nave_Pier_Plinth_{side}_{py:.1f}', (sx * 5.00, py, FLOOR_Z + 0.45), (1.02, 1.02, 0.90), MAT_TRIM, '02_Exterior_Shell', bevel=0.02)


# ---------------------------------------------------------------------------
# 3. Animated Double Portal Doors (`Door_Left` & `Door_Right`)
# ---------------------------------------------------------------------------
def build_portal_doors():
    path = KIT_DIR / '22956-portal-door.glb'
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    imported = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()

    def build_door_leaf(name: str, prefix: str, hinge_loc: tuple[float, float, float], unscaled_hinge_x: float, open_deg: float) -> bpy.types.Object:
        bm_all = bmesh.new()
        mats: list[bpy.types.Material] = []
        shift = Matrix.Translation((-unscaled_hinge_x, 0.0, 0.0))
        scale_m = Matrix.Diagonal((S_PORTAL, S, S_PORTAL, 1.0))

        for o in imported:
            if o.type != 'MESH' or not o.name.lower().startswith(prefix):
                continue
            src_mat = o.data.materials[0].name if o.data.materials else 'timber'
            tmat = map_kit_material(src_mat)
            if tmat not in mats:
                mats.append(tmat)
            midx = mats.index(tmat)

            mcopy = o.data.copy()
            mcopy.transform(scale_m @ shift @ o.matrix_world)
            sb = bmesh.new()
            sb.from_mesh(mcopy)
            tmp = bpy.data.meshes.new('_tmp_d')
            sb.to_mesh(tmp)
            sb.free()
            bpy.data.meshes.remove(mcopy)
            prev_n = len(bm_all.faces)
            bm_all.from_mesh(tmp)
            bpy.data.meshes.remove(tmp)
            bm_all.faces.ensure_lookup_table()
            for f in bm_all.faces[prev_n:]:
                f.material_index = midx

        leaf_mesh = bpy.data.meshes.new(name + '_mesh')
        bm_all.to_mesh(leaf_mesh)
        bm_all.free()
        apply_box_uvs(leaf_mesh, scale=0.6)
        for m in mats:
            leaf_mesh.materials.append(m)

        door_obj = bpy.data.objects.new(name, leaf_mesh)
        door_obj.location = hinge_loc
        door_obj.rotation_mode = 'XYZ'
        door_obj.rotation_euler = (0.0, 0.0, 0.0)
        link_obj(door_obj, '03_Portal_Doors')

        # Build two independent NLA tracks (`Door_Open` and `Door_Close`) on this door
        door_obj.animation_data_create()
        open_rad = math.radians(open_deg)

        act_open = bpy.data.actions.new(f'{name}_Door_Open_Action')
        fc_open = act_open.fcurves.new(data_path='rotation_euler', index=2)
        k0 = fc_open.keyframe_points.insert(0, 0.0)
        k1 = fc_open.keyframe_points.insert(DOOR_FRAMES, open_rad)
        k0.interpolation = k1.interpolation = 'BEZIER'

        trk_open = door_obj.animation_data.nla_tracks.new()
        trk_open.name = 'Door_Open'
        strip_open = trk_open.strips.new('Door_Open', 0, act_open)
        strip_open.extrapolation = 'NOTHING'

        act_close = bpy.data.actions.new(f'{name}_Door_Close_Action')
        fc_close = act_close.fcurves.new(data_path='rotation_euler', index=2)
        c0 = fc_close.keyframe_points.insert(0, open_rad)
        c1 = fc_close.keyframe_points.insert(DOOR_FRAMES, 0.0)
        c0.interpolation = c1.interpolation = 'BEZIER'

        trk_close = door_obj.animation_data.nla_tracks.new()
        trk_close.name = 'Door_Close'
        strip_close = trk_close.strips.new('Door_Close', 0, act_close)
        strip_close.extrapolation = 'NOTHING'

        # Leave rest pose CLOSED (active action None)
        door_obj.animation_data.action = None
        door_obj.rotation_euler = (0.0, 0.0, 0.0)
        return door_obj

    door_left = build_door_leaf('Door_Left', 'door-leaf-west', (-1.5 * S_PORTAL, PORTAL_Y, FLOOR_Z), -1.5, +DOOR_OPEN_DEG)
    door_right = build_door_leaf('Door_Right', 'door-leaf-east', (1.5 * S_PORTAL, PORTAL_Y, FLOOR_Z), +1.5, -DOOR_OPEN_DEG)

    for o in imported:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    return door_left, door_right


# ---------------------------------------------------------------------------
# 4. North Sanctuary Solid Front Wall + 7 Recessed Starlight Apertures
# ---------------------------------------------------------------------------
def build_sanctuary_front_wall_and_starlights():
    # Main solid gable wall at Y in [35.0, 36.2], X in [-5.6, +5.6], Z from 0.64 up to pitched gable peak 18.8
    bm = bmesh.new()
    y0, y1 = NORTH_WALL_Y, NORTH_WALL_Y + 1.20
    z_base = FLOOR_Z
    z_eave = FLOOR_Z + 12.20
    z_peak = FLOOR_Z + 18.60
    x_half = 5.60

    front_profile = [
        (-x_half, y0, z_base),
        (x_half, y0, z_base),
        (x_half, y0, z_eave),
        (0.0, y0, z_peak),
        (-x_half, y0, z_eave),
    ]
    back_profile = [
        (-x_half, y1, z_base),
        (x_half, y1, z_base),
        (x_half, y1, z_eave),
        (0.0, y1, z_peak),
        (-x_half, y1, z_eave),
    ]
    fv = [bm.verts.new(p) for p in front_profile]
    bv = [bm.verts.new(p) for p in back_profile]
    # Note front face normal should point -Y (into interior)
    bm.faces.new(fv)
    bm.faces.new(list(reversed(bv)))
    for i in range(5):
        j = (i + 1) % 5
        bm.faces.new([fv[i], bv[i], bv[j], fv[j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    wall_mesh = bpy.data.meshes.new('Cathedral_Sanctuary_FrontWall_mesh')
    bm.to_mesh(wall_mesh)
    bm.free()
    apply_box_uvs(wall_mesh, scale=0.45)
    wall_mesh.materials.append(MAT_ASHLAR)
    wall_obj = bpy.data.objects.new('Cathedral_Sanctuary_FrontWall', wall_mesh)
    link_obj(wall_obj, '04_Sanctuary_Walls')

    # Punch 7 real cylindrical light apertures cleanly using EXACT Boolean DIFFERENCE
    cutters = []
    for star_name, mat_name, (sx, sz), radius in STARLIGHT_SPECS:
        cmesh = bpy.data.meshes.new(f'_cut_{star_name}')
        cbm = bmesh.new()
        # Cylinder aligned along Y through [34.7, 36.5]
        bmesh.ops.create_cone(
            cbm,
            cap_ends=True,
            cap_tris=False,
            segments=24,
            radius1=radius,
            radius2=radius,
            depth=2.0,
            matrix=Matrix.Translation((sx, NORTH_WALL_Y + 0.60, sz)) @ Matrix.Rotation(math.pi / 2, 4, 'X'),
        )
        cbm.to_mesh(cmesh)
        cbm.free()
        cobj = bpy.data.objects.new(f'_cut_{star_name}', cmesh)
        scene.collection.objects.link(cobj)
        cutters.append(cobj)

        mod = wall_obj.modifiers.new(name=f'Hole_{star_name}', type='BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.solver = 'EXACT'
        mod.object = cobj

    # Apply all boolean modifiers cleanly into final mesh
    bpy.context.view_layer.objects.active = wall_obj
    for mod in list(wall_obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for cobj in cutters:
        cm = cobj.data
        bpy.data.objects.remove(cobj, do_unlink=True)
        bpy.data.meshes.remove(cm)
    apply_box_uvs(wall_obj.data, scale=0.25)

    # Verify via raycast that every aperture is genuinely open through the stone wall!
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    hole_clearance = {}
    for star_name, _, (sx, sz), _ in STARLIGHT_SPECS:
        hit, *_ = wall_obj.ray_cast(
            wall_obj.matrix_world.inverted() @ Vector((sx, NORTH_WALL_Y - 0.5, sz)),
            Vector((0.0, 1.0, 0.0)),
            distance=2.5,
            depsgraph=deps,
        )
        hole_clearance[star_name] = not hit
        if hit:
            raise RuntimeError(f'Sanctuary hole boolean failed to open clear passage for {star_name} at ({sx}, {sz})')

    # Decorative carved Gothic blind arch moldings + stone oculus collars + recessed StarLight discs
    for sx in (-4.85, -2.55, 2.55, 4.85):
        make_box(f'Sanctuary_Pilaster_{sx:+.2f}', (sx, NORTH_WALL_Y - 0.14, FLOOR_Z + 5.4), (0.36, 0.28, 10.6), MAT_TRIM, '04_Sanctuary_Walls', bevel=0.02)
    make_box('Sanctuary_Stringcourse', (0.0, NORTH_WALL_Y - 0.12, 7.55), (10.2, 0.24, 0.28), MAT_TRIM, '04_Sanctuary_Walls', bevel=0.02)

    # Exterior North Buttresses framing the gable cleanly
    for sx in (-5.3, 5.3):
        make_box(f'North_Exterior_Buttress_{"W" if sx < 0 else "E"}', (sx, NORTH_WALL_Y + 1.55, FLOOR_Z + 5.8), (0.95, 1.05, 11.6), MAT_TRIM, '04_Sanctuary_Walls', bevel=0.03)
    make_box('North_Gable_Capping_Ridge', (0.0, NORTH_WALL_Y + 0.60, z_peak + 0.35), (0.28, 1.45, 0.70), MAT_IRON, '04_Sanctuary_Walls', bevel=0.02)

    for star_name, mat_name, (sx, sz), radius in STARLIGHT_SPECS:
        # Chamfered stone oculus collar inside wall face
        collar_mesh = bpy.data.meshes.new(f'{star_name}_Collar_mesh')
        cbm = bmesh.new()
        segs = 24
        r_in, r_out = radius - 0.005, radius + 0.075
        ring_f_in, ring_f_out = [], []
        ring_b_in, ring_b_out = [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            ca, sa = math.cos(a), math.sin(a)
            ring_f_in.append(cbm.verts.new((sx + r_in * ca, NORTH_WALL_Y - 0.06, sz + r_in * sa)))
            ring_f_out.append(cbm.verts.new((sx + r_out * ca, NORTH_WALL_Y - 0.01, sz + r_out * sa)))
            ring_b_in.append(cbm.verts.new((sx + r_in * ca, NORTH_WALL_Y + 0.25, sz + r_in * sa)))
            ring_b_out.append(cbm.verts.new((sx + r_out * ca, NORTH_WALL_Y + 0.25, sz + r_out * sa)))
        for i in range(segs):
            j = (i + 1) % segs
            cbm.faces.new([ring_f_out[i], ring_f_out[j], ring_f_in[j], ring_f_in[i]])
            cbm.faces.new([ring_f_in[i], ring_f_in[j], ring_b_in[j], ring_b_in[i]])
        bmesh.ops.recalc_face_normals(cbm, faces=cbm.faces)
        cbm.to_mesh(collar_mesh)
        cbm.free()
        apply_box_uvs(collar_mesh, scale=1.0)
        collar_mesh.materials.append(MAT_TRIM)
        link_obj(bpy.data.objects.new(f'{star_name}_Collar', collar_mesh), '04_Sanctuary_Walls')

        # Dedicated StarLight_01..07 luminous aperture disc inside the stone tunnel
        smesh = bpy.data.meshes.new(f'{star_name}_mesh')
        sbm = bmesh.new()
        bmesh.ops.create_circle(sbm, cap_ends=True, radius=radius - 0.012, segments=20)
        # Rotate to face -Y (south into sanctuary), local origin centered at aperture
        bmesh.ops.rotate(sbm, verts=sbm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
        sbm.to_mesh(smesh)
        sbm.free()
        apply_box_uvs(smesh, scale=1.0)
        smesh.materials.append(STARLIGHT_MATS[mat_name])
        sobj = bpy.data.objects.new(star_name, smesh)
        sobj.location = (sx, NORTH_WALL_Y + 0.35, sz)
        link_obj(sobj, '07_StarLights')

    return hole_clearance


# ---------------------------------------------------------------------------
# 5. Dark Sacred Emblem (3D sculpted Evernight Crescent + Starry Field)
# ---------------------------------------------------------------------------
def build_dark_sacred_emblem():
    emblem_y = NORTH_WALL_Y - 0.14
    emblem_z = 5.55

    # 1. Heavy blackened-iron outer ring bezel + 8 cardinal spurs
    ring_mesh = bpy.data.meshes.new('Dark_Sacred_Emblem_Bezel_mesh')
    bm = bmesh.new()
    segs = 40
    r_in, r_out = 1.22, 1.38
    d = 0.14
    v_fi, v_fo, v_bi, v_bo = [], [], [], []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        v_fi.append(bm.verts.new((r_in * ca, -d * 0.5, r_in * sa)))
        v_fo.append(bm.verts.new((r_out * ca, -d * 0.5, r_out * sa)))
        v_bi.append(bm.verts.new((r_in * ca, +d * 0.5, r_in * sa)))
        v_bo.append(bm.verts.new((r_out * ca, +d * 0.5, r_out * sa)))
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new([v_fo[i], v_fo[j], v_fi[j], v_fi[i]])
        bm.faces.new([v_bi[i], v_bi[j], v_bo[j], v_bo[i]])
        bm.faces.new([v_fo[i], v_bo[i], v_bo[j], v_fo[j]])
        bm.faces.new([v_fi[j], v_bi[j], v_bi[i], v_fi[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ring_mesh)
    bm.free()
    apply_box_uvs(ring_mesh)
    ring_mesh.materials.append(MAT_IRON)
    ring_obj = bpy.data.objects.new('Dark_Sacred_Emblem_Bezel', ring_mesh)
    ring_obj.location = (0.0, emblem_y, emblem_z)
    link_obj(ring_obj, '06_Sacred_Emblem')

    # 2. Recessed Obsidian Darkness Backing Disc
    disc_mesh = bpy.data.meshes.new('Dark_Sacred_Emblem_Field_mesh')
    dbm = bmesh.new()
    bmesh.ops.create_cone(
        dbm,
        cap_ends=True,
        cap_tris=False,
        segments=36,
        radius1=1.24,
        radius2=1.24,
        depth=0.06,
        matrix=Matrix.Rotation(math.pi / 2, 4, 'X'),
    )
    dbm.to_mesh(disc_mesh)
    dbm.free()
    apply_box_uvs(disc_mesh)
    disc_mesh.materials.append(MAT_EMBLEM_FIELD)
    disc_obj = bpy.data.objects.new('Cathedral_Dark_Sacred_Emblem', disc_mesh)
    disc_obj.location = (0.0, emblem_y + 0.02, emblem_z)
    link_obj(disc_obj, '06_Sacred_Emblem')

    # 3. 3D Crimson Crescent Moon (`半轮绯红之月`) via inner-offset smooth extrusion
    moon_mesh = bpy.data.meshes.new('Dark_Sacred_Emblem_Crescent_mesh')
    mbm = bmesh.new()
    # Parametric crescent boundary (outer radius R1=0.78, inner circle center (0.26, 0.05), R2=0.63)
    pts_2d = []
    # Sweep outer arc from top-ish cusp to bottom-ish cusp
    n_arc = 28
    R1 = 0.78
    cx, cz, R2 = 0.26, 0.05, 0.63
    c_dist = math.hypot(cx, cz)
    base_ang = math.atan2(cz, cx)
    cos_a = (R1 ** 2 + c_dist ** 2 - R2 ** 2) / (2.0 * R1 * c_dist)
    half_span = math.acos(max(-0.99, min(0.99, cos_a)))
    a_start = base_ang + half_span
    a_end = base_ang - half_span + 2.0 * math.pi
    for i in range(n_arc + 1):
        t = i / n_arc
        a = a_start + (a_end - a_start) * t
        pts_2d.append((R1 * math.cos(a), R1 * math.sin(a)))
    # Return along inner cutout circle from bottom intersection back to top intersection
    p_bot = pts_2d[-1]
    p_top = pts_2d[0]
    b_start = math.atan2(p_bot[1] - cz, p_bot[0] - cx)
    b_end = math.atan2(p_top[1] - cz, p_top[0] - cx)
    if b_end > b_start:
        b_end -= 2.0 * math.pi
    for i in range(1, n_arc):
        t = i / n_arc
        b = b_start + (b_end - b_start) * t
        pts_2d.append((cx + R2 * math.cos(b), cz + R2 * math.sin(b)))

    m_front = [mbm.verts.new((px, -0.055, pz)) for px, pz in pts_2d]
    m_back = [mbm.verts.new((px, +0.02, pz)) for px, pz in pts_2d]
    # Build quad strips between matching outer/inner boundary indices if concave, or safe fan/strip pairs:
    n_tot = len(pts_2d)
    for k in range(n_arc):
        # Connect outer edge k..k+1 cleanly to opposing inner arc edge!
        i_o0 = k
        i_o1 = k + 1
        # Inner points run reverse from index n_arc .. 2*n_arc-1
        i_i0 = n_tot - 1 - k if k < n_arc - 1 else 0
        i_i1 = n_tot - 2 - k if k < n_arc - 2 else (0 if k == n_arc - 1 else n_tot - 1)
        if k == 0:
            mbm.faces.new([m_front[0], m_front[1], m_front[n_tot - 1]])
            mbm.faces.new([m_back[n_tot - 1], m_back[1], m_back[0]])
        elif k == n_arc - 1:
            idx_in = n_arc + 1
            mbm.faces.new([m_front[k], m_front[k + 1], m_front[idx_in]])
            mbm.faces.new([m_back[idx_in], m_back[k + 1], m_back[k]])
        else:
            oi0, oi1 = k, k + 1
            ii0 = n_tot - k
            ii1 = n_tot - 1 - k
            mbm.faces.new([m_front[oi0], m_front[oi1], m_front[ii1], m_front[ii0]])
            mbm.faces.new([m_back[ii0], m_back[ii1], m_back[oi1], m_back[oi0]])
    # Extruded side wall around entire crescent contour
    for k in range(n_tot):
        kn = (k + 1) % n_tot
        mbm.faces.new([m_front[k], m_back[k], m_back[kn], m_front[kn]])
    bmesh.ops.recalc_face_normals(mbm, faces=mbm.faces)
    mbm.to_mesh(moon_mesh)
    mbm.free()
    apply_box_uvs(moon_mesh)
    moon_mesh.materials.append(MAT_EMBLEM_MOON)
    moon_obj = bpy.data.objects.new('Dark_Sacred_Emblem_Crescent', moon_mesh)
    moon_obj.location = (0.0, emblem_y - 0.04, emblem_z)
    link_obj(moon_obj, '06_Sacred_Emblem')

    # 4. Inlaid Silver-Pewter Starry Dots & 4-Point Stars inside the Dark Field
    star_mesh = bpy.data.meshes.new('Dark_Sacred_Emblem_Stars_mesh')
    sbm = bmesh.new()
    star_coords = [
        (0.42, 0.56, 0.115),
        (0.72, 0.24, 0.095),
        (0.38, -0.02, 0.135),
        (0.74, -0.34, 0.095),
        (0.30, -0.58, 0.105),
        (0.94, 0.02, 0.085),
        (0.04, 0.96, 0.090),
        (-0.82, 0.54, 0.085),
        (-0.78, -0.58, 0.085),
    ]
    for sx, sz, sr in star_coords:
        # Crisp 4-point faceted star diamond relief
        r_mid = sr * 0.32
        ring_v = []
        for idx in range(8):
            ang = idx * (math.pi / 4.0)
            rad = sr if idx % 2 == 0 else r_mid
            ring_v.append(sbm.verts.new((sx + rad * math.cos(ang), -0.045, sz + rad * math.sin(ang))))
        apex = sbm.verts.new((sx, -0.075, sz))
        back = sbm.verts.new((sx, +0.015, sz))
        for idx in range(8):
            jn = (idx + 1) % 8
            sbm.faces.new([ring_v[idx], ring_v[jn], apex])
            sbm.faces.new([ring_v[jn], ring_v[idx], back])
    bmesh.ops.recalc_face_normals(sbm, faces=sbm.faces)
    sbm.to_mesh(star_mesh)
    sbm.free()
    apply_box_uvs(star_mesh)
    star_mesh.materials.append(MAT_EMBLEM_STARS)
    star_obj = bpy.data.objects.new('Dark_Sacred_Emblem_Stars', star_mesh)
    star_obj.location = (0.0, emblem_y - 0.03, emblem_z)
    link_obj(star_obj, '06_Sacred_Emblem')


# ---------------------------------------------------------------------------
# 6. Full Interior Furnishings (Pews, Altar, Confessionals, Pulpit, Chandeliers, Donation Box, Murals)
# ---------------------------------------------------------------------------
def build_interior_furnishings():
    pew_parts = load_kit_parts('22999-pew.glb')
    altar_parts = load_kit_parts('23002-altar.glb', altar_cleanup=True)
    confessional_parts = load_kit_parts('23004-confessional.glb')
    pulpit_parts = load_kit_parts('23000-pulpit.glb')
    lectern_parts = load_kit_parts('23005-lectern.glb')
    candelabra_parts = load_kit_parts('23003-candelabra.glb')
    chandelier_parts = load_kit_parts('23013-iron-chandelier.glb', decimate_ratio=0.55)

    # 1. Narthex Murals (mounted flush on west & east Narthex blind walls x = +/-4.18, y = 8.0)
    for sx, sname in [(-1.0, 'West'), (1.0, 'East')]:
        mx = sx * 4.18
        make_box(f'Narthex_Mural_Frame_{sname}', (mx, 8.00, FLOOR_Z + 3.00), (0.14, 3.20, 2.30), MAT_IRON, '05_Interior_Furnishings', bevel=0.02)
        c_offset = +0.08 if sx < 0 else -0.08
        canvas = make_box(f'Narthex_Mural_Canvas_{sname}', (mx + c_offset, 8.00, FLOOR_Z + 3.00), (0.04, 2.94, 2.04), MAT_MURAL, '05_Interior_Furnishings')
        set_flat_box_uv(canvas.data)

    # 2. Black Oak & Wrought-Iron Donation Box near entrance-nave pillar
    make_box('Donation_Box_Plinth', (-3.85, 9.85, FLOOR_Z + 0.55), (0.58, 0.58, 1.10), MAT_TIMBER, '05_Interior_Furnishings', bevel=0.02)
    make_box('Donation_Box_Slotted_Cap', (-3.85, 9.85, FLOOR_Z + 1.14), (0.66, 0.66, 0.08), MAT_IRON, '05_Interior_Furnishings', bevel=0.015)

    # 3. 10 Nave Pews (5 rows x 2 sides) facing NORTH (+Y) toward Altar (rotated pi around Z!)
    pew_y_rows = [12.20, 15.00, 17.80, 20.60, 23.40]
    for r_idx, py in enumerate(pew_y_rows, start=1):
        for sx, sname in [(-1.0, 'West'), (1.0, 'East')]:
            place_kit_instance(
                f'Pew_{sname}_Row{r_idx:02d}',
                pew_parts,
                (sx * 2.86, py, FLOOR_Z),
                rot_z=math.pi,  # kneeler/front (-Y) rotates to +Y (facing North Altar!)
                scale=(0.95, 1.0, 1.0),
                col_key='05_Interior_Furnishings',
            )

    # 4. 4 Side-Aisle Confessionals (facing nave +/-X)
    for c_idx, cy in enumerate([13.00, 23.00], start=1):
        place_kit_instance(f'Confessional_West_{c_idx}', confessional_parts, (-8.85, cy, FLOOR_Z), rot_z=math.pi / 2, scale=(1.0, 1.0, 1.0), col_key='05_Interior_Furnishings')
        place_kit_instance(f'Confessional_East_{c_idx}', confessional_parts, (8.85, cy, FLOOR_Z), rot_z=-math.pi / 2, scale=(1.0, 1.0, 1.0), col_key='05_Interior_Furnishings')

    # 5. Raised Sanctuary Altar (cross stripped, keeps candlesticks & crimson cloth facing South -Y) + Lectern + Pulpit + Candelabras
    place_kit_instance('Sanctuary_Altar', altar_parts, (0.0, 32.85, CHANCEL_Z), rot_z=0.0, scale=(1.15, 1.15, 1.15), col_key='05_Interior_Furnishings')
    place_kit_instance('Sanctuary_Candelabra_West', candelabra_parts, (-2.65, 33.40, CHANCEL_Z), rot_z=0.0, scale=(1.15, 1.15, 1.15), col_key='05_Interior_Furnishings')
    place_kit_instance('Sanctuary_Candelabra_East', candelabra_parts, (2.65, 33.40, CHANCEL_Z), rot_z=0.0, scale=(1.15, 1.15, 1.15), col_key='05_Interior_Furnishings')
    place_kit_instance('Chancel_Lectern', lectern_parts, (2.60, 29.85, CHANCEL_Z), rot_z=0.0, scale=(0.95, 0.95, 0.95), col_key='05_Interior_Furnishings')
    place_kit_instance('Nave_Pulpit', pulpit_parts, (-4.10, 27.60, FLOOR_Z), rot_z=math.pi, scale=(1.0, 1.0, 1.0), col_key='05_Interior_Furnishings')

    # 6. Overhead Wrought-Iron Chandeliers (high in upper nave bays 1 & 2 only so sanctuary StarLights & Emblem stay completely unobstructed)
    for idx, cy in enumerate([13.00, 20.50], start=1):
        place_kit_instance(f'Nave_Chandelier_{idx:02d}', chandelier_parts, (0.0, cy, FLOOR_Z + 9.20), rot_z=0.0, scale=(0.95, 0.95, 0.95), col_key='05_Interior_Furnishings')


# ---------------------------------------------------------------------------
# 7. Walkable Floor Mesh (`Cathedral_WalkFloor`) + Named Empty Anchors + JSON Collision
# ---------------------------------------------------------------------------
def build_anchors_and_collision(hole_clearance: dict[str, bool]):
    # Walkable floor surface quads in cathedral local coords (submerged 5 mm beneath top render surfaces to avoid Z-fighting; hidden in Cycle renders & Three.js visual pass)
    # Every quad has constant Z (`maxY - minY == 0` in glTF) so RoamWorld step-slab floor checks never fail!
    walk_slabs = [
        # (name, xmin, xmax, ymin, ymax, z_local)
        ('Forecourt_Slab', -11.50, 11.50, -7.00, 0.00, 0.012),
        ('Step_01_Tread', -4.75, 4.75, 0.00, 0.50, 0.160),
        ('Step_02_Tread', -4.75, 4.75, 0.50, 1.00, 0.320),
        ('Step_03_Tread', -4.75, 4.75, 1.00, 1.50, 0.480),
        ('Step_04_Tread', -4.75, 4.75, 1.50, 2.00, 0.640),
        ('Portico_Slab', -10.40, 10.40, 2.00, 4.80, FLOOR_Z),
        ('Portal_Threshold_Slab', -2.00, 2.00, 4.80, 5.80, FLOOR_Z),
        ('Narthex_Floor', -4.35, 4.35, 5.80, 10.20, FLOOR_Z),
        ('Nave_Floor', -4.45, 4.45, 10.20, 28.50, FLOOR_Z),
        ('Aisle_West_Floor', -9.55, -4.40, 8.50, 34.80, FLOOR_Z),
        ('Aisle_East_Floor', 4.40, 9.55, 8.50, 34.80, FLOOR_Z),
        ('Chancel_Step_01_Tread', -4.45, 4.45, 28.50, 28.92, FLOOR_Z + 0.16),
        ('Sanctuary_Dais_Floor', -4.95, 4.95, 28.92, 34.70, CHANCEL_Z),
    ]

    wf_mesh = bpy.data.meshes.new('Cathedral_WalkFloor_mesh')
    bm = bmesh.new()
    floors_local_tri: list[float] = []
    floors_world_gltf: list[float] = []

    def to_world_gltf(xb: float, yb: float, zb: float) -> tuple[float, float, float]:
        wx = xb + SITE_ORIGIN_BLENDER.x
        wy = yb + SITE_ORIGIN_BLENDER.y
        wz = zb + SITE_ORIGIN_BLENDER.z
        return (round(wx, 4), round(wz, 4), round(-wy, 4))

    for _, x0, x1, y0, y1, z in walk_slabs:
        z_mesh = z - 0.006
        v0 = bm.verts.new((x0, y0, z_mesh))
        v1 = bm.verts.new((x1, y0, z_mesh))
        v2 = bm.verts.new((x1, y1, z_mesh))
        v3 = bm.verts.new((x0, y1, z_mesh))
        bm.faces.new([v0, v1, v2, v3])

        # Record upward triangles (two tris per quad): (x0,y0), (x1,y0), (x1,y1) and (x0,y0), (x1,y1), (x0,y1)
        for p_a, p_b, p_c in [
            ((x0, y0, z), (x1, y0, z), (x1, y1, z)),
            ((x0, y0, z), (x1, y1, z), (x0, y1, z)),
        ]:
            # Remember glTF CCW winding when Y up & Z = -y_b: check cross((b-a),(c-a)).y > 0!
            # In world glTF: (x0, -y0) -> (x1, -y0) -> (x1, -y1): d1=(+dx,0,0), d2=(+dx,0,-dy) -> d1 x d2 = (0, +dx*dy, 0) -> ny > 0!
            # Swap winding carefully: (+X) x (-Z) = +Y in right-handed (X,Y,Z)! Wait: i x (-k) = +j!
            ga, gb, gc = to_world_gltf(*p_a), to_world_gltf(*p_b), to_world_gltf(*p_c)
            floors_world_gltf.extend([*ga, *gb, *gc])
            floors_local_tri.extend([*p_a, *p_b, *p_c])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(wf_mesh)
    bm.free()
    apply_box_uvs(wf_mesh, scale=0.25)
    wf_mesh.materials.append(MAT_FLOOR)
    wf_obj = bpy.data.objects.new('Cathedral_WalkFloor', wf_mesh)
    link_obj(wf_obj, '08_Anchors_Collider')

    # Named EMPTY anchors (trigger volumes & cutscene camera poses)
    anchors = {
        'Trigger_Church_Door': (0.0, 4.10, FLOOR_Z),
        'Trigger_Hall_Entry': (0.0, 10.50, FLOOR_Z),
        'Trigger_Altar_Sanctuary': (0.0, 30.20, CHANCEL_Z),
        'Cam_Cutscene_Door': (0.0, 1.30, 2.25),
        'Cam_Cutscene_Sanctuary': (0.0, 21.50, 2.85),
        'Cam_Cutscene_StarLight': (0.0, 25.00, 3.80),
    }
    for aname, aloc in anchors.items():
        emp = bpy.data.objects.new(aname, None)
        emp.empty_display_type = 'PLAIN_AXES'
        emp.empty_display_size = 0.6
        emp.location = aloc
        link_obj(emp, '08_Anchors_Collider')

    # 2D Solid Bounding Boxes in Blender local (xmin, xmax, ymin, ymax, top_z_local, name, toggleable)
    solid_defs = [
        # Outer walls & towers
        (-10.45, -4.85, 2.80, 8.40, 34.0, 'Tower_West', False),
        (4.85, 10.45, 2.80, 8.40, 34.0, 'Tower_East', False),
        (-5.65, -2.01, 4.10, 6.00, 21.5, 'South_Facade_West', False),
        (2.01, 5.65, 4.10, 6.00, 21.5, 'South_Facade_East', False),
        (-2.01, 0.00, 4.92, 5.32, 4.6, 'Portal_Door_Left', True),
        (0.00, 2.01, 4.92, 5.32, 4.6, 'Portal_Door_Right', True),
        # Narthex flanking blind walls
        (-5.60, -4.38, 5.50, 10.50, 12.0, 'Narthex_Wall_West', False),
        (4.38, 5.60, 5.50, 10.50, 12.0, 'Narthex_Wall_East', False),
        # Narthex / tower north closures
        (-10.45, -4.45, 8.00, 8.70, 7.0, 'Aisle_South_Closure_West', False),
        (4.45, 10.45, 8.00, 8.70, 7.0, 'Aisle_South_Closure_East', False),
        # Side aisle outer walls + north closures
        (-11.40, -9.52, 8.30, 35.80, 7.0, 'Aisle_Outer_Wall_West', False),
        (9.52, 11.40, 8.30, 35.80, 7.0, 'Aisle_Outer_Wall_East', False),
        (-10.50, -4.45, 34.80, 36.20, 7.0, 'Aisle_North_Closure_West', False),
        (4.45, 10.50, 34.80, 36.20, 7.0, 'Aisle_North_Closure_East', False),
        # Sanctuary Front Wall
        (-5.80, 5.80, 34.75, 36.30, 19.5, 'Sanctuary_Front_Wall', False),
        # Stair cheek balustrades & forecourt bollards
        (-5.55, -4.75, -0.58, 2.15, 2.0, 'Stair_Cheek_West', False),
        (4.75, 5.55, -0.58, 2.15, 2.0, 'Stair_Cheek_East', False),
        # Interior props & furnishings
        (-4.20, -3.50, 9.50, 10.20, 1.8, 'Donation_Box', False),
        (-9.50, -8.25, 11.80, 14.20, 3.6, 'Confessional_West_1', False),
        (-9.50, -8.25, 21.80, 24.20, 3.6, 'Confessional_West_2', False),
        (8.25, 9.50, 11.80, 14.20, 3.6, 'Confessional_East_1', False),
        (8.25, 9.50, 21.80, 24.20, 3.6, 'Confessional_East_2', False),
        (-4.95, -3.20, 26.75, 28.45, 3.2, 'Nave_Pulpit', False),
        (1.80, 3.40, 29.40, 30.30, 2.8, 'Chancel_Lectern', False),
        (-1.52, 1.52, 32.10, 33.60, 3.2, 'Sanctuary_Altar', False),
        (-3.15, -2.15, 32.90, 33.90, 2.8, 'Candelabra_West', False),
        (2.15, 3.15, 32.90, 33.90, 2.8, 'Candelabra_East', False),
    ]
    # Individual nave arcade square piers (leaves 3.85 m arch passage open between bays!)
    for py in (10.5, 15.5, 20.5, 25.5, 30.5):
        solid_defs.append((-5.55, -4.45, py - 0.55, py + 0.55, 12.0, f'Nave_Pier_West_{py:.1f}', False))
        solid_defs.append((4.45, 5.55, py - 0.55, py + 0.55, 12.0, f'Nave_Pier_East_{py:.1f}', False))

    # Individual pews (leaving center 3.0 m walkway & side passages clear)
    for r_idx, py in enumerate([12.20, 15.00, 17.80, 20.60, 23.40], start=1):
        solid_defs.append((-4.18, -1.54, py - 0.32, py + 0.48, 2.0, f'Pew_West_{r_idx:02d}', False))
        solid_defs.append((1.54, 4.18, py - 0.32, py + 0.48, 2.0, f'Pew_East_{r_idx:02d}', False))

    # Lantern pedestals
    for idx, (lx, ly) in enumerate([(-5.90, -0.40), (5.90, -0.40), (-9.40, -5.80), (9.40, -5.80)], start=1):
        solid_defs.append((lx - 0.28, lx + 0.28, ly - 0.28, ly + 0.28, 3.0, f'Lantern_Post_{idx:02d}', False))

    solids_world = []
    for x0, x1, y0, y1, top_local, sname, toggleable in solid_defs:
        # World glTF rectangle polygon (in XZ plane, z_gltf = -(y_b + 42.0))
        wx0, wx1 = round(x0 + SITE_ORIGIN_BLENDER.x, 4), round(x1 + SITE_ORIGIN_BLENDER.x, 4)
        wz_south = round(-(y0 + SITE_ORIGIN_BLENDER.y), 4)
        wz_north = round(-(y1 + SITE_ORIGIN_BLENDER.y), 4)
        entry = {
            'name': sname,
            'points': [[wx0, wz_south], [wx1, wz_south], [wx1, wz_north], [wx0, wz_north]],
            'top': round(top_local + SITE_ORIGIN_BLENDER.z, 4),
        }
        if toggleable:
            entry['toggleable'] = True
        solids_world.append(entry)

    # Convert anchor dict to world glTF as well
    anchors_gltf = {
        k: [round(v[0] + SITE_ORIGIN_BLENDER.x, 4), round(v[2] + SITE_ORIGIN_BLENDER.z, 4), round(-(v[1] + SITE_ORIGIN_BLENDER.y), 4)]
        for k, v in anchors.items()
    }
    starlights_gltf = {
        s_name: [round(sx + SITE_ORIGIN_BLENDER.x, 4), round(sz + SITE_ORIGIN_BLENDER.z, 4), round(-(NORTH_WALL_Y + 0.35 + SITE_ORIGIN_BLENDER.y), 4)]
        for s_name, _, (sx, sz), _ in STARLIGHT_SPECS
    }

    collision_doc = {
        'site_origin_blender': [SITE_ORIGIN_BLENDER.x, SITE_ORIGIN_BLENDER.y, SITE_ORIGIN_BLENDER.z],
        'site_origin_gltf': [SITE_ORIGIN_BLENDER.x, SITE_ORIGIN_BLENDER.z, -SITE_ORIGIN_BLENDER.y],
        'anchors_gltf': anchors_gltf,
        'starlights_gltf': starlights_gltf,
        'solids': solids_world,
        'floors': floors_world_gltf,
    }
    (VAL_DIR / 'cathedral-collision.json').write_text(json.dumps(collision_doc, indent=2), encoding='utf-8')
    return anchors, hole_clearance


# ---------------------------------------------------------------------------
# Assemble Cathedral & Export
# ---------------------------------------------------------------------------
build_plaza_and_steps()
build_exterior_and_towers()
door_left_obj, door_right_obj = build_portal_doors()
hole_clearance = build_sanctuary_front_wall_and_starlights()
build_dark_sacred_emblem()
build_interior_furnishings()
anchors_dict, _ = build_anchors_and_collision(hole_clearance)

# Purge all unused cached meshes/images from initial GLB imports before saving/exporting
bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
bpy.context.view_layer.update()

# Compute stats
all_mesh_objs = [o for o in scene.objects if o.type == 'MESH']
total_tris = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in all_mesh_objs)
min_v = Vector((1e9, 1e9, 1e9))
max_v = Vector((-1e9, -1e9, -1e9))
for o in all_mesh_objs:
    mw = o.matrix_world
    for v in o.bound_box:
        wv = mw @ Vector(v)
        for i in range(3):
            min_v[i] = min(min_v[i], wv[i])
            max_v[i] = max(max_v[i], wv[i])

# Save .blend source
blend_path = ROOT / 'saint-samuel-cathedral.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

# Ensure door rest pose is strictly CLOSED before exporting GLB
scene.frame_set(0)
door_left_obj.rotation_euler = (0.0, 0.0, 0.0)
door_right_obj.rotation_euler = (0.0, 0.0, 0.0)
bpy.context.view_layer.update()

# Export clean GLB (no tangents needed without normal maps -> much smaller payload; JPEG image compression)
glb_path = ROOT / 'saint-samuel-cathedral.glb'
export_kwargs = dict(
    filepath=str(glb_path),
    export_format='GLB',
    use_selection=False,
    export_apply=False,
    export_yup=True,
    export_materials='EXPORT',
    export_normals=True,
    export_tangents=False,
    export_texcoords=True,
    export_animations=True,
    export_animation_mode='NLA_TRACKS',
    export_nla_strips=True,
    export_def_bones=False,
    export_image_format='JPEG',
)
gltf_rna_props = bpy.ops.export_scene.gltf.get_rna_type().properties
if 'export_image_quality' in gltf_rna_props:
    export_kwargs['export_image_quality'] = 88
bpy.ops.export_scene.gltf(**export_kwargs)

# Repair zero-length tangents on UV-degenerate vertices directly in exported GLB
glb_bytes = bytearray(glb_path.read_bytes())
json_len = struct.unpack_from('<I', glb_bytes, 12)[0]
gltf_doc = json.loads(glb_bytes[20:20 + json_len])
bin_start = 20 + json_len + 8
seen_tangents = set()
fixed_tangents = 0


def _read_acc(acc_idx: int):
    acc = gltf_doc['accessors'][acc_idx]
    bv = gltf_doc['bufferViews'][acc['bufferView']]
    return bin_start + bv.get('byteOffset', 0) + acc.get('byteOffset', 0), bv.get('byteStride', 16 if acc['type'] == 'VEC4' else 12), acc['count']


for m in gltf_doc.get('meshes', []):
    for prim in m.get('primitives', []):
        attrs = prim.get('attributes', {})
        if 'TANGENT' not in attrs or attrs['TANGENT'] in seen_tangents:
            continue
        seen_tangents.add(attrs['TANGENT'])
        t_off, t_stride, count = _read_acc(attrs['TANGENT'])
        n_off, n_stride, _ = _read_acc(attrs['NORMAL'])
        for i in range(count):
            at = t_off + t_stride * i
            x, y, z, w = struct.unpack_from('<4f', glb_bytes, at)
            if math.sqrt(x * x + y * y + z * z) > 1e-8:
                continue
            nx, ny, nz = struct.unpack_from('<3f', glb_bytes, n_off + n_stride * i)
            axis = min(range(3), key=lambda k: abs((nx, ny, nz)[k]))
            t = (0.0, nz, -ny) if axis == 0 else ((-nz, 0.0, nx) if axis == 1 else (ny, -nx, 0.0))
            tl = math.sqrt(sum(v * v for v in t)) or 1.0
            struct.pack_into('<4f', glb_bytes, at, *[v / tl for v in t], -1.0 if w < 0 else 1.0)
            fixed_tangents += 1

glb_path.write_bytes(glb_bytes)

# Clean temporary texture cache files now that images are packed in .blend & GLB
for f in TEX_CACHE.glob('*.png'):
    f.unlink()
try:
    TEX_CACHE.rmdir()
except OSError:
    pass

report = {
    'blend_path': str(blend_path),
    'glb_path': str(glb_path),
    'glb_bytes': len(glb_bytes),
    'glb_mib': round(len(glb_bytes) / (1024 * 1024), 3),
    'total_tris': total_tris,
    'mesh_objects': len(all_mesh_objs),
    'local_bbox_blender': {'min': [round(v, 4) for v in min_v], 'max': [round(v, 4) for v in max_v]},
    'world_bbox_blender': {
        'min': [round(min_v[i] + SITE_ORIGIN_BLENDER[i], 4) for i in range(3)],
        'max': [round(max_v[i] + SITE_ORIGIN_BLENDER[i], 4) for i in range(3)],
    },
    'zero_length_tangents_repaired': fixed_tangents,
    'starlight_raycast_open': hole_clearance,
    'extensions_used': gltf_doc.get('extensionsUsed', []),
    'extensions_required': gltf_doc.get('extensionsRequired', []),
    'gltf_animations': [a.get('name') for a in gltf_doc.get('animations', [])],
    'gltf_images': len(gltf_doc.get('images', [])),
    'gltf_materials': len(gltf_doc.get('materials', [])),
    'anchors': sorted(anchors_dict.keys()),
}
(VAL_DIR / 'cathedral-build-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print('BUILD_SAINT_SAMUEL_OK', json.dumps(report, indent=2), flush=True)
