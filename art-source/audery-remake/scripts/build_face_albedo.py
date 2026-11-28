#!/usr/bin/env python3
"""
Generate harmonized 2048x2048 Audrey Hall face PBR maps (Albedo, Normal, Roughness)
directly from 3D_ScanStore_Free+Head/Textures/JPG/Face/Face_{Albedo,Normal,Roughness}.jpg.

Key features:
  - Youthful warm-porcelain complexion harmonized to body `Porcelain warm skin`
  - Softened freckles/pores while retaining realistic skin microstructure
  - Softened golden-brown brow under-tint & delicate rosy cheek blush
  - Exact UV-aligned lip region (Head.obj / Female Average Head.obj identical UV ring:
    upper vermilion py=1044..1080, true closed contact seam py=1080, lower vermilion py=1080..1116)
  - Preserves authentic photogrammetry vertical lip creases & organic Cupid's bow border
  - Preserves 88% lip normal detail while softening skin normal to 45%
  - Satin-dewy lip roughness (~0.26..0.31) vs soft porcelain skin (~0.42..0.56)

Usage:
  tmp/sky-fog/venv/bin/python art-source/audery-remake/scripts/build_face_albedo.py \
      art-source/audery-remake/3D_ScanStore_Free+Head/Textures/JPG/Face \
      art-source/audery-remake/textures
"""
import os
import sys
import numpy as np
from PIL import Image, ImageFilter

SRC_ARG = sys.argv[1] if len(sys.argv) > 1 else "art-source/audery-remake/3D_ScanStore_Free+Head/Textures/JPG/Face"
OUT_ARG = sys.argv[2] if len(sys.argv) > 2 else "art-source/audery-remake/textures"

# Backward-compatible: accept either directory or direct Face_Albedo.jpg / audrey_face_albedo.jpg paths
if os.path.isdir(SRC_ARG):
    SRC_DIR = SRC_ARG
else:
    SRC_DIR = os.path.dirname(os.path.abspath(SRC_ARG))

if OUT_ARG.lower().endswith((".jpg", ".jpeg", ".png")):
    OUT_DIR = os.path.dirname(os.path.abspath(OUT_ARG))
    ALB_OUT = OUT_ARG
else:
    OUT_DIR = OUT_ARG
    ALB_OUT = os.path.join(OUT_DIR, "audrey_face_albedo.jpg")

NRM_OUT = os.path.join(OUT_DIR, "audrey_face_normal.jpg")
RGH_OUT = os.path.join(OUT_DIR, "audrey_face_roughness.jpg")
os.makedirs(OUT_DIR, exist_ok=True)

src_alb = Image.open(os.path.join(SRC_DIR, "Face_Albedo.jpg")).convert("RGB").resize((2048, 2048), Image.Resampling.LANCZOS)
src_nrm = Image.open(os.path.join(SRC_DIR, "Face_Normal.jpg")).convert("RGB").resize((2048, 2048), Image.Resampling.LANCZOS)
src_rgh = Image.open(os.path.join(SRC_DIR, "Face_Roughness.jpg")).convert("L").resize((2048, 2048), Image.Resampling.LANCZOS)

arr = np.array(src_alb, dtype=np.float32)
h, w, _ = arr.shape
yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
valid = (arr.max(axis=2) > 8.0).astype(np.float32)

# 1. Exact UV-aligned lip mask extracted from real scan chromaticity + anatomical UV envelope
#    Verified from Head.obj & Female Average Head.obj (identical UV map, max_uv_diff = 0.0):
#    upper vermilion py=1044..1080, true lip contact seam py=1080, lower vermilion py=1080..1116
skin_above = arr[995:1032, 940:1108].mean(axis=(0, 1))
skin_below = arr[1135:1168, 940:1108].mean(axis=(0, 1))
skin_ref = 0.5 * (skin_above + skin_below)

r_ch, g_ch = arr[..., 0], arr[..., 1]
rg_diff = (r_ch - g_ch) - (skin_ref[0] - skin_ref[1])
lum_drop = skin_ref.mean() - arr.mean(axis=2)
raw_chroma = np.clip((rg_diff * 0.9 + lum_drop * 0.55 - 8.0) / 24.0, 0.0, 1.0)

