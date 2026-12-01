#!/usr/bin/env python3
"""
Reproducible mastering pipeline for Return to 1349 Opening CG (v3).

Inputs:
  - art-source/opening-cg/raw-clips/shot01_take1.mp4, shot02_take2.mp4 .. shot04_take2.mp4, shot05_take3.mp4
  - art-source/return-to-1349/logo-return-to-1349.png
  - art-source/audio/C01_daisy_calling.wav
  - art-source/audio/A09_alley_wind_loop.wav

Outputs:
  - art-source/opening-cg/return-to-1349-opening-master.mp4
    (1920x1080, 24fps, H.264 High@4.1 CRF 16 + AAC-LC 192k, bt709, +faststart, ~-16 LUFS)
  - tmp/cos-upload/video/opening-cg-1349.mp4
    (1280x720, 24fps, H.264 High@3.1 2-pass VBR 2400k + AAC-LC 128k, bt709, +faststart, ~-16 LUFS)
"""

import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
CG_DIR = ROOT / "art-source" / "opening-cg"
RAW_DIR = CG_DIR / "raw-clips"
CLIPS = (
    RAW_DIR / "shot01_take1.mp4",
    RAW_DIR / "shot02_take2.mp4",
    RAW_DIR / "shot03_take2.mp4",
    RAW_DIR / "shot04_take2.mp4",
    RAW_DIR / "shot05_take3.mp4",
)
CLIP_INPUTS = [argument for clip in CLIPS for argument in ("-i", clip)]
OVERLAY_DIR = CG_DIR / "overlays"
WORK_DIR = CG_DIR / "work"
MASTER_OUT = CG_DIR / "return-to-1349-opening-master.mp4"
RUNTIME_OUT = ROOT / "tmp" / "cos-upload" / "video" / "opening-cg-1349.mp4"

LOGO_SRC = ROOT / "art-source" / "return-to-1349" / "logo-return-to-1349.png"
C01_WAV = ROOT / "art-source" / "audio" / "C01_daisy_calling.wav"
A09_WAV = ROOT / "art-source" / "audio" / "A09_alley_wind_loop.wav"

SONGTI_FONT = "/System/Library/Fonts/Supplemental/Songti.ttc"

W, H = 1920, 1080
FPS = 24


def run(cmd, check=True, capture=False):
    print(">>", " ".join(str(c) for c in cmd), flush=True)
    res = subprocess.run(
        [str(c) for c in cmd],
        check=check,
        capture_output=capture,
        text=True,
    )
    return res


def draw_tracked_text(draw, xy_center, text, font, fill, tracking=4):
    widths = []
    for ch in text:
        bbox = draw.textbbox((0, 0), ch, font=font)
        widths.append(bbox[2] - bbox[0])
    total_w = sum(widths) + tracking * max(0, len(text) - 1)
    # Use full-string vertical metrics for consistent baseline
    full_bbox = draw.textbbox((0, 0), text, font=font)
    text_h = full_bbox[3] - full_bbox[1]
    x = xy_center[0] - total_w / 2.0
    y = xy_center[1] - text_h / 2.0 - full_bbox[1]
    for ch, cw in zip(text, widths):
        draw.text((x, y), ch, font=font, fill=fill)
        x += cw + tracking
    return total_w, text_h


