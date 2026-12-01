#!/usr/bin/env python3
"""
Reproducible mastering pipeline for Return to 1349 Ending CG (v2).

Inputs:
  - art-source/ending-cg/raw-clips/shot01_ending_v2.mp4  (v2: 7.5-head mid-thigh Audrey + 7 starlight beams)
  - art-source/ending-cg/raw-clips/shot02_ending_v2.mp4  (v2: official Black Emperor symbol + silent mime close-up)
  - art-source/ending-cg/raw-clips/shot03_ending_v2.mp4  (v2: official Black Emperor symbol ripple dissolve -> kf04)
  - art-source/ending-cg/raw-clips/shot03_ending.mp4     (audio-only reuse: clean mechanical pocket-watch restart)
  - art-source/ending-cg/raw-clips/shot04_ending.mp4     (100% reused: morning infirmary & sleeping Daisy)
  - art-source/ending-cg/raw-clips/shot05_ending.mp4     (100% reused: Audrey closing pocket watch & winter window)
  - art-source/return-to-1349/logo-return-to-1349.png
  - art-source/audio/H01_prayer_hall_ambience_loop.wav
  - art-source/audio/sfx-rain-light-ambience-loop.mp3
  - art-source/audio/H03_altar_resonance.wav
  - art-source/audio/H02_starlight_chime.wav

Outputs (atomic write via temporary staging directory):
  - art-source/ending-cg/return-to-1349-ending-master.mp4
    (1920x1080, 24fps, H.264 High@4.1 CRF 16 + AAC-LC 192k, bt709, +faststart, ~-16 LUFS)
  - tmp/cos-upload/video/ending-cg-1349.mp4
    (1280x720, 24fps, H.264 High@3.1 2-pass VBR 2400k + AAC-LC 128k, bt709, +faststart, ~-16 LUFS)
"""

import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
CG_DIR = ROOT / "art-source" / "ending-cg"
RAW_DIR = CG_DIR / "raw-clips"
SHOT01_V2 = RAW_DIR / "shot01_ending_v2.mp4"
SHOT02_V2 = RAW_DIR / "shot02_ending_v2.mp4"
SHOT03_V2 = RAW_DIR / "shot03_ending_v2.mp4"
SHOT03_TICK_SRC = RAW_DIR / "shot03_ending.mp4"
SHOT04_REUSE = RAW_DIR / "shot04_ending.mp4"
SHOT05_REUSE = RAW_DIR / "shot05_ending.mp4"

OVERLAY_DIR = CG_DIR / "overlays"
WORK_DIR = CG_DIR / "work"
MASTER_OUT = CG_DIR / "return-to-1349-ending-master.mp4"
RUNTIME_OUT = ROOT / "tmp" / "cos-upload" / "video" / "ending-cg-1349.mp4"

LOGO_SRC = ROOT / "art-source" / "return-to-1349" / "logo-return-to-1349.png"
H01_WAV = ROOT / "art-source" / "audio" / "H01_prayer_hall_ambience_loop.wav"
RAIN_MP3 = ROOT / "art-source" / "audio" / "sfx-rain-light-ambience-loop.mp3"
H03_WAV = ROOT / "art-source" / "audio" / "H03_altar_resonance.wav"
H02_WAV = ROOT / "art-source" / "audio" / "H02_starlight_chime.wav"

W, H = 1920, 1080
FPS = 24
TOTAL_DUR = 33.50


def run(cmd, check=True, capture=False):
    print(">>", " ".join(str(c) for c in cmd), flush=True)
    return subprocess.run(
        [str(c) for c in cmd],
        check=check,
        capture_output=capture,
        text=True,
    )