u_x = (xx - 1024.0) / 106.0
au = np.abs(u_x)
seam_y = 1080.0 - 2.0 * np.clip(au**2, 0.0, 1.2)
dy = yy - seam_y

upper_env = 36.0 * np.power(np.clip(1.0 - (au / 1.04)**2.2, 0.0, 1.0), 0.72) * (1.0 - 0.14 * np.exp(-(au / 0.16)**2))
lower_env = 38.0 * np.power(np.clip(1.0 - (au / 1.02)**2.2, 0.0, 1.0), 0.78)

in_env = np.where(
    dy <= 0.0,
    np.clip((upper_env - np.abs(dy) + 5.0) / 10.0, 0.0, 1.0),
    np.clip((lower_env - np.abs(dy) + 5.0) / 10.0, 0.0, 1.0),
)
in_env *= np.clip((1.05 - au) / 0.12, 0.0, 1.0)

lip_mask_raw = np.clip(0.58 * raw_chroma * in_env + 0.62 * np.power(in_env, 1.35), 0.0, 1.0)
lip_mask = np.array(
    Image.fromarray((lip_mask_raw * 255.0).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius=2.0)),
    dtype=np.float32,
) / 255.0
lip_mask = np.clip(lip_mask * in_env, 0.0, 1.0)

# 2. Frequency separation & warm porcelain skin harmonization matching `Porcelain warm skin`
low = np.array(src_alb.filter(ImageFilter.GaussianBlur(radius=9.0)), dtype=np.float32)
mid = np.array(src_alb.filter(ImageFilter.GaussianBlur(radius=2.2)), dtype=np.float32)
detail = (mid - low) * 0.28 + (arr - mid) * 0.35
smooth_skin = np.clip(low + detail, 0.0, 255.0)

ref_patch = smooth_skin[700:820, 920:1128]
src_mean = ref_patch.mean(axis=(0, 1))
target_porcelain = np.array([228.0, 184.0, 160.0], dtype=np.float32)

gain = target_porcelain / np.maximum(src_mean, 1.0)
porcelain = smooth_skin * (0.42 + 0.58 * gain[None, None, :])
porcelain = porcelain * 0.72 + target_porcelain[None, None, :] * 0.28
neck_w = np.clip((yy - 1180.0) / 140.0, 0.0, 1.0)[..., None]
neck_target = np.array([224.0, 182.0, 158.0], dtype=np.float32)
porcelain = porcelain * (1.0 - 0.50 * neck_w) + neck_target[None, None, :] * (0.50 * neck_w)

out = porcelain.copy()

# 3. Soften dark scan eyebrows into subtle warm golden-brown base
for sx in (-1.0, 1.0):
    bx = (xx - (1024.0 + sx * 145.0)) / 92.0
    by = (yy - 676.0) / 36.0
    brow_m = np.exp(-0.5 * (bx**2 + by**2))
    brow_tint = np.array([196.0, 156.0, 126.0], dtype=np.float32)
    out = out * (1.0 - 0.55 * brow_m[..., None]) + brow_tint[None, None, :] * (0.55 * brow_m[..., None])

# 4. Delicate warm peach-rose cheek blush
blush_rgb = np.array([232.0, 154.0, 146.0], dtype=np.float32)
for sx in (-1.0, 1.0):
    cx = (xx - (1024.0 + sx * 215.0)) / 105.0
    cy = (yy - 930.0) / 80.0
    b_m = np.exp(-0.5 * (cx**2 + cy**2)) * 0.20
    out = out * (1.0 - b_m[..., None]) + blush_rgb[None, None, :] * (b_m[..., None])

# 5. Brighten neutral-scan dark mouth-corner shadows slightly so smiling corners stay fresh & youthful
skin_local = np.array([226.0, 182.0, 158.0], dtype=np.float32)
for sx in (-1.0, 1.0):
    kx = (xx - (1024.0 + sx * 116.0)) / 24.0
    ky = (yy - 1081.0) / 18.0
    cm = np.exp(-0.5 * (kx**2 + ky**2)) * (1.0 - lip_mask) * 0.55
    out = out * (1.0 - cm[..., None]) + skin_local[None, None, :] * cm[..., None]