def build_overlays():
    OVERLAY_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Shot 2 dialogue from behind the curtain
    sub_img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    font_sub = ImageFont.truetype(SONGTI_FONT, 42, index=0)
    sub_text = "黛西，已经没事了。"

    # Soft bottom scrim band for effortless readability on mobile screens
    scrim = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(scrim)
    for dy in range(130):
        alpha = int(115 * (1.0 - abs((dy - 65) / 65.0)) ** 1.4)
        sd.line([(W * 0.22, 910 + dy), (W * 0.78, 910 + dy)], fill=(8, 7, 6, alpha))
    scrim = scrim.filter(ImageFilter.GaussianBlur(18))
    sub_img = Image.alpha_composite(sub_img, scrim)

    d_sh = ImageDraw.Draw(shadow)
    draw_tracked_text(d_sh, (W / 2, 975 + 2), sub_text, font_sub, (0, 0, 0, 225), tracking=5)
    shadow = shadow.filter(ImageFilter.GaussianBlur(4))
    sub_img = Image.alpha_composite(sub_img, shadow)

    d_fg = ImageDraw.Draw(sub_img)
    draw_tracked_text(d_fg, (W / 2, 975), sub_text, font_sub, (240, 229, 200, 245), tracking=5)
    sub_path = OVERLAY_DIR / "sub-shot2.png"
    sub_img.save(sub_path)

    # 2. Shot 4 luxury minimalist black-gold title card: 第五纪 1349 年末 · 贝克兰德
    title_img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    band = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bd = ImageDraw.Draw(band)
    cy = 870
    for dy in range(-90, 91):
        t = 1.0 - abs(dy) / 90.0
        alpha = int(155 * (t ** 1.6))
        bd.line([(W * 0.16, cy + dy), (W * 0.84, cy + dy)], fill=(10, 9, 8, alpha))
    band = band.filter(ImageFilter.GaussianBlur(24))
    title_img = Image.alpha_composite(title_img, band)

    # Fine antique gold horizontal rules with center fade
    rules = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rules)
    rule_half = 410
    for offset_y in (-52, 52):
        for dx in range(-rule_half, rule_half + 1):
            t = 1.0 - abs(dx) / rule_half
            a = int(170 * (t ** 1.4))
            rd.point((int(W / 2 + dx), cy + offset_y), fill=(224, 194, 126, a))
            rd.point((int(W / 2 + dx), cy + offset_y + 1), fill=(224, 194, 126, int(a * 0.6)))
    # Tiny antique diamond ornament at center of top/bottom rules
    for offset_y in (-52, 52):
        cx = int(W / 2)
        yy = cy + offset_y
        rd.polygon([(cx, yy - 4), (cx + 5, yy), (cx, yy + 4), (cx - 5, yy)], fill=(235, 208, 144, 210))
    title_img = Image.alpha_composite(title_img, rules)

    font_title = ImageFont.truetype(SONGTI_FONT, 54, index=0)
    title_text = "第五纪 1349 年末 · 贝克兰德"
    t_sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d_tsh = ImageDraw.Draw(t_sh)
    draw_tracked_text(d_tsh, (W / 2, cy + 3), title_text, font_title, (0, 0, 0, 240), tracking=8)
    t_sh = t_sh.filter(ImageFilter.GaussianBlur(5))
    title_img = Image.alpha_composite(title_img, t_sh)

    d_tfg = ImageDraw.Draw(title_img)
    draw_tracked_text(d_tfg, (W / 2, cy), title_text, font_title, (236, 211, 148, 250), tracking=8)
    title_path = OVERLAY_DIR / "title-shot4.png"
    title_img.save(title_path)

    # 3. Shot 5 official logo overlay with subtle dark atmospheric mist contrast halo
    logo_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # Soft dark radial scrim behind logo so gold letters shine clearly over bright smog
    halo = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    hd.ellipse([W * 0.16, H * 0.25, W * 0.84, H * 0.75], fill=(16, 15, 11, 150))
    halo = halo.filter(ImageFilter.GaussianBlur(90))
    logo_canvas = Image.alpha_composite(logo_canvas, halo)

    logo = Image.open(LOGO_SRC).convert("RGBA")
    target_w = 1040
    target_h = int(round(logo.height * (target_w / logo.width)))
    logo_resized = logo.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # Subtle warm gold outer glow + dark shadow for cinema integration into mist
    alpha_mask = logo_resized.getchannel("A")
    logo_shadow = Image.new("RGBA", (target_w, target_h), (8, 7, 5, 220))
    logo_shadow.putalpha(alpha_mask)
    logo_shadow = logo_shadow.filter(ImageFilter.GaussianBlur(10))

    lx = (W - target_w) // 2
    ly = (H - target_h) // 2 - 12
    logo_canvas.alpha_composite(logo_shadow, (lx, ly + 6))
    logo_canvas.alpha_composite(logo_resized, (lx, ly))
    logo_path = OVERLAY_DIR / "logo-shot5.png"
    logo_canvas.save(logo_path)

    return sub_path, title_path, logo_path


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