def build_logo_overlay() -> Path:
    """Build pure-black tail official Return to 1349 Logo ONLY (zero subtitles, zero extra text)."""
    OVERLAY_DIR.mkdir(parents=True, exist_ok=True)
    logo_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    logo = Image.open(LOGO_SRC).convert("RGBA")
    target_w = 1040
    target_h = int(round(logo.height * (target_w / logo.width)))
    logo_resized = logo.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # Subtle restrained warm-gold outer glow on pure black
    alpha_mask = logo_resized.getchannel("A")
    logo_glow = Image.new("RGBA", (target_w, target_h), (218, 186, 118, 70))
    logo_glow.putalpha(alpha_mask)
    logo_glow = logo_glow.filter(ImageFilter.GaussianBlur(14))

    lx = (W - target_w) // 2
    ly = (H - target_h) // 2
    logo_canvas.alpha_composite(logo_glow, (lx, ly))
    logo_canvas.alpha_composite(logo_resized, (lx, ly))
    logo_path = OVERLAY_DIR / "logo-ending.png"
    logo_canvas.save(logo_path)
    return logo_path


def _detect_iris_centers(arr: np.ndarray) -> tuple[float, float, float, float]:
    R, G, B = arr[..., 0], arr[..., 1], arr[..., 2]
    greenness = G - 0.5 * (R + B)
    ly0, lx0 = np.unravel_index(np.argmax(greenness[180:320, 500:615]), (140, 115))
    ry0, rx0 = np.unravel_index(np.argmax(greenness[180:320, 665:780]), (140, 115))
    return 500.0 + lx0, 180.0 + ly0, 665.0 + rx0, 180.0 + ry0