# 6. Authentic-crease aristocratic rose-petal lips aligned strictly to py=1080 seam
lip_low = np.array(src_alb.filter(ImageFilter.GaussianBlur(radius=6.0)), dtype=np.float32)
lip_hf = arr - lip_low

lip_outer_rgb = np.array([212.0, 118.0, 118.0], dtype=np.float32)
lip_mid_rgb   = np.array([196.0,  86.0,  94.0], dtype=np.float32)
lip_inner_rgb = np.array([156.0,  54.0,  66.0], dtype=np.float32)

inner_grad = np.exp(-0.5 * (dy / 13.0)**2) * np.clip(1.0 - (au / 1.02)**2.4, 0.0, 1.0)
mid_grad   = np.exp(-0.5 * (dy / 26.0)**2) * np.clip(1.0 - (au / 1.04)**2.2, 0.0, 1.0)

target_lip = (
    lip_outer_rgb[None, None, :] * (1.0 - 0.55 * mid_grad[..., None])
    + lip_mid_rgb[None, None, :] * (0.55 * mid_grad[..., None])
)
target_lip = target_lip * (1.0 - 0.42 * inner_grad[..., None]) + lip_inner_rgb[None, None, :] * (0.42 * inner_grad[..., None])

gap_suppress = 1.0 - 0.85 * np.exp(-0.5 * (dy / 4.2)**2)
lip_with_detail = np.clip(target_lip + lip_hf * (0.62 * gap_suppress[..., None]), 0.0, 255.0)

# Delicate natural closed-mouth contact line at TRUE seam py=1080
true_seam = np.exp(-0.5 * (dy / 1.8)**2) * np.clip(1.0 - (au / 1.02)**3.0, 0.0, 1.0)
seam_rgb = np.array([108.0, 38.0, 48.0], dtype=np.float32)
lip_with_detail = lip_with_detail * (1.0 - 0.36 * true_seam[..., None]) + seam_rgb[None, None, :] * (0.36 * true_seam[..., None])

# Subtle porcelain vermilion highlight just above upper Cupid's bow ridge
cupid_hi = np.exp(-0.5 * ((dy + upper_env + 2.5) / 3.5)**2) * np.exp(-0.5 * (au / 0.55)**2) * (dy < -10.0)
out = np.clip(out + cupid_hi[..., None] * 6.0, 0.0, 255.0)

alpha_lip = (lip_mask * 0.94)[..., None]
out = out * (1.0 - alpha_lip) + lip_with_detail * alpha_lip
out = np.where(valid[..., None] > 0.5, out, 0.0)
assert np.isfinite(out).all(), "NaN/Inf detected in generated face albedo!"
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(ALB_OUT, quality=94)

# 7. Enhanced Face Normal: keep 88% authentic lip creases & vermilion ridge while softening skin to 45%
nrm_arr = np.array(src_nrm, dtype=np.float32)
neutral_nrm = np.array([128.0, 128.0, 255.0], dtype=np.float32)
nrm_strength = 0.45 * (1.0 - lip_mask) + 0.88 * lip_mask
nrm_strength = nrm_strength * (1.0 - 0.45 * np.exp(-0.5 * (dy / 3.5)**2) * lip_mask)
nrm_out_arr = neutral_nrm[None, None, :] + (nrm_arr - neutral_nrm[None, None, :]) * nrm_strength[..., None]
Image.fromarray(np.clip(nrm_out_arr, 0, 255).astype(np.uint8)).save(NRM_OUT, quality=92)

# 8. Enhanced Face Roughness: satin-dewy lips (0.26..0.31) vs soft porcelain skin (0.42..0.56)
rgh_arr = np.array(src_rgh, dtype=np.float32) / 255.0
skin_rgh = 0.42 + 0.14 * rgh_arr
pillow_gloss = np.exp(-0.5 * ((dy - 14.0) / 14.0)**2) * np.exp(-0.5 * (au / 0.55)**2)
lip_rgh = 0.31 - 0.05 * pillow_gloss
rgh_final = skin_rgh * (1.0 - lip_mask) + lip_rgh * lip_mask
Image.fromarray(np.clip(rgh_final * 255.0, 0, 255).astype(np.uint8)).save(RGH_OUT, quality=92)

print(f"Saved 2048x2048 face PBR maps:\n  {ALB_OUT}\n  {NRM_OUT}\n  {RGH_OUT}")