def build_audio_master():
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    # Extract soft pocket-watch tick bed from Shot 2 (4.40s..6.90s) to glue Shot 1 room acoustics
    tick_loop = WORK_DIR / "s1_tick_bed.wav"
    run([
        "ffmpeg", "-hide_banner", "-nostdin", "-y",
        "-ss", "4.40", "-t", "2.50", "-i", CLIPS[1],
        "-vn", "-ar", "48000", "-ac", "2",
        "-af", "aloop=loop=2:size=120000,atrim=0:5.50,lowpass=f=2400,volume=-13dB,afade=t=in:d=0.4,afade=t=out:st=4.9:d=0.6",
        tick_loop,
    ])

    raw_mix = WORK_DIR / "opening_mix_raw.wav"
    # Timeline:
    #   s1: 0.00..5.50 (len 5.50)
    #   s2: 5.15..12.05 (len 6.90, xfade 0.35)
    #   s3: 11.70..17.50 (len 5.80, xfade 0.35)
    #   s4: 17.10..24.10 (len 7.00, xfade 0.40)
    #   s5: 23.75..32.15 (len 8.40 -> native audio 0..7.25 fading out into A09 wind loop 29.35..32.15)
    #   C01 Daisy cry: placed at 18.85s..23.89s inside Shot 4 with fog lowpass + street echo
    #   A09 Alley wind loop: bridges final 2.80s (29.35s..32.15s) matching game wind band & level
    fc = (
        # Shot 1: native gasp/cough/rustle + subtle wooden room reflection + tick/drone glue
        "[0:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:5.50,asetpts=PTS-STARTPTS,"
        "aecho=0.8:0.7:42|88:0.16|0.09,volume=1.15,afade=t=in:d=0.35[a1_dry];"
        "[5:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:5.50,asetpts=PTS-STARTPTS[a1_bed];"
        "[a1_dry][a1_bed]amix=inputs=2:duration=first:normalize=0[a1];"

        # Shot 2: native PASS Mandarin voice + cello + slowing pocket watch ticks
        "[1:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:6.90,asetpts=PTS-STARTPTS,"
        "equalizer=f=2800:t=q:w=1.2:g=1.5,volume=1.35[a2];"

        # Shot 3: native 10/10 clock halt -> golden ripple -> wind transition (boost slightly to match level)
        "[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:5.80,asetpts=PTS-STARTPTS,"
        "volume=1.60[a3];"

        # Shot 4: native low score and restrained atmospheric bed
        "[3:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:7.00,asetpts=PTS-STARTPTS,"
        "volume=1.10[a4];"

        # Shot 5: native umbrella silk + cobblestone steps + low cello, smoothly yielding last 2.4s to A09 wind
        "[4:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:8.00,asetpts=PTS-STARTPTS,"
        "apad=pad_dur=0.40,atrim=0:8.40,volume=1.30,afade=t=out:st=5.80:d=1.90[a5];"

        # Stitch continuous timeline via acrossfade matching exact video xfade durations
        "[a1][a2]acrossfade=d=0.35:c1=tri:c2=tri[a12];"
        "[a12][a3]acrossfade=d=0.35:c1=tri:c2=tri[a123];"
        "[a123][a4]acrossfade=d=0.40:c1=tri:c2=tri[a1234];"
        "[a1234][a5]acrossfade=d=0.35:c1=tri:c2=tri[main_bed];"

        # C01 Daisy calling ("妈妈！……弗莱娅！") — distant fog-muffled street reverb placed at 18.85s
        "[6:a]aresample=48000,aformat=channel_layouts=stereo,"
        "highpass=f=320,lowpass=f=2150,"
        "aecho=0.80:0.75:115|250|420:0.42|0.26|0.15,"
        "afade=t=in:d=0.20,afade=t=out:st=4.45:d=0.55,"
        "volume=-10.5dB,adelay=18850|18850[c01_fog];"

        # A09 Alley wind loop — smooth crossfade bridge over the last 2.80s (29.35s..32.15s)
        "[7:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:2.80,asetpts=PTS-STARTPTS,"
        "afade=t=in:d=1.20,afade=t=out:st=2.62:d=0.18,"
        "volume=1.10,adelay=29350|29350[a09_tail];"

        # Final blend (trimmed strictly to 32.15s)
        "[main_bed][c01_fog][a09_tail]amix=inputs=3:duration=first:normalize=0,"
        "atrim=0:32.15,asetpts=PTS-STARTPTS[mixout]"
    )

    run([
        "ffmpeg", "-hide_banner", "-nostdin", "-y",
        *CLIP_INPUTS,
        "-i", tick_loop,
        "-i", C01_WAV,
        "-i", A09_WAV,
        "-filter_complex", fc,
        "-map", "[mixout]",
        "-c:a", "pcm_f32le", "-ar", "48000", "-ac", "2",
        raw_mix,
    ])

    stats = measure_loudnorm(raw_mix)
    print("Measured raw mix loudnorm:", json.dumps(stats, indent=2), flush=True)

    master_wav = WORK_DIR / "opening_master_16lufs.wav"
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