def _smooth_porcelain_frame(
    img_pil: Image.Image,
    lex: float,
    ley: float,
    rex: float,
    rey: float,
    grain: np.ndarray,
) -> Image.Image:
    """Landmark-protected porcelain skin retouch: eliminates cheek/nose freckles while preserving 100% eye/lash/brow/lip/lace sharpness."""
    arr = np.asarray(img_pil, dtype=np.float32)
    fh, fw, _ = arr.shape
    R, G, B = arr[..., 0], arr[..., 1], arr[..., 2]
    Y = 0.299 * R + 0.587 * G + 0.114 * B

    is_skin = (
        (Y > 75) & (Y < 245) &
        (R > G) & (R > B + 4) &
        ((R - B) < 95) &
        (G > B - 10)
    ).astype(np.float32)

    yy, xx = np.mgrid[0:fh, 0:fw].astype(np.float32)
    cx = 0.5 * (lex + rex)
    ey = 0.5 * (ley + rey)
    iod = max(140.0, rex - lex)

    # Tight protective exclusion masks for sharp facial features
    excl_l_eye = (((xx - lex) / (0.31 * iod)) ** 2 + ((yy - ley) / (0.145 * iod)) ** 2) < 1.0
    excl_r_eye = (((xx - rex) / (0.31 * iod)) ** 2 + ((yy - rey) / (0.145 * iod)) ** 2) < 1.0
    excl_l_brow = (((xx - lex) / (0.36 * iod)) ** 2 + ((yy - (ley - 0.24 * iod)) / (0.11 * iod)) ** 2) < 1.0
    excl_r_brow = (((xx - rex) / (0.36 * iod)) ** 2 + ((yy - (rey - 0.24 * iod)) / (0.11 * iod)) ** 2) < 1.0
    excl_mouth = (((xx - cx) / (0.38 * iod)) ** 2 + ((yy - (ey + 1.01 * iod)) / (0.19 * iod)) ** 2) < 1.0
    excl_nostr = (((xx - cx) / (0.19 * iod)) ** 2 + ((yy - (ey + 0.67 * iod)) / (0.095 * iod)) ** 2) < 1.0

    face_oval = (((xx - cx) / (1.05 * iod)) ** 2 + ((yy - (ey + 0.32 * iod)) / (1.28 * iod)) ** 2) < 1.0
    freckle_zone = (
        ((((xx - (lex - 0.02 * iod)) / (0.48 * iod)) ** 2 + ((yy - (ley + 0.42 * iod)) / (0.35 * iod)) ** 2) < 1.0) |
        ((((xx - (rex + 0.02 * iod)) / (0.48 * iod)) ** 2 + ((yy - (rey + 0.42 * iod)) / (0.35 * iod)) ** 2) < 1.0) |
        ((((xx - cx) / (0.28 * iod)) ** 2 + ((yy - (ey + 0.34 * iod)) / (0.38 * iod)) ** 2) < 1.0)
    )

    safe_skin = face_oval & (~excl_l_eye) & (~excl_r_eye) & (~excl_l_brow) & (~excl_r_brow) & (~excl_mouth) & (~excl_nostr)
    m_all = np.asarray(
        Image.fromarray((safe_skin.astype(np.float32) * is_skin * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(7)),
        dtype=np.float32,
    ) / 255.0
    m_frk = np.asarray(
        Image.fromarray(((freckle_zone & safe_skin).astype(np.float32) * is_skin * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(8)),
        dtype=np.float32,
    ) / 255.0

    max_env = np.asarray(
        img_pil.filter(ImageFilter.MaxFilter(size=7)).filter(ImageFilter.GaussianBlur(radius=7)),
        dtype=np.float32,
    )
    smooth_base = np.asarray(img_pil.filter(ImageFilter.GaussianBlur(radius=11)), dtype=np.float32)
    porcelain = smooth_base * 0.74 + max_env * 0.26

    base_y = 0.299 * smooth_base[..., 0] + 0.587 * smooth_base[..., 1] + 0.114 * smooth_base[..., 2]
    diff_y = np.abs(base_y - Y)
    edge_guard = np.exp(-((diff_y / 42.0) ** 2))

    w1 = (m_all * edge_guard * 0.45)[..., None]
    w2 = (m_frk * edge_guard * 0.96)[..., None]

    out = arr * (1.0 - w1) + (smooth_base + grain * 0.5) * w1
    out = out * (1.0 - w2) + (porcelain + grain) * w2
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def build_clean_shot02() -> Path:
    """Apply smooth porcelain face retouch strictly to Shot 2 v2's post-cut Audrey close-up frames."""
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    clean_mp4 = WORK_DIR / "shot02_ending_v2_clean.mp4"

    with TemporaryDirectory(prefix="shot02-clean-", dir=WORK_DIR) as td_str:
        td = Path(td_str)
        raw_frames = td / "raw"
        out_frames = td / "out"
        raw_frames.mkdir()
        out_frames.mkdir()

        run([
            "ffmpeg", "-hide_banner", "-nostdin", "-y",
            "-i", SHOT02_V2,
            "-fps_mode", "passthrough",
            raw_frames / "f_%04d.png",
        ])

        frame_paths = sorted(raw_frames.glob("f_*.png"))
        if not frame_paths:
            raise RuntimeError("No frames extracted from Shot 2 v2.")

        # Detect exact hard cut from basalt altar -> Audrey close-up
        prev_thumb = None
        cut_idx = 0
        max_mad = -1.0
        for idx, fp in enumerate(frame_paths):
            thumb = np.asarray(Image.open(fp).convert("RGB").resize((320, 180)), dtype=np.float32)
            if prev_thumb is not None:
                mad = float(np.mean(np.abs(thumb - prev_thumb)))
                if mad > max_mad:
                    max_mad = mad
                    cut_idx = idx
            prev_thumb = thumb

        print(f"Shot 2 v2 detected cut at frame {cut_idx + 1}/{len(frame_paths)} (t={cut_idx / FPS:.3f}s, MAD={max_mad:.2f})", flush=True)

        # Pass 1 on close-up frames: detect raw eye centers then temporally median-smooth to avoid jitter
        raw_coords = []
        for fp in frame_paths[cut_idx:]:
            arr = np.asarray(Image.open(fp).convert("RGB"), dtype=np.float32)
            raw_coords.append(_detect_iris_centers(arr))
        coords_arr = np.array(raw_coords, dtype=np.float32)
        smooth_coords = np.copy(coords_arr)
        n_face = len(coords_arr)
        for i in range(n_face):
            lo = max(0, i - 3)
            hi = min(n_face, i + 4)
            smooth_coords[i] = np.median(coords_arr[lo:hi], axis=0)

        # Fixed subtle spatial film grain (consistent across frames, zero temporal shimmer)
        sample_img = Image.open(frame_paths[cut_idx]).convert("RGB")
        fw, fh = sample_img.size
        rng = np.random.default_rng(1349)
        grain = rng.normal(0.0, 0.65, size=(fh, fw, 1)).astype(np.float32)

        for idx, fp in enumerate(frame_paths):
            dst = out_frames / fp.name
            if idx < cut_idx:
                dst.symlink_to(fp)
            else:
                lex, ley, rex, rey = smooth_coords[idx - cut_idx]
                img = Image.open(fp).convert("RGB")
                cleaned = _smooth_porcelain_frame(img, float(lex), float(ley), float(rex), float(rey), grain)
                cleaned.save(dst)

        # Re-encode near-losslessly (CRF 12) preserving original Shot 2 v2 audio
        run([
            "ffmpeg", "-hide_banner", "-nostdin", "-y",
            "-framerate", str(FPS),
            "-i", out_frames / "f_%04d.png",
            "-i", SHOT02_V2,
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "libx264", "-preset", "medium", "-crf", "12", "-pix_fmt", "yuv420p",
            "-c:a", "copy",
            "-shortest",
            clean_mp4,
        ])
    return clean_mp4


def measure_loudnorm(audio_path: Path):
    res = run(
        [
            "ffmpeg", "-hide_banner", "-nostdin", "-i", audio_path,
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=9:print_format=json",
            "-f", "null", "-",
        ],
        capture=True,
    )
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", res.stderr, re.S)
    if not m:
        raise RuntimeError(f"Failed to parse loudnorm JSON:\n{res.stderr}")
    return json.loads(m.group(0))


def build_audio_master() -> Path:
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    raw_mix = WORK_DIR / "ending_mix_raw_v2.wav"

    # Exact video timeline alignment:
    #   s1: 0.00..5.80  (len 5.80) -> Shot 1 v2 (muffled exterior rain halts by 1.85s, silent dry cathedral)
    #   s2: 5.45..13.10 (len 7.65, xfade 0.35) -> Shot 2 v2 (0-4.83s altar etching, 4.83-7.65s silent Audrey shock)
    #   s3: 12.75..18.55 (len 5.80, xfade 0.35) -> Shot 3 v2 visuals + clean reverse-pull/chime + Shot 3 mechanical tick restart
    #   s4: 18.15..24.95 (len 6.80, xfade 0.40) -> Shot 4 reused (morning infirmary, sleeping Daisy, 220 Hz A3 cello)
    #   s5: 24.60..33.50 (len 8.90, xfade 0.35) -> Shot 5 reused (26.10s watch-lid snap, 26.85s+ 220 Hz A3 cello + Logo black tail)
    #
    # Fix 4 · Cello Sustain Bridge (24.35s..27.85s):
    #   Extracts pure 220 Hz A3 + 349 Hz F4 solo cello tail from Shot 4 (5.05..6.75s),
    #   low-passes (<700 Hz) to strip watch ticks cleanly, crossfade-extends to 3.55s with warm spatial reverb,
    #   and bridges seamlessly across Shot 5's silent 0..2.25s intro with a restrained ~3 dB duck centered at 26.10s
    #   (local bridge time 1.75s) so the crisp brass watch-lid snap shines without dropping BGM!
    #
    # Input index map:
    #   [0] SHOT01_V2
    #   [1] SHOT02_V2
    #   [2] SHOT03_TICK_SRC (clean mechanical watch tick, zero rain, zero breathing, zero dialogue)
    #   [3] SHOT04_REUSE
    #   [4] SHOT05_REUSE
    #   [5] H01_WAV
    #   [6] RAIN_MP3
    #   [7] H03_WAV
    #   [8] H02_WAV
    fc = (
        # Shot 1 v2 native: deep lowpass (<300 Hz) removes AI high-frequency rain hiss, preserving solemn cathedral sub-drone
        "[0:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:5.80,asetpts=PTS-STARTPTS,"
        "lowpass=f=300,lowpass=f=360,volume=0.85,afade=t=in:d=0.40[a1];"

        # Shot 2 v2 native: silent mime, zero dialogue, zero rain — solemn basalt resonance + restrained breath catch + atmospheric swell
        "[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:7.65,asetpts=PTS-STARTPTS,"
        "lowpass=f=7500,volume=1.18[a2];"

        # Shot 3 audio: clean mechanical pocket-watch restart (muffled during 0..2.0s water-ripple pull-away, crisp from 2.2s onward)
        "[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:5.80,asetpts=PTS-STARTPTS,"
        "volume=1.18,afade=t=in:st=1.70:d=1.00[a3];"

        # Shot 4 native: gentle ticking + soft breath + compassionate 220 Hz A3 solo cello (split for Cello Sustain Bridge + Shot 2 undertone)
        "[3:a]aresample=48000,aformat=channel_layouts=stereo,asplit=4[s4_main][s4_br1][s4_br2][s4_s2c];"
        "[s4_main]atrim=0:6.80,asetpts=PTS-STARTPTS,volume=1.15[a4];"

        # Shot 5 native: crisp brass watch-lid snap (at 1.50s = timeline 26.10s) + lingering 220 Hz A3 cello (2.25s+)
        "[4:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:8.00,asetpts=PTS-STARTPTS,"
        "apad=pad_dur=0.90,atrim=0:8.90,volume=1.25,afade=t=out:st=7.05:d=1.80[a5];"

        # Stitch continuous native bed with acrossfade matching exact video xfade durations
        "[a1][a2]acrossfade=d=0.35:c1=tri:c2=tri[a12];"
        "[a12][a3]acrossfade=d=0.35:c1=tri:c2=tri[a123];"
        "[a123][a4]acrossfade=d=0.40:c1=tri:c2=tri[a1234];"
        "[a1234][a5]acrossfade=d=0.35:c1=tri:c2=tri[main_bed];"

        # [5] H01 prayer hall ambience loop (seamless entry from dry quiet cathedral hall, 0.00..5.75s)
        "[5:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:5.75,asetpts=PTS-STARTPTS,"
        "lowpass=f=3800,volume=-11.0dB,afade=t=in:d=0.35,afade=t=out:st=4.85:d=0.90[h01_bed];"

        # [6] Muffled exterior rain behind closed cathedral doors, halting cleanly by 1.85s
        "[6:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:1.85,asetpts=PTS-STARTPTS,"
        "highpass=f=180,lowpass=f=680,volume=-14.5dB,afade=t=in:d=0.20,afade=t=out:st=1.05:d=0.80[rain_hush];"

        # [7] H03 altar resonance: split for Shot 2 first half (5.65..9.65s) + Shot 3 water-ripple pull-away (12.75..15.55s)
        "[7:a]aresample=48000,aformat=channel_layouts=stereo,asplit=2[h03_s2_in][h03_s3_in];"
        "[h03_s2_in]atrim=0:4.00,asetpts=PTS-STARTPTS,lowpass=f=3000,volume=-12.0dB,"
        "afade=t=in:d=0.40,afade=t=out:st=3.10:d=0.90,adelay=5650|5650[h03_altar];"
        "[h03_s3_in]atrim=0:2.80,asetpts=PTS-STARTPTS,lowpass=f=1400,volume=-14.0dB,"
        "afade=t=in:d=0.30,afade=t=out:st=1.75:d=1.05,adelay=12750|12750[h03_pull];"

        # [8] H02 starlight chime: split for subtle Shot 3 Mind-World ripple shimmer (13.00s) + restrained tail into Logo (29.55s)
        "[8:a]aresample=48000,aformat=channel_layouts=stereo,asplit=2[h02_s3_in][h02_end_in];"
        "[h02_s3_in]apad=pad_dur=2.00,atrim=0:2.60,asetpts=PTS-STARTPTS,lowpass=f=2800,"
        "aecho=0.80:0.86:140|300:0.35|0.18,volume=-20.5dB,afade=t=in:d=0.35,afade=t=out:st=1.35:d=1.25,"
        "adelay=12950|12950[h02_ripple];"
        "[h02_end_in]apad=pad_dur=2.40,atrim=0:3.15,asetpts=PTS-STARTPTS,"
        "lowpass=f=5200,aecho=0.80:0.85:180|380:0.36|0.18,volume=-15.5dB,"
        "afade=t=in:d=0.05,afade=t=out:st=1.55:d=1.60,adelay=29550|29550[h02_tail];"

        # Fix 4 · Seamless Cello Sustain Bridge (24.35s..27.85s) from Shot 4's warm 220 Hz A3 cello tail:
        #   Two overlapping extracts (5.10..6.75s and 5.20..6.75s -> crossfade 0.55s = 2.65s + 0.90s pad+reverb tail = 3.55s)
        #   Lowpass 680 Hz removes pocket-watch ticks cleanly while keeping lush warm cello body & harmonics.
        #   Restrained ~3 dB Gaussian breath-duck at local t=1.75s (timeline 26.10s) lets brass watch-lid snap shine cleanly!
        "[s4_br1]atrim=5.10:6.75,asetpts=PTS-STARTPTS[cb1];"
        "[s4_br2]atrim=5.20:6.75,asetpts=PTS-STARTPTS[cb2];"
        "[cb1][cb2]acrossfade=d=0.55:c1=tri:c2=tri,asplit=2[cb_long_a][cb_long_b];"
        "[cb_long_a]atrim=0:2.65,asetpts=PTS-STARTPTS[cb_p1];"
        "[cb_long_b]atrim=0.40:1.80,asetpts=PTS-STARTPTS[cb_p2];"
        "[cb_p1][cb_p2]acrossfade=d=0.50:c1=tri:c2=tri,atrim=0:3.55,asetpts=PTS-STARTPTS,"
        "highpass=f=70,lowpass=f=680,lowpass=f=760,"
        "aecho=0.82:0.88:130|270:0.36|0.20,"
        "volume='1.48*(1-0.29*exp(-pow((t-1.75)/0.16,2)))':eval=frame,"
        "afade=t=in:st=0.00:d=0.55,afade=t=out:st=2.55:d=1.00,"
        "adelay=24350|24350[cello_bridge];"

        # Also lend a subtle fateful cello-bass undertone underneath Shot 2's silent Audrey shock (10.25..13.10s)
        "[s4_s2c]atrim=5.15:6.75,asetpts=PTS-STARTPTS,"
        "asplit=2[s2c1][s2c2];"
        "[s2c1][s2c2]acrossfade=d=0.45:c1=tri:c2=tri,atrim=0:2.75,asetpts=PTS-STARTPTS,"
        "highpass=f=65,lowpass=f=420,aecho=0.82:0.86:160:0.30,volume=0.72,"
        "afade=t=in:st=0.00:d=0.55,afade=t=out:st=2.05:d=0.70,"
        "adelay=10250|10250[shot2_cello];"

        # Final mix trimmed strictly to 33.50s with clean tail fade to silence
        "[main_bed][h01_bed][rain_hush][h03_altar][h03_pull][h02_ripple][h02_tail][cello_bridge][shot2_cello]"
        "amix=inputs=9:duration=first:normalize=0,"
        f"atrim=0:{TOTAL_DUR:.2f},asetpts=PTS-STARTPTS,afade=t=out:st=32.85:d=0.65[mixout]"
    )

    run([
        "ffmpeg", "-hide_banner", "-nostdin", "-y",
        "-i", SHOT01_V2,
        "-i", SHOT02_V2,
        "-i", SHOT03_TICK_SRC,
        "-i", SHOT04_REUSE,
        "-i", SHOT05_REUSE,
        "-i", H01_WAV,
        "-i", RAIN_MP3,
        "-i", H03_WAV,
        "-i", H02_WAV,
        "-filter_complex", fc,
        "-map", "[mixout]",
        "-c:a", "pcm_f32le", "-ar", "48000", "-ac", "2",
        raw_mix,
    ])

    stats = measure_loudnorm(raw_mix)
    print("Measured raw mix loudnorm:", json.dumps(stats, indent=2), flush=True)

    master_wav = WORK_DIR / "ending_master_v2_16lufs.wav"
    ln_filter = (
        f"loudnorm=I=-16:TP=-1.5:LRA=9:"
        f"measured_I={stats['input_i']}:"
        f"measured_TP={stats['input_tp']}:"
        f"measured_LRA={stats['input_lra']}:"
        f"measured_thresh={stats['input_thresh']}:"
        f"offset={stats['target_offset']}:linear=true:print_format=summary"
    )
    run([
        "ffmpeg", "-hide_banner", "-nostdin", "-y",
        "-i", raw_mix,
        "-af", ln_filter,
        "-c:a", "pcm_s24le", "-ar", "48000", "-ac", "2",
        master_wav,
    ])
    return master_wav


def build_video_master(shot02_clean: Path, logo_path: Path, master_wav: Path, output: Path):
    # Unified cinema finishing matching Opening CG: lanczos 1080p upscale, light unsharp, mild vignette
    pre_v = (
        f"scale={W}:{H}:flags=lanczos,fps={FPS},setsar=1,format=yuv420p,"
        "unsharp=3:3:0.35:3:3:0.0,vignette=angle=PI/7"
    )
    # Strict zero-subtitle cut: ONLY official Logo fades cleanly in pure-black tail (30.55..33.45s = 2.90s)
    fc = (
        f"[0:v]trim=0:5.80,setpts=PTS-STARTPTS,{pre_v},fade=t=in:st=0:d=0.45[v1];"
        f"[1:v]trim=0:7.65,setpts=PTS-STARTPTS,{pre_v}[v2];"
        f"[2:v]trim=0:5.80,setpts=PTS-STARTPTS,{pre_v}[v3];"
        f"[3:v]trim=0:6.80,setpts=PTS-STARTPTS,{pre_v}[v4];"
        f"[4:v]trim=0:5.90,setpts=PTS-STARTPTS,{pre_v},fade=t=out:st=5.25:d=0.65,"
        "tpad=stop_mode=add:stop_duration=3.00:color=black[v5];"

        "[v1][v2]xfade=transition=fade:duration=0.35:offset=5.45[v12];"
        "[v12][v3]xfade=transition=fade:duration=0.35:offset=12.75[v123];"
        "[v123][v4]xfade=transition=fade:duration=0.40:offset=18.15[v1234];"
        "[v1234][v5]xfade=transition=fade:duration=0.35:offset=24.60[base];"

        # Pure-black ending official Logo ONLY (30.55..33.45s = 2.90s, strictly after pure black settles at 30.50s)
        f"[5:v]format=rgba,loop=loop=-1:size=1:start=0,fps={FPS},trim=0:2.90,setpts=PTS-STARTPTS,"
        "fade=t=in:st=0:d=0.65:alpha=1,fade=t=out:st=2.25:d=0.65:alpha=1,"
        "setpts=PTS+30.55/TB[ov_logo];"

        f"[base][ov_logo]overlay=0:0:eof_action=pass:shortest=0,trim=0:{TOTAL_DUR:.2f},setpts=PTS-STARTPTS,"
        "format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709[vout]"
    )

    run([
        "ffmpeg", "-hide_banner", "-nostdin", "-y",
        "-i", SHOT01_V2,
        "-i", shot02_clean,
        "-i", SHOT03_V2,
        "-i", SHOT04_REUSE,
        "-i", SHOT05_REUSE,
        "-i", logo_path,
        "-i", master_wav,
        "-filter_complex", fc,
        "-map", "[vout]", "-map", "6:a:0",
        "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.1",
        "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart",
        output,
    ])


def build_runtime_720p(master_video: Path, master_wav: Path, output: Path, passlog_prefix: Path):
    common_v = [
        "-vf", (
            f"scale=1280:720:flags=lanczos,fps={FPS},setsar=1,format=yuv420p,"
            "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709"
        ),
        "-c:v", "libx264", "-profile:v", "high", "-level:v", "3.1",
        "-preset", "slow",
        "-b:v", "2400k", "-maxrate", "3500k", "-bufsize", "7000k",
        "-x264-params", "aq-mode=3:aq-strength=0.9",
        "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-passlogfile", passlog_prefix,
    ]
    run([
        "ffmpeg", "-hide_banner", "-nostdin", "-y",
        "-i", master_video,
        "-map", "0:v:0",
        *common_v,
        "-pass", "1",
        "-an",
        "-f", "null", "/dev/null",
    ])
    run([
        "ffmpeg", "-hide_banner", "-nostdin", "-y",
        "-i", master_video,
        "-i", master_wav,
        "-map", "0:v:0", "-map", "1:a:0",
        *common_v,
        "-pass", "2",
        "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart",
        output,
    ])


def main():
    required = (
        SHOT01_V2, SHOT02_V2, SHOT03_V2, SHOT03_TICK_SRC,
        SHOT04_REUSE, SHOT05_REUSE,
        LOGO_SRC, H01_WAV, RAIN_MP3, H03_WAV, H02_WAV,
    )
    for asset in required:
        if not asset.is_file():
            raise FileNotFoundError(f"Missing required asset: {asset}")

    # Remove obsolete v1 subtitle overlay if present
    old_sub = OVERLAY_DIR / "sub-shot2.png"
    if old_sub.exists():
        old_sub.unlink()

    logo_path = build_logo_overlay()
    shot02_clean = build_clean_shot02()
    master_wav = build_audio_master()

    with TemporaryDirectory(prefix=".ending-master-", dir=MASTER_OUT.parent) as master_stage:
        staged_master = Path(master_stage) / MASTER_OUT.name
        build_video_master(shot02_clean, logo_path, master_wav, staged_master)
        staged_master.replace(MASTER_OUT)

    RUNTIME_OUT.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".ending-runtime-", dir=RUNTIME_OUT.parent) as runtime_stage:
        stage_dir = Path(runtime_stage)
        staged_runtime = stage_dir / RUNTIME_OUT.name
        passlog_prefix = stage_dir / "x264_2pass"
        build_runtime_720p(MASTER_OUT, master_wav, staged_runtime, passlog_prefix)
        staged_runtime.replace(RUNTIME_OUT)

    m_bytes = MASTER_OUT.stat().st_size
    r_bytes = RUNTIME_OUT.stat().st_size
    print(f"\nMaster : {MASTER_OUT} ({m_bytes:,} B / {m_bytes / (1024 * 1024):.2f} MiB / {m_bytes / 1e6:.2f} MB)")
    print(f"Runtime: {RUNTIME_OUT} ({r_bytes:,} B / {r_bytes / (1024 * 1024):.2f} MiB / {r_bytes / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