def build_video_master(sub_path: Path, title_path: Path, logo_path: Path, master_wav: Path, output: Path):
    # Subtle unified cinematic finishing: lanczos upscale to 1080p, crisp unsharp, mild dark vignette
    pre_v = (
        f"scale={W}:{H}:flags=lanczos,fps={FPS},setsar=1,format=yuv420p,"
        "unsharp=3:3:0.35:3:3:0.0,vignette=angle=PI/7"
    )
    fc = (
        f"[0:v]trim=0:5.50,setpts=PTS-STARTPTS,{pre_v},fade=t=in:st=0:d=0.45[v1];"
        f"[1:v]trim=0:6.90,setpts=PTS-STARTPTS,{pre_v}[v2];"
        f"[2:v]trim=0:5.80,setpts=PTS-STARTPTS,{pre_v}[v3];"
        f"[3:v]trim=0:7.00,setpts=PTS-STARTPTS,{pre_v}[v4];"
        f"[4:v]trim=0:8.00,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=0.40,{pre_v},"
        "fade=t=out:st=7.75:d=0.65[v5];"

        "[v1][v2]xfade=transition=fade:duration=0.35:offset=5.15[v12];"
        "[v12][v3]xfade=transition=fade:duration=0.35:offset=11.70[v123];"
        "[v123][v4]xfade=transition=fade:duration=0.40:offset=17.10[v1234];"
        "[v1234][v5]xfade=transition=fade:duration=0.35:offset=23.75[base];"

        # Shot 2 voice runs about 6.15s..8.65s on the assembled timeline
        f"[5:v]format=rgba,loop=loop=-1:size=1:start=0,fps={FPS},trim=0:2.90,setpts=PTS-STARTPTS,"
        "fade=t=in:st=0:d=0.15:alpha=1,fade=t=out:st=2.65:d=0.25:alpha=1,"
        "setpts=PTS+6.00/TB[ov_sub];"

        # Luxury black-gold title card overlay for Shot 4 (18.30s..22.90s)
        f"[6:v]format=rgba,loop=loop=-1:size=1:start=0,fps={FPS},trim=0:4.60,setpts=PTS-STARTPTS,"
        "fade=t=in:st=0:d=0.65:alpha=1,fade=t=out:st=3.90:d=0.70:alpha=1,"
        "setpts=PTS+18.30/TB[ov_title];"

        # Official Return to 1349 logo overlay synced to Shot 5 take3 fog surge (29.45s..32.05s)
        f"[7:v]format=rgba,loop=loop=-1:size=1:start=0,fps={FPS},trim=0:2.60,setpts=PTS-STARTPTS,"
        "fade=t=in:st=0:d=0.75:alpha=1,fade=t=out:st=1.85:d=0.75:alpha=1,"
        "setpts=PTS+29.45/TB[ov_logo];"

        "[base][ov_sub]overlay=0:0:eof_action=pass:shortest=0[c1];"
        "[c1][ov_title]overlay=0:0:eof_action=pass:shortest=0[c2];"
        "[c2][ov_logo]overlay=0:0:eof_action=pass:shortest=0,trim=0:32.15,setpts=PTS-STARTPTS,format=yuv420p[vout]"
    )

    run([
        "ffmpeg", "-hide_banner", "-nostdin", "-y",
        *CLIP_INPUTS,
        "-i", sub_path,
        "-i", title_path,
        "-i", logo_path,
        "-i", master_wav,
        "-filter_complex", fc,
        "-map", "[vout]", "-map", "8:a:0",
        "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.1",
        "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart",
        output,
    ])


def build_runtime_720p(master_video: Path, master_wav: Path, output: Path, passlog_prefix: Path):
    common_v = [
        "-vf", f"scale=1280:720:flags=lanczos,fps={FPS},setsar=1,format=yuv420p",
        "-c:v", "libx264", "-profile:v", "high", "-level:v", "3.1",
        "-preset", "slow",
        "-b:v", "2400k", "-maxrate", "3500k", "-bufsize", "7000k",
        "-x264-params", "aq-mode=3:aq-strength=0.9",
        "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-passlogfile", passlog_prefix,
    ]
    # Pass 1: video analysis only
    run([
        "ffmpeg", "-hide_banner", "-nostdin", "-y",
        "-i", master_video,
        "-map", "0:v:0",
        *common_v,
        "-pass", "1",
        "-an",
        "-f", "null", "/dev/null",
    ])
    # Pass 2: final 720p VBR + clean direct PCM->AAC-LC 128k encode + faststart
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
    for clip in CLIPS:
        if not clip.is_file():
            raise FileNotFoundError(f"Missing opening CG source: {clip}")

    sub_path, title_path, logo_path = build_overlays()
    master_wav = build_audio_master()
    with TemporaryDirectory(prefix=".opening-master-", dir=MASTER_OUT.parent) as master_stage:
        staged_master = Path(master_stage) / MASTER_OUT.name
        build_video_master(sub_path, title_path, logo_path, master_wav, staged_master)
        staged_master.replace(MASTER_OUT)

    RUNTIME_OUT.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".opening-runtime-", dir=RUNTIME_OUT.parent) as runtime_stage:
        stage_dir = Path(runtime_stage)
        staged_runtime = stage_dir / RUNTIME_OUT.name
        passlog_prefix = stage_dir / "x264_2pass"
        build_runtime_720p(MASTER_OUT, master_wav, staged_runtime, passlog_prefix)
        staged_runtime.replace(RUNTIME_OUT)

    m_bytes = MASTER_OUT.stat().st_size
    r_bytes = RUNTIME_OUT.stat().st_size
    print(f"\nMaster : {MASTER_OUT} ({m_bytes:,} B / {m_bytes / (1024 * 1024):.2f} MiB)")
    print(f"Runtime: {RUNTIME_OUT} ({r_bytes:,} B / {r_bytes / (1024 * 1024):.2f} MiB)")


if __name__ == "__main__":
    main()
