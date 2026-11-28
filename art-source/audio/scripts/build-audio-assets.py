#!/usr/bin/env python3
"""Build all 25 master WAVs (24 kHz mono PCM16), stems, previews, runtime assets, and manifest.json.

Uses local ffmpeg/ffprobe + Python stdlib only. Preserves all pre-existing files in art-source/audio/.
"""
from __future__ import annotations

import argparse
import array
import hashlib
import json
import math
import os
import shutil
import subprocess
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]  # art-source/audio
REPO = ROOT.parents[1]
RAW = ROOT / "raw"
TTS = ROOT / "tts"
STEMS = ROOT / "stems"
PREVIEWS = ROOT / "previews"
RUNTIME = ROOT / "runtime"
COS_STAGE = REPO / "tmp/cos-upload/audio"

for d in (STEMS, PREVIEWS, RUNTIME, COS_STAGE):
    d.mkdir(parents=True, exist_ok=True)

RATE = 24000


def decode_f32(path: Path, start: float = 0.0, duration: float | None = None, af: str | None = None, rate: int = RATE) -> list[float]:
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-v", "error"]
    if start > 0:
        cmd += ["-ss", f"{start:.4f}"]
    cmd += ["-i", str(path)]
    if duration is not None:
        cmd += ["-t", f"{duration:.4f}"]
    cmd += ["-map", "0:a:0"]
    if af:
        cmd += ["-af", af]
    cmd += ["-ac", "1", "-ar", str(rate), "-f", "f32le", "-"]
    raw = subprocess.check_output(cmd)
    return list(array.array("f", raw))


def fade(buf: list[float], fade_in: float = 0.01, fade_out: float = 0.02, rate: int = RATE) -> list[float]:
    out = list(buf)
    n = len(out)
    ni = min(n, max(0, round(fade_in * rate)))
    no = min(n, max(0, round(fade_out * rate)))
    for i in range(ni):
        out[i] *= 0.5 * (1.0 - math.cos(math.pi * i / max(1, ni)))
    for i in range(no):
        out[n - 1 - i] *= 0.5 * (1.0 - math.cos(math.pi * i / max(1, no)))
    return out


def rms_val(buf: list[float]) -> float:
    if not buf:
        return 0.0
    return math.sqrt(sum(x * x for x in buf) / len(buf))


def normalize(buf: list[float], target_rms_db: float = -20.0, peak_limit: float = 0.85) -> list[float]:
    if not buf:
        return []
    r = rms_val(buf)
    p = max(abs(x) for x in buf)
    if r < 1e-8 or p < 1e-8:
        return list(buf)
    target_r = 10.0 ** (target_rms_db / 20.0)
    gain = min(target_r / r, peak_limit / p)
    return [max(-0.98, min(0.98, x * gain)) for x in buf]


def normalize_soft(buf: list[float], target_rms_db: float = -17.5, peak_limit: float = 0.86) -> list[float]:
    if not buf:
        return []
    r = rms_val(buf)
    if r < 1e-8:
        return list(buf)
    gain = (10.0 ** (target_rms_db / 20.0)) / r
    out = []
    for x in buf:
        v = x * gain
        av = abs(v)
        if av > 0.72:
            av = 0.72 + (peak_limit - 0.72) * math.tanh((av - 0.72) / 0.35)
            out.append(math.copysign(av, v))
        else:
            out.append(v)
    return out


def trim_lead(buf: list[float], thresh_db: float = -36.0, pad_sec: float = 0.06, rate: int = RATE) -> list[float]:
    step = max(1, round(0.02 * rate))
    onset = 0
    for i in range(0, len(buf), step):
        seg = buf[i:i + step]
        if 20.0 * math.log10(max(rms_val(seg), 1e-9)) > thresh_db:
            onset = max(0, i - round(pad_sec * rate))
            break
    return buf[onset:]


def trim_silence(
    buf: list[float],
    thresh_db: float = -38.0,
    lead_pad_sec: float = 0.04,
    tail_pad_sec: float = 0.08,
    rate: int = RATE,
) -> list[float]:
    step = max(1, round(0.02 * rate))
    n = len(buf)
    onset = 0
    for i in range(0, n, step):
        seg = buf[i:i + step]
        if 20.0 * math.log10(max(rms_val(seg), 1e-9)) > thresh_db:
            onset = max(0, i - round(lead_pad_sec * rate))
            break
    offset = n
    for i in range(n - step, -1, -step):
        seg = buf[i:i + step]
        if 20.0 * math.log10(max(rms_val(seg), 1e-9)) > thresh_db:
            offset = min(n, i + step + round(tail_pad_sec * rate))
            break
    if offset <= onset:
        return list(buf)
    return buf[onset:offset]


def active_rms_db(buf: list[float], thresh_db: float = -35.0, win_sec: float = 0.05, rate: int = RATE) -> float:
    step = max(1, round(win_sec * rate))
    active_sq: list[float] = []
    for i in range(0, len(buf), step):
        seg = buf[i:i + step]
        if not seg:
            continue
        r = rms_val(seg)
        if 20.0 * math.log10(max(r, 1e-9)) > thresh_db:
            active_sq.extend(x * x for x in seg)
    if not active_sq:
        return 20.0 * math.log10(max(rms_val(buf), 1e-9))
    return 20.0 * math.log10(max(math.sqrt(sum(active_sq) / len(active_sq)), 1e-9))


def normalize_active(
    buf: list[float],
    target_active_rms_db: float = -16.5,
    peak_limit: float = 0.85,
) -> list[float]:
    cur_db = active_rms_db(buf)
    gain = 10.0 ** ((target_active_rms_db - cur_db) / 20.0)
    out = []
    knee = 0.72
    for x in buf:
        v = x * gain
        av = abs(v)
        if av > knee:
            av = knee + (peak_limit - knee) * math.tanh((av - knee) / 0.30)
            out.append(math.copysign(av, v))
        else:
            out.append(v)
    pk = max((abs(x) for x in out), default=0.0)
    if pk > peak_limit:
        scale = peak_limit / pk
        out = [x * scale for x in out]
    return out


def mix_layers(total_sec: float, layers: list[tuple[float, list[float], float]], rate: int = RATE) -> list[float]:
    n = max(1, round(total_sec * rate))
    out = [0.0] * n
    for offset_sec, samples, gain in layers:
        idx0 = round(offset_sec * rate)
        for i, v in enumerate(samples):
            idx = idx0 + i
            if 0 <= idx < n:
                out[idx] += v * gain
    # Soft-clip limiter only above 0.92
    for i, x in enumerate(out):
        if abs(x) > 0.92:
            out[i] = math.copysign(0.92 + 0.07 * math.tanh((abs(x) - 0.92) / 0.15), x)
    return out


def make_seamless_loop(samples: list[float], overlap_sec: float, rate: int = RATE) -> list[float]:
    n = round(overlap_sec * rate)
    if len(samples) <= 2 * n + 100:
        raise ValueError("Source too short for loop crossfade")
    blend = [
        samples[-n + i] * math.cos(i / (n - 1) * math.pi / 2.0)
        + samples[i] * math.sin(i / (n - 1) * math.pi / 2.0)
        for i in range(n)
    ]
    looped = samples[n:-n] + blend
    # Rotate seam to quietest zero-crossing inside first second
    search = min(len(looped) - 1, rate)
    cut = min(range(1, search), key=lambda i: abs(looped[i]) + abs(looped[i - 1]) + abs(looped[i] - looped[i - 1]))
    return looped[cut:] + looped[:cut]


def stone_reverb(samples: list[float], tail_sec: float = 2.4, wet: float = 0.45, decay: float = 1.9, rate: int = RATE) -> list[float]:
    """Deterministic multi-tap Schroeder-style gothic stone hall diffusion."""
    n_in = len(samples)
    n_out = n_in + round(tail_sec * rate)
    buf = [0.0] * n_out
    for i in range(n_in):
        buf[i] = samples[i]

    # Prime-spaced comb taps simulating high vaulted stone hall reflections
    taps = [
        (0.031, 0.34), (0.047, 0.30), (0.073, 0.27), (0.109, 0.24),
        (0.151, 0.21), (0.197, 0.18), (0.263, 0.15), (0.337, 0.12),
        (0.419, 0.10), (0.521, 0.08),
    ]
    wet_buf = [0.0] * n_out
    # First pass: early + diffuse taps
    for d_sec, g in taps:
        d = round(d_sec * rate)
        for i in range(n_in):
            if i + d < n_out:
                wet_buf[i + d] += samples[i] * g
    # Second pass: feedback comb bank with one-pole lowpass damping for stone absorption
    comb_delays = [round(s * rate) for s in (0.053, 0.079, 0.113, 0.149)]
    comb_sum = [0.0] * n_out
    for d in comb_delays:
        fb = math.exp(-3.0 * (d / rate) / max(0.3, decay))
        lp = 0.0
        ring = [0.0] * n_out
        for i in range(n_out):
            x = wet_buf[i] * 0.35 + (buf[i] if i < n_in else 0.0) * 0.22
            if i >= d:
                prev = ring[i - d]
                lp = 0.62 * prev + 0.38 * lp  # gentle stone air damping
                x += lp * fb
            ring[i] = x
            comb_sum[i] += x * 0.25

    out = [0.0] * n_out
    for i in range(n_out):
        dry = buf[i] * (1.0 - wet * 0.35)
        out[i] = dry + comb_sum[i] * wet
    return out


def save_wav(path: Path, samples: list[float], rate: int = RATE) -> dict:
    pcm = array.array("h", (max(-32767, min(32767, round(x * 32767.0))) for x in samples))
    with wave.open(str(path), "wb") as w:
        w.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        w.writeframes(pcm.tobytes())
    return probe_and_verify(path)


def probe_and_verify(path: Path) -> dict:
    out = subprocess.check_output([
        "ffprobe", "-v", "error",
        "-show_entries", "stream=codec_name,sample_rate,channels,bits_per_sample:format=duration,size",
        "-of", "json", str(path),
    ])
    info = json.loads(out.decode("utf-8"))
    subprocess.check_call([
        "ffmpeg", "-hide_banner", "-nostdin", "-v", "error", "-xerror",
        "-i", str(path), "-map", "0:a:0", "-f", "null", "-",
    ])
    # Compute PCM RMS, peak, seam delta, and min 20ms RMS
    samples = decode_f32(path)
    r = rms_val(samples)
    pk = max((abs(x) for x in samples), default=0.0)
    seam = abs(samples[0] - samples[-1]) if samples else 0.0
    blk = max(1, round(RATE * 0.02))
    min_blk = min(
        (rms_val(samples[i:i + blk]) for i in range(0, max(1, len(samples) - blk + 1), blk)),
        default=0.0,
    )
    stream = info["streams"][0]
    fmt = info["format"]
    return {
        "codec": stream.get("codec_name"),
        "sample_rate": int(stream.get("sample_rate", 0)),
        "channels": int(stream.get("channels", 0)),
        "bits_per_sample": int(stream.get("bits_per_sample", 0) or 0),
        "duration_sec": round(float(fmt.get("duration", 0.0)), 4),
        "size_bytes": int(fmt.get("size", 0)),
        "rms_db": round(20.0 * math.log10(max(r, 1e-9)), 2),
        "peak": round(pk, 4),
        "clipped": pk >= 0.999,
        "seam_delta": round(seam, 5),
        "min_20ms_rms": round(min_blk, 6),
        "full_decode": "passed",
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "md5": hashlib.md5(path.read_bytes()).hexdigest(),
    }


def encode_runtime(master_wav: Path, asset_id: str, is_loop: bool) -> dict:
    """Encode compact runtime version: seamless 22050 Hz PCM WAV for loops, 48 kbps 24 kHz mono MP3 for one-shots."""
    if is_loop:
        out_name = f"{asset_id}.wav"
        out_path = RUNTIME / out_name
        # Convert cleanly to 22050 Hz mono PCM16 WAV with loop seam preserved
        raw_s = decode_f32(master_wav, rate=22050)
        # Re-align to zero-crossing at 22050 Hz
        search = min(len(raw_s) - 1, 22050)
        cut = min(range(1, search), key=lambda i: abs(raw_s[i]) + abs(raw_s[i - 1]) + abs(raw_s[i] - raw_s[i - 1]))
        raw_s = raw_s[cut:] + raw_s[:cut]
        save_wav(out_path, raw_s, rate=22050)
    else:
        out_name = f"{asset_id}.mp3"
        out_path = RUNTIME / out_name
        subprocess.check_call([
            "ffmpeg", "-hide_banner", "-nostdin", "-v", "error", "-y",
            "-i", str(master_wav), "-map", "0:a:0",
            "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "48k",
            "-write_xing", "0", str(out_path),
        ])
    shutil.copy2(out_path, COS_STAGE / out_name)
    meta = probe_and_verify(out_path)
    meta["file"] = out_name
    meta["relative_path"] = f"art-source/audio/runtime/{out_name}"
    return meta


def build_d02_samples(doors: Path) -> list[float]:
    d02_low = fade(
        normalize(
            decode_f32(
                doors / "qubodup-DoorClose06.flac",
                start=0.0,
                duration=0.42,
                af="asetrate=44100*0.62,aresample=24000,highpass=f=40,lowpass=f=680,equalizer=f=125:width_type=o:width=1.4:g=3.5",
            ),
            -18.0,
            0.85,
        ),
        0.005,
        0.12,
    )
    d02_wood = fade(
        normalize(
            decode_f32(
                doors / "qubodup-DoorClose01.flac",
                start=0.0,
                duration=0.28,
                af="asetrate=96000*0.68,aresample=24000,highpass=f=140,lowpass=f=1600",
            ),
            -21.0,
            0.80,
        ),
        0.004,
        0.08,
    )
    d02_dry = mix_layers(0.45, [
        (0.00, d02_low, 0.95),
        (0.005, d02_wood, 0.62),
    ])
    d02_wet = stone_reverb(d02_dry, tail_sec=0.25, wet=0.16, decay=0.8)[:round(0.55 * RATE)]
    thud = normalize(fade(d02_wet, 0.004, 0.08), -18.5, 0.78)

    voice_raw = decode_f32(TTS / "D02_cathedral_guide.wav", af="highpass=f=90,lowpass=f=7200")
    voice_trimmed = trim_silence(voice_raw, thresh_db=-38.0, lead_pad_sec=0.04, tail_pad_sec=0.08)
    voice_leveled = fade(normalize_active(voice_trimmed, target_active_rms_db=-16.5, peak_limit=0.84), 0.012, 0.04)
    voice_wet = fade(stone_reverb(voice_leveled, tail_sec=1.35, wet=0.34, decay=1.85), 0.008, 0.45)

    total_sec = max(0.55, 0.32 + len(voice_wet) / RATE)
    mixed = mix_layers(total_sec, [
        (0.00, thud, 0.92),
        (0.32, voice_wet, 1.00),
    ])
    return normalize_active(fade(mixed, 0.004, 0.35), target_active_rms_db=-16.5, peak_limit=0.85)


def build_h02_samples(sn: Path) -> list[float]:
    h02_base = decode_f32(
        sn / "crystal_wine_glass_07.wav",
        start=0.80,
        duration=0.75,
        af="highpass=f=280,lowpass=f=6500",
    )
    h02_oct = decode_f32(
        sn / "crystal_wine_glass_07.wav",
        start=0.80,
        duration=0.75,
        af="asetrate=384000,aresample=24000,highpass=f=900,lowpass=f=4800",
    )
    n_h2 = min(len(h02_base), len(h02_oct))
    h02_raw = [h02_base[i] + 0.265 * h02_oct[i] for i in range(n_h2)]
    h02_shaped = []
    att = round(0.095 * RATE)
    for i, x in enumerate(h02_raw):
        if i < att:
            e = 0.5 * (1.0 - math.cos(math.pi * i / att))
        else:
            e = math.exp(-3.4 * (i - att) / max(1, n_h2 - att))
        h02_shaped.append(x * e)
    return normalize(fade(h02_shaped, 0.01, 0.06), -18.2, 0.46)


def build_h03_samples(h02: list[float], h01: list[float]) -> list[float]:
    h02_tail_seed = fade(h02[round(0.18 * RATE):], 0.08, 0.12)
    h03_rev = stone_reverb(h02_tail_seed, tail_sec=2.35, wet=0.88, decay=2.4)
    h03_len = round(2.80 * RATE)
    h03_rev = h03_rev[:h03_len]
    h03_mix = mix_layers(2.80, [
        (0.0, fade(normalize(h03_rev, -20.0, 0.65), 0.06, 0.65), 0.90),
        (0.0, fade(h01[:h03_len], 0.85, 0.25), 0.65),
    ])
    return normalize(fade(h03_mix, 0.03, 0.18), -19.8, 0.60)


def build_starlight_preview(h01: list[float], h02: list[float], h03: list[float]) -> dict:
    seq_layers: list[tuple[float, list[float], float]] = [
        (0.0, fade(h01[:round(7.8 * RATE)], 0.2, 0.4), 0.58),
    ]
    for k in range(7):
        seq_layers.append((0.35 + k * 0.62, h02, 0.90))
    seq_layers.append((0.35 + 3.90, h03, 0.92))
    prev_stars = normalize(fade(mix_layers(7.6, seq_layers), 0.04, 0.35), -19.0, 0.80)
    return save_wav(PREVIEWS / "H02x7_H03_starlight_sequence.wav", prev_stars)


def build_cathedral_cutscene_preview(h01: list[float], h02: list[float], h03: list[float]) -> dict:
    """Full 12.65s+ confirmation mix matching the 5-beat 7th-clue cathedral cutscene timeline."""
    total_sec = 14.0
    rain_s_unit = decode_f32(REPO / "character-miniprogram/src/sub-pack-2/roam/static/audio/sfx-rain-light-ambience-loop.wav")
    rain_u_unit = decode_f32(REPO / "character-miniprogram/src/sub-pack-2/roam/static/audio/sfx-rain-on-umbrella-loop.wav")
    d01_seg = decode_f32(ROOT / "D01_cathedral_door_open.wav")

    n_total = round(total_sec * RATE)
    reps_s = math.ceil(n_total / max(1, len(rain_s_unit))) + 1
    reps_u = math.ceil(n_total / max(1, len(rain_u_unit))) + 1
    reps_h = math.ceil(n_total / max(1, len(h01))) + 1
    rain_s_raw = (rain_s_unit * reps_s)[:n_total]
    rain_u_raw = (rain_u_unit * reps_u)[:n_total]
    h01_raw = (h01 * reps_h)[:n_total]

    rain_s_env = [0.0] * n_total
    rain_u_env = [0.0] * n_total
    h01_env = [0.0] * n_total
    for i in range(n_total):
        t = i / RATE
        # Street rain: 0.55 exterior, 4.85->5.70s fades to 0.154 interior, 12.65s restores 0.55
        if t < 4.85:
            sg = 0.55
        elif t < 5.70:
            u = (t - 4.85) / 0.85
            sg = 0.55 + (0.154 - 0.55) * u
        elif t < 12.65:
            sg = 0.154
        else:
            sg = 0.55
        # Umbrella rain: 0.23 in beat 0, 0.65->1.00s fades to 0, 12.65->13.30s fades back to 0.23
        if t < 0.65:
            ug = 0.23
        elif t < 1.00:
            ug = 0.23 * (1.0 - (t - 0.65) / 0.35)
        elif t < 12.65:
            ug = 0.0
        else:
            ug = 0.23 * min(1.0, (t - 12.65) / 0.65)
        # H01 stone hall loop: fades in 4.85->5.70s (0->0.58), fades out after 12.65s
        if t < 4.85:
            hg = 0.0
        elif t < 5.70:
            hg = 0.58 * ((t - 4.85) / 0.85)
        elif t < 12.65:
            hg = 0.58
        else:
            hg = 0.58 * max(0.0, 1.0 - (t - 12.65) / 0.45)
        rain_s_env[i] = rain_s_raw[i] * sg
        rain_u_env[i] = rain_u_raw[i] * ug
        h01_env[i] = h01_raw[i] * hg

    layers: list[tuple[float, list[float], float]] = [
        (0.0, rain_s_env, 1.0),
        (0.0, rain_u_env, 1.0),
        (0.0, h01_env, 1.0),
        (2.35, d01_seg, 0.88),
    ]
    for k in range(7):
        layers.append((5.45 + k * 0.62, h02, 0.90))
    layers.append((9.35, h03, 0.92))
    combo = fade(mix_layers(total_sec, layers), 0.02, 0.45)
    return save_wav(PREVIEWS / "cathedral_cutscene_confirm.wav", combo)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build audio master/runtime assets.")
    parser.add_argument(
        "--only",
        type=str,
        default="",
        help="Comma-separated asset IDs to rebuild (e.g. H02,H03,D02) while preserving all other assets byte-for-byte.",
    )
    args = parser.parse_args()
    only_ids = {x.strip().upper() for x in args.only.split(",") if x.strip()}

    wm = RAW / "wikimedia"
    sn = RAW / "sonniss"
    oga = RAW / "opengameart"
    ken = RAW / "kenney_rpg"
    doors = RAW / "qubodup-DoorSet/qubodup-DoorSet/flac"

    if only_ids:
        summary_path = ROOT / "build-summary.json"
        if not summary_path.is_file():
            raise FileNotFoundError("--only requires existing art-source/audio/build-summary.json")
        summary = json.loads(summary_path.read_text(encoding="utf-8"))
        built = summary["masters"]
        runtime_summary = summary["runtime"]
        previews = summary.get("previews", {})

        h01 = decode_f32(ROOT / "H01_prayer_hall_ambience_loop.wav")
        h02: list[float] | None = None
        h03: list[float] | None = None

        if "D02" in only_ids:
            d02 = build_d02_samples(doors)
            built["D02"] = {
                "file": "D02_cathedral_door_locked.wav",
                "metrics": save_wav(ROOT / "D02_cathedral_door_locked.wav", d02),
                "edit_range": "0.00s dark wood thud (qubodup-DoorClose06/01 + light reverb) + 0.32s tts/D02_cathedral_guide.wav (Sulafat, 90-7200Hz, stone_reverb tail=1.35s wet=0.34 decay=1.85, active RMS -16.5 dBFS, peak<=0.85)",
            }
            runtime_summary["D02"] = encode_runtime(ROOT / "D02_cathedral_door_locked.wav", "D02", is_loop=False)

        if "H02" in only_ids:
            h02 = build_h02_samples(sn)
            built["H02"] = {
                "file": "H02_starlight_chime.wav",
                "metrics": save_wav(ROOT / "H02_starlight_chime.wav", h02),
                "edit_range": "M1: Crystal_wine_glass_07.wav 0.80-1.55s base (280-6500Hz) + 0.80-2.30s 2x octave (asetrate=384000, 900-4800Hz) x0.265, 95ms soft attack, -18.2 dBFS peak<=0.46",
            }
            runtime_summary["H02"] = encode_runtime(ROOT / "H02_starlight_chime.wav", "H02", is_loop=False)

        if "H03" in only_ids:
            if h02 is None:
                h02 = decode_f32(ROOT / "H02_starlight_chime.wav")
            h03 = build_h03_samples(h02, h01)
            built["H03"] = {
                "file": "H03_altar_resonance.wav",
                "metrics": save_wav(ROOT / "H03_altar_resonance.wav", h03),
                "edit_range": "M1: Extended from new H02 tail (@0.18s) via stone_reverb(2.35s, wet=0.88, decay=2.4) into H01 stone floor (2.80s, -19.8 dBFS, peak<=0.60)",
            }
            runtime_summary["H03"] = encode_runtime(ROOT / "H03_altar_resonance.wav", "H03", is_loop=False)

        if "H02" in only_ids or "H03" in only_ids:
            if h02 is None:
                h02 = decode_f32(ROOT / "H02_starlight_chime.wav")
            if h03 is None:
                h03 = decode_f32(ROOT / "H03_altar_resonance.wav")
            previews["H02x7_H03_starlight_sequence.wav"] = build_starlight_preview(h01, h02, h03)
            previews["cathedral_cutscene_confirm.wav"] = build_cathedral_cutscene_preview(h01, h02, h03)

        total_active_bytes = sum(rt["size_bytes"] for rt in runtime_summary.values())
        out_summary = {
            "master_count": len(built),
            "masters": {k: built[k] for k in sorted(built)},
            "runtime_active_25_bytes": total_active_bytes,
            "runtime": {k: runtime_summary[k] for k in sorted(runtime_summary)},
            "previews": previews,
        }
        summary_path.write_text(json.dumps(out_summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Rebuilt {sorted(only_ids)} while preserving {len(built) - len(only_ids)} existing assets byte-for-byte.")
        print(f"Total runtime size ({len(runtime_summary)} active assets): {total_active_bytes:,} bytes ({total_active_bytes/1024:.1f} KB)")
        for aid in sorted(only_ids):
            if aid in built:
                m = built[aid]["metrics"]
                rt = runtime_summary[aid]
                print(f"  {aid} {built[aid]['file']:34s} master={m['duration_sec']:5.2f}s {m['size_bytes']:7d}B rms={m['rms_db']:6.1f}dB pk={m['peak']:.3f} | rt={rt['file']:8s} {rt['size_bytes']:7d}B md5={rt['md5']} ver={rt['sha256'][:16]}")
        return

    built: dict[str, dict] = {}

    # ------------------------------------------------------------------
    # A01 - South alley window: wringing wet cloth, water falling in basin (~3.2s)
    # ------------------------------------------------------------------
    s_wring = decode_f32(sn / "sponge_26.wav", start=4.9, duration=3.1, af="highpass=f=110,lowpass=f=6800")
    s_water = decode_f32(wm / "Bathtub_water_splashes.ogg", start=3.1, duration=3.1, af="highpass=f=180,lowpass=f=5200")
    a01 = mix_layers(3.2, [
        (0.0, fade(normalize(s_wring, -22), 0.04, 0.12), 0.85),
        (0.08, fade(normalize(s_water, -24), 0.06, 0.20), 0.60),
    ])
    a01 = normalize(fade(a01, 0.02, 0.08), -20.0, 0.78)
    built["A01"] = {
        "file": "A01_wring_cloth.wav",
        "metrics": save_wav(ROOT / "A01_wring_cloth.wav", a01),
        "edit_range": "sponge_26.wav 4.90-8.00s + Bathtub_water_splashes.ogg 3.10-6.20s",
    }
    # Save drip stem for A02
    a01_drip_stem = fade(normalize(decode_f32(wm / "Bathtub_water_splashes.ogg", start=3.4, duration=1.4, af="highpass=f=500,lowpass=f=6000"), -26), 0.03, 0.15)
    save_wav(STEMS / "A01_water_drip_stem.wav", a01_drip_stem)

    # ------------------------------------------------------------------
    # A02 - Adjacent residence: wet cloth shaken onto clothesline (~1.6s)
    # ------------------------------------------------------------------
    s_cloth1 = decode_f32(sn / "cloth_61.wav", start=5.65, duration=1.35, af="highpass=f=100,lowpass=f=7500")
    s_cloth2 = decode_f32(ken / "cloth2.ogg", start=0.0, duration=0.8, af="highpass=f=140,lowpass=f=6500")
    a02 = mix_layers(1.65, [
        (0.02, fade(normalize(s_cloth1, -21), 0.02, 0.12), 0.85),
        (0.28, fade(normalize(s_cloth2, -23), 0.02, 0.10), 0.55),
        (0.20, a01_drip_stem, 0.42),
    ])
    a02 = normalize(fade(a02, 0.015, 0.08), -21.0, 0.78)
    built["A02"] = {
        "file": "A02_wet_cloth_shake.wav",
        "metrics": save_wav(ROOT / "A02_wet_cloth_shake.wav", a02),
        "edit_range": "cloth_61.wav 5.65-7.00s + cloth2.ogg 0.00-0.80s + A01 drip tail",
    }

    # ------------------------------------------------------------------
    # A03 - Residential window: Freja's vocabulary book page turn (~0.95s)
    # ------------------------------------------------------------------
    s_page = decode_f32(wm / "Turning_a_page.ogg", start=1.45, duration=0.95, af="highpass=f=160,lowpass=f=8500")
    s_flip = decode_f32(oga / "book_flips/book_flip.3.ogg", start=0.0, duration=0.75, af="highpass=f=200,lowpass=f=8500")
    a03 = mix_layers(0.95, [
        (0.0, fade(normalize(s_page, -23), 0.02, 0.08), 0.80),
        (0.10, fade(normalize(s_flip, -26), 0.02, 0.08), 0.45),
    ])
    a03 = normalize(fade(a03, 0.015, 0.06), -22.0, 0.75)
    built["A03"] = {
        "file": "A03_page_turn.wav",
        "metrics": save_wav(ROOT / "A03_page_turn.wav", a03),
        "edit_range": "Turning_a_page.ogg 1.45-2.40s + book_flip.3.ogg 0.00-0.75s",
    }

    # ------------------------------------------------------------------
    # A04 - Corner tea shop window: porcelain teacup set onto saucer (~1.35s)
    # ------------------------------------------------------------------
    s_china = decode_f32(sn / "china_plates_002.wav", start=5.00, duration=1.30, af="highpass=f=220,lowpass=f=9000")
    a04 = normalize(fade(s_china, 0.015, 0.12), -22.0, 0.78)
    built["A04"] = {
        "file": "A04_teacup_saucer.wav",
        "metrics": save_wav(ROOT / "A04_teacup_saucer.wav", a04),
        "edit_range": "moving_china_plates_002.wav 5.00-6.30s (porcelain clink + settle)",
    }

    # ------------------------------------------------------------------
    # A05 - Tea shop interior: teapot pouring into cup, stream stopping (~3.4s)
    # ------------------------------------------------------------------
    s_pour_mug = decode_f32(wm / "Pouring_water_in_mug_in_sink.ogg", start=14.6, duration=3.35, af="highpass=f=180,lowpass=f=7200")
    s_pour_wine = decode_f32(sn / "pouring_wine_002.wav", start=0.1, duration=2.9, af="highpass=f=240,lowpass=f=7800")
    a05 = mix_layers(3.45, [
        (0.0, fade(normalize(s_pour_mug, -21), 0.06, 0.18), 0.75),
        (0.15, fade(normalize(s_pour_wine, -23), 0.08, 0.25), 0.50),
    ])
    a05 = normalize(fade(a05, 0.03, 0.14), -21.0, 0.75)
    built["A05"] = {
        "file": "A05_pour_tea.wav",
        "metrics": save_wav(ROOT / "A05_pour_tea.wav", a05),
        "edit_range": "Pouring_water_in_mug_in_sink.ogg 14.60-17.95s + pouring_wine_002.wav 0.10-3.00s",
    }

    # ------------------------------------------------------------------
    # A06 - Main street carriageway: single horse walking on stone, receding (~5.2s)
    # ------------------------------------------------------------------
    s_horse = decode_f32(sn / "horse_stone_03.wav", start=2.2, duration=5.2, af="highpass=f=85,lowpass=f=6800")
    # Apply natural receding distance envelope (1.0 -> 0.18)
    n_h = len(s_horse)
    a06_env = [s_horse[i] * (1.0 - 0.82 * ((i / max(1, n_h - 1)) ** 1.35)) for i in range(n_h)]
    a06 = normalize(fade(a06_env, 0.08, 0.45), -21.0, 0.80)
    built["A06"] = {
        "file": "A06_horse_cobblestone.wav",
        "metrics": save_wav(ROOT / "A06_horse_cobblestone.wav", a06),
        "edit_range": "G4F SFX06 - HORSES - Walking on stone 03.wav 2.20-7.40s with receding fade",
    }

    # ------------------------------------------------------------------
    # A07 - Terrace window: wooden window latch crisp catch (~0.55s)
    # ------------------------------------------------------------------
    s_latch = decode_f32(wm / "Springlocked_cellar_door.ogg", start=6.42, duration=0.50, af="highpass=f=120,lowpass=f=3600")
    s_wood_body = decode_f32(doors / "qubodup-DoorClose01.flac", start=0.0, duration=0.35, af="highpass=f=90,lowpass=f=1400")
    a07 = mix_layers(0.55, [
        (0.01, fade(normalize(s_latch, -21), 0.004, 0.08), 0.80),
        (0.03, fade(normalize(s_wood_body, -24), 0.005, 0.10), 0.55),
    ])
    a07 = normalize(fade(a07, 0.004, 0.05), -21.0, 0.78)
    built["A07"] = {
        "file": "A07_window_latch.wav",
        "metrics": save_wav(ROOT / "A07_window_latch.wav", a07),
        "edit_range": "Springlocked_cellar_door.ogg 6.42-6.92s + qubodup-DoorClose01.flac low-wood layer",
    }

    # ------------------------------------------------------------------
    # A08 - Street-facing room: wooden chair moved lightly across floorboards (~1.5s)
    # ------------------------------------------------------------------
    s_chair = decode_f32(wm / "Creaky_wooden_swivel_chair.ogg", start=2.60, duration=1.50, af="highpass=f=85,lowpass=f=4800")
    a08 = normalize(fade(s_chair, 0.03, 0.15), -21.0, 0.78)
    built["A08"] = {
        "file": "A08_chair_move.wav",
        "metrics": save_wav(ROOT / "A08_chair_move.wav", a08),
        "edit_range": "Creaky_wooden_swivel_chair.ogg 2.60-4.10s",
    }

    # ------------------------------------------------------------------
    # A09 - Side alley to plaza: wall-muffled intermittent wind (9.0s SEAMLESS LOOP)
    # ------------------------------------------------------------------
    s_wind1 = decode_f32(wm / "Howling_wind.ogg", start=14.0, duration=10.0, af="highpass=f=65,lowpass=f=1250")
    s_wind2 = decode_f32(oga / "wind%20woosh%20loop.ogg", start=0.0, duration=5.8, af="highpass=f=80,lowpass=f=1500")
    # Tile s_wind2 gently to add subtle wall-buffeting contour over 10s
    w_combo = mix_layers(10.0, [
        (0.0, normalize(s_wind1, -24), 0.75),
        (0.0, normalize(s_wind2, -28), 0.35),
        (4.8, normalize(s_wind2, -28), 0.30),
    ])
    # Gentle slow gust modulation (never drops to silence; 0.62..1.00)
    w_mod = [w_combo[i] * (0.81 + 0.19 * math.sin(2.0 * math.pi * i / len(w_combo) * 2.0)) for i in range(len(w_combo))]
    a09 = normalize(make_seamless_loop(w_mod, overlap_sec=1.0), -25.0, 0.65)
    built["A09"] = {
        "file": "A09_alley_wind_loop.wav",
        "metrics": save_wav(ROOT / "A09_alley_wind_loop.wav", a09),
        "edit_range": "Howling_wind.ogg 14.00-24.00s + wind woosh loop.ogg, 1.0s circular crossfade (9.0s loop)",
    }

    # ------------------------------------------------------------------
    # A10 - Cathedral plaza edge: pigeons flapping wings and flying off (~2.6s)
    # Constructed from clean real cloth-flutter bursts (zero traffic / zero hawk call)
    # ------------------------------------------------------------------
    flap_src_a = normalize(decode_f32(sn / "cloth_29.wav", start=3.15, duration=0.22, af="highpass=f=220,lowpass=f=4800"), -20)
    flap_src_b = normalize(decode_f32(sn / "cloth_61.wav", start=5.85, duration=0.20, af="highpass=f=260,lowpass=f=5200"), -20)
    flap_src_c = normalize(decode_f32(ken / "cloth1.ogg", start=0.0, duration=0.18, af="highpass=f=240,lowpass=f=4600"), -20)
    flap_src_d = normalize(decode_f32(ken / "cloth3.ogg", start=0.0, duration=0.18, af="highpass=f=200,lowpass=f=4400"), -20)
    flaps = [fade(x, 0.012, 0.045) for x in (flap_src_a, flap_src_b, flap_src_c, flap_src_d)]
    # 3 pigeons taking off with slightly offset 9-12 Hz wingbeat cadences, receding
    pigeon_layers: list[tuple[float, list[float], float]] = []
    birds = [
        (0.05, 0.088, 16, 0.90),
        (0.18, 0.095, 15, 0.72),
        (0.32, 0.082, 14, 0.58),
    ]
    for b_idx, (t0, period, count, base_g) in enumerate(birds):
        for k in range(count):
            t = t0 + k * period + (0.008 * math.sin(k * 1.7 + b_idx))
            # Rising burst then receding flight
            env = math.sin(min(1.0, (k + 1) / 3.0) * math.pi * 0.5) * math.exp(-0.14 * max(0, k - 2))
            src = flaps[(k + b_idx) % len(flaps)]
            pigeon_layers.append((t, src, base_g * env))
    a10 = normalize(fade(mix_layers(2.65, pigeon_layers), 0.02, 0.25), -21.0, 0.80)
    built["A10"] = {
        "file": "A10_pigeon_wings.wav",
        "metrics": save_wav(ROOT / "A10_pigeon_wings.wav", a10),
        "edit_range": "Foley wing-flap flock built from cloth_29.wav / cloth_61.wav / Kenney cloth1,3 (clean, zero city noise)",
    }

    # ------------------------------------------------------------------
    # C01 - Daisy calling out (dry TTS, single shared near/far beacon)
    # ------------------------------------------------------------------
    c01_raw = decode_f32(TTS / "C01_daisy.wav", af="highpass=f=85")
    c01 = normalize(fade(c01_raw, 0.01, 0.04), -17.5, 0.85)
    built["C01"] = {
        "file": "C01_daisy_calling.wav",
        "metrics": save_wav(ROOT / "C01_daisy_calling.wav", c01),
        "edit_range": "tts/C01_daisy.wav full dry take (highpass 85Hz, -17.5 dB RMS)",
    }
    # Save distant cry fragment ("妈妈！" at 1.30-2.45s) as stem for C10
    c01_cry_stem = fade(decode_f32(TTS / "C01_daisy.wav", start=1.30, duration=1.15, af="highpass=f=220,lowpass=f=2600"), 0.04, 0.18)
    c01_cry_stem = normalize(stone_reverb(c01_cry_stem, tail_sec=1.2, wet=0.60, decay=1.3), -24.0, 0.70)
    save_wav(STEMS / "C01_distant_cry_stem.wav", c01_cry_stem)

    # ------------------------------------------------------------------
    # C02 - Old Kohler thinking of New Year ham + potatoes (zero foley overlap)
    # ------------------------------------------------------------------
    s_bag_soft = fade(normalize(decode_f32(sn / "paper_crumple_a4.wav", start=0.1, duration=0.52, af="highpass=f=220,lowpass=f=4200"), -32.0, 0.45), 0.03, 0.16)
    s_jacket = fade(normalize(decode_f32(ken / "cloth1.ogg", start=0.0, duration=0.42, af="highpass=f=120,lowpass=f=3200"), -32.0, 0.45), 0.03, 0.14)
    c02_tts_raw = decode_f32(TTS / "C02_kohler.wav", af="highpass=f=80,equalizer=f=2400:width_type=o:width=1.4:g=2.0")
    c02_tts = fade(normalize_soft(trim_lead(c02_tts_raw), -17.2, 0.85), 0.015, 0.04)
    c02 = mix_layers(len(c02_tts) / RATE + 0.68, [
        (0.02, s_bag_soft, 0.48),
        (0.12, s_jacket, 0.40),
        (0.64, c02_tts, 1.0),
    ])
    c02 = fade(c02, 0.015, 0.05)
    built["C02"] = {
        "file": "C02_kohler_new_year.wav",
        "metrics": save_wav(ROOT / "C02_kohler_new_year.wav", c02),
        "edit_range": "paper_crumple_a4.wav + cloth1.ogg intro (0.02-0.54s, zero overlap) + tts/C02_kohler.wav @ 0.64s",
    }

    # ------------------------------------------------------------------
    # C03 - Old Kohler notices choking fog (sleeve-over-mouth texture on tail)
    # ------------------------------------------------------------------
    c03_dry = decode_f32(TTS / "C03_kohler.wav", af="highpass=f=75")
    c03_muf = decode_f32(TTS / "C03_kohler.wav", af="highpass=f=90,lowpass=f=2600,equalizer=f=380:width_type=o:width=1.4:g=2.5")
    n3 = min(len(c03_dry), len(c03_muf))
    # Transition into subtle sleeve-muffle after ~42% ("这雾……" clear -> sleeve up for "怎么这么呛？")
    c03_blend = []
    for i in range(n3):
        t = i / RATE
        m = max(0.0, min(1.0, (t - 1.85) / 0.45)) * 0.68
        c03_blend.append(c03_dry[i] * (1.0 - m) + c03_muf[i] * m)
    s_sleeve = fade(normalize(decode_f32(ken / "cloth3.ogg", start=0.0, duration=0.55, af="highpass=f=120,lowpass=f=3000"), -28), 0.04, 0.12)
    c03 = mix_layers(n3 / RATE + 0.1, [
        (0.0, normalize_soft(c03_blend, -17.2, 0.86), 1.0),
        (1.65, s_sleeve, 0.42),
    ])
    c03 = normalize_soft(fade(c03, 0.015, 0.05), -17.3, 0.88)
    built["C03"] = {
        "file": "C03_kohler_choking_fog.wav",
        "metrics": save_wav(ROOT / "C03_kohler_choking_fog.wav", c03),
        "edit_range": "tts/C03_kohler.wav with sleeve-muffle blend @ 1.85s + cloth3.ogg sleeve brush @ 1.65s (leveled to -17.3 dB RMS)",
    }

    # ------------------------------------------------------------------
    # C04 - Old Kohler's ham paper bag drop (pure foley: 2 breaths -> heavy paper drop -> drag)
    # ------------------------------------------------------------------
    # Two labored struggling breaths from Sonniss breath_labored_C.wav
    b_raw = decode_f32(sn / "breath_labored_C.wav", start=6.45, duration=2.05, af="highpass=f=95,lowpass=f=4500")
    b_stem = normalize(fade(b_raw, 0.04, 0.12), -20.5, 0.78)
    save_wav(STEMS / "C04_labored_breath_stem.wav", b_stem)

    # Heavy paper-wrapped ham dropping onto stone: dense meat thud + crisp kraft-paper crunch
    thud_low = fade(normalize(decode_f32(doors / "qubodup-DoorClose06.flac", start=0.0, duration=0.45, af="highpass=f=45,lowpass=f=420"), -15), 0.004, 0.15)
    thud_mass = fade(normalize(decode_f32(ken / "dropLeather.ogg", start=0.0, duration=0.42, af="highpass=f=70,lowpass=f=2200"), -16), 0.004, 0.12)
    paper_hit = fade(normalize(decode_f32(sn / "paper_crumple_a4.wav", start=0.18, duration=0.85, af="highpass=f=220,lowpass=f=7800"), -16), 0.006, 0.18)

    # Hand dragging paper bag back toward chest across pavement
    paper_drag1 = fade(normalize(decode_f32(sn / "paper_crumple_a4.wav", start=0.95, duration=1.15, af="highpass=f=200,lowpass=f=6800"), -18), 0.04, 0.22)
    paper_drag2 = fade(normalize(decode_f32(wm / "Book_paper_pages_assorted.ogg", start=4.2, duration=1.05, af="highpass=f=240,lowpass=f=5600"), -20), 0.05, 0.20)
    drag_body = fade(normalize(decode_f32(ken / "cloth1.ogg", start=0.0, duration=0.80, af="highpass=f=90,lowpass=f=1800"), -21), 0.05, 0.18)

    c04 = mix_layers(4.85, [
        (0.05, normalize_soft(b_stem, -17.5, 0.85), 0.92),
        (2.18, thud_low, 0.95),
        (2.19, thud_mass, 0.78),
        (2.17, paper_hit, 0.88),
        (3.30, paper_drag1, 0.85),
        (3.38, paper_drag2, 0.62),
        (3.35, drag_body, 0.50),
    ])
    c04 = normalize_soft(fade(c04, 0.02, 0.12), -17.6, 0.88)
    built["C04"] = {
        "file": "C04_kohler_bag_drop.wav",
        "metrics": save_wav(ROOT / "C04_kohler_bag_drop.wav", c04),
        "edit_range": "breath_labored_C.wav 6.45-8.50s -> thud+paper impact @2.18s -> paper drag @3.30s (leveled to -17.6 dB RMS)",
    }

    # ------------------------------------------------------------------
    # C05 - Liv counting laundry & worrying about kitchen work
    # ------------------------------------------------------------------
    c05_tts = normalize_soft(decode_f32(TTS / "C05_liv.wav", af="highpass=f=85"), -17.0, 0.86)
    c05_hang = fade(a02, 0.02, 0.15)
    c05 = mix_layers(len(c05_tts) / RATE + 0.75, [
        (0.02, c05_hang, 0.38),
        (0.65, c05_tts, 1.0),
    ])
    c05 = normalize_soft(fade(c05, 0.015, 0.05), -17.3, 0.88)
    built["C05"] = {
        "file": "C05_liv_laundry_worry.wav",
        "metrics": save_wav(ROOT / "C05_liv_laundry_worry.wav", c05),
        "edit_range": "A02 cloth hang intro (0.02s) + tts/C05_liv.wav @ 0.65s (leveled to -17.3 dB RMS)",
    }

    # ------------------------------------------------------------------
    # C06 - Liv telling Freja to pick up Daisy; Freja answers from indoors
    # ------------------------------------------------------------------
    c06a = normalize_soft(decode_f32(TTS / "C06a_liv.wav", af="highpass=f=85"), -17.0, 0.86)
    c06b_dry = normalize_soft(decode_f32(TTS / "C06b_freja.wav", af="highpass=f=110,lowpass=f=5800"), -18.5, 0.82)
    # Slight indoor room recession on Freja's bright "好。"
    c06b_room = fade(stone_reverb(c06b_dry, tail_sec=0.35, wet=0.22, decay=0.45), 0.01, 0.06)
    t_freja = len(c06a) / RATE + 0.25
    c06 = mix_layers(t_freja + len(c06b_room) / RATE + 0.15, [
        (0.05, c06a, 1.0),
        (t_freja, c06b_room, 0.78),
    ])
    c06 = normalize_soft(fade(c06, 0.015, 0.05), -17.4, 0.88)
    built["C06"] = {
        "file": "C06_liv_freja_farewell.wav",
        "metrics": save_wav(ROOT / "C06_liv_freja_farewell.wav", c06),
        "edit_range": "tts/C06a_liv.wav @ 0.05s + tts/C06b_freja.wav (indoor room perspective) @ 2.69s (leveled to -17.4 dB RMS)",
    }

    # ------------------------------------------------------------------
    # C07 - Liv collapses: room door moves -> separate cough layer -> Freja -> Liv
    # ------------------------------------------------------------------
    c07_door = fade(normalize(decode_f32(doors / "qubodup-DoorOpen05.flac", start=0.0, duration=0.72, af="highpass=f=90,lowpass=f=3600"), -22), 0.02, 0.10)
    # Separate female cough stem (from Wikimedia CC BY 2.0 medical cough clips S3 & S5)
    cough1 = fade(normalize(decode_f32(wm / "cough_S3.ogg", af="highpass=f=130,lowpass=f=6500"), -18), 0.008, 0.04)
    cough2 = fade(normalize(decode_f32(wm / "cough_S5.ogg", af="highpass=f=140,lowpass=f=6500"), -18), 0.008, 0.04)
    c07_cough_layer = mix_layers(1.55, [
        (0.0, cough1, 0.90),
        (0.58, cough2, 0.85),
        (1.02, cough1, 0.65),
    ])
    c07_cough_layer = normalize(fade(c07_cough_layer, 0.01, 0.08), -19.0, 0.82)
    save_wav(STEMS / "C07_cough_layer_stem.wav", c07_cough_layer)

    c07a = normalize_soft(decode_f32(TTS / "C07a_freja.wav", af="highpass=f=95"), -16.8, 0.86)
    c07b = normalize_soft(decode_f32(TTS / "C07b_liv.wav", af="highpass=f=85"), -16.8, 0.86)
    t_freja7 = 2.10
    t_liv7 = t_freja7 + len(c07a) / RATE + 0.15
    c07_total = t_liv7 + len(c07b) / RATE + 0.15
    c07 = mix_layers(c07_total, [
        (0.02, c07_door, 0.65),
        (0.55, c07_cough_layer, 0.82),
        (t_freja7, c07a, 1.0),
        (t_liv7, c07b, 1.0),
    ])
    c07 = normalize_soft(fade(c07, 0.015, 0.05), -17.3, 0.88)
    built["C07"] = {
        "file": "C07_liv_collapse.wav",
        "metrics": save_wav(ROOT / "C07_liv_collapse.wav", c07),
        "edit_range": "door @0.02s -> separate cough stem @0.55s -> tts/C07a_freja @2.10s -> tts/C07b_liv @4.57s (leveled to -17.3 dB RMS)",
    }

    # ------------------------------------------------------------------
    # C08 - Verified Liv hidden money take (dry original preserved in tts/C08_liv.wav, leveled to match C01-C09)
    # ------------------------------------------------------------------
    c08_dry_path = TTS / "C08_liv.wav"
    if not c08_dry_path.is_file():
        raise FileNotFoundError("Missing preserved dry tts/C08_liv.wav")
    # Smooth lookahead dynamics + limiter avoids waveshaper harmonics so 48 kbps MP3 has zero inter-sample clipping
    c08_raw = decode_f32(
        c08_dry_path,
        af="highpass=f=85,acompressor=threshold=-24dB:ratio=2.8:attack=6:release=110:makeup=5dB,volume=4dB,alimiter=limit=0.82:attack=5:release=60:level=false",
    )
    c08 = normalize(fade(c08_raw, 0.01, 0.04), -17.5, 0.82)
    built["C08"] = {
        "file": "C08_liv_hidden_money.wav",
        "metrics": save_wav(ROOT / "C08_liv_hidden_money.wav", c08),
        "edit_range": "tts/C08_liv.wav (verified take preserved untouched; lookahead leveled to -17.5 dB RMS, zero MP3 clipping)",
    }

    # ------------------------------------------------------------------
    # C09 - School evacuation: scattered student coughs -> teacher -> hurried shoes starting off
    # ------------------------------------------------------------------
    stu_c1 = fade(normalize(decode_f32(wm / "cough_S5.ogg", af="asetrate=16000*1.16,aresample=24000,highpass=f=180,lowpass=f=4200"), -23), 0.01, 0.04)
    stu_c2 = fade(normalize(decode_f32(wm / "cough_S3.ogg", af="asetrate=16000*1.10,aresample=24000,highpass=f=180,lowpass=f=3800"), -25), 0.01, 0.04)
    c09_tts = normalize_soft(decode_f32(TTS / "C09_teacher.wav", af="highpass=f=80"), -16.5, 0.86)
    steps = [fade(normalize(decode_f32(ken / f"footstep0{i}.ogg", af="highpass=f=110,lowpass=f=5500"), -21), 0.004, 0.04) for i in range(5)]
    c09_layers: list[tuple[float, list[float], float]] = [
        (0.05, stu_c1, 0.68),
        (0.62, stu_c2, 0.55),
        (1.00, c09_tts, 1.0),
    ]
    # Several pairs of children's shoes starting off right as teacher finishes
    t_steps = 1.00 + len(c09_tts) / RATE - 0.15
    step_times = [0.00, 0.14, 0.26, 0.34, 0.45, 0.58, 0.68, 0.82, 0.94, 1.08, 1.24, 1.40, 1.56]
    for idx, dt in enumerate(step_times):
        g = 0.60 * math.exp(-0.10 * idx)
        c09_layers.append((t_steps + dt, steps[idx % len(steps)], g))
    c09 = mix_layers(t_steps + 1.95, c09_layers)
    c09 = normalize_soft(fade(c09, 0.015, 0.15), -17.3, 0.88)
    built["C09"] = {
        "file": "C09_school_evacuation.wav",
        "metrics": save_wav(ROOT / "C09_school_evacuation.wav", c09),
        "edit_range": "student coughs (0.05-1.0s) + tts/C09_teacher.wav @1.00s + group footsteps @3.25-5.10s (leveled to -17.3 dB RMS)",
    }

    # ------------------------------------------------------------------
    # C10 - Dream crowd (mixed from existing stems: distant cough + close uneven breath + farther cry -> silence)
    # ------------------------------------------------------------------
    dist_cough = fade(normalize(decode_f32(oga / "old-man-cough.flac", start=0.0, duration=2.4, af="highpass=f=220,lowpass=f=2600"), -22), 0.05, 0.25)
    dist_cough = stone_reverb(dist_cough, tail_sec=1.0, wet=0.48, decay=1.2)
    dist_cough2 = stone_reverb(fade(decode_f32(STEMS / "C07_cough_layer_stem.wav", af="highpass=f=260,lowpass=f=2800"), 0.04, 0.15), tail_sec=0.8, wet=0.45, decay=1.0)
    close_breath = fade(decode_f32(STEMS / "C04_labored_breath_stem.wav", start=0.0, duration=1.85), 0.06, 0.22)
    far_cry = decode_f32(STEMS / "C01_distant_cry_stem.wav")
    c10 = mix_layers(6.60, [
        (0.10, normalize_soft(dist_cough, -19.5, 0.82), 0.78),
        (1.35, normalize_soft(close_breath, -17.5, 0.85), 0.92),
        (2.05, normalize_soft(dist_cough2, -21.0, 0.80), 0.62),
        (2.45, normalize_soft(far_cry, -19.5, 0.82), 0.72),
    ])
    # Smooth dissolution into dreamlike stillness over final 1.6s, leveled to cut clearly through street rain
    c10 = normalize_soft(fade(c10, 0.08, 1.35), -17.8, 0.88)
    built["C10"] = {
        "file": "C10_dream_crowd.wav",
        "metrics": save_wav(ROOT / "C10_dream_crowd.wav", c10),
        "edit_range": "Stem mix: distant cough (0.10s) + C04 close breath (1.35s) + C07 distant cough (2.05s) + C01 far cry (2.45s) -> stillness (leveled to -17.8 dB RMS)",
    }

    # ------------------------------------------------------------------
    # D01 - Saint Samuel Cathedral double doors opening (synced to 1.875s Door_Open + tail)
    # High-impact mix so timber start, iron hinge groan, and 1.875s settle cut cleanly through street/umbrella rain
    # ------------------------------------------------------------------
    # Part 1 (0.00-0.55s): monumental timber unlatch & initial start (deep weight + clear wooden articulation)
    d_start_low = fade(normalize(decode_f32(doors / "qubodup-DoorOpen07.flac", start=0.0, duration=0.62, af="asetrate=96000*0.72,aresample=24000,highpass=f=42,lowpass=f=3600,equalizer=f=150:width_type=o:width=1.3:g=3.0"), -14.0, 0.88), 0.006, 0.12)
    d_start_click = fade(normalize(decode_f32(doors / "qubodup-DoorOpen07.flac", start=0.0, duration=0.35, af="highpass=f=500,lowpass=f=4800"), -17.0, 0.82), 0.004, 0.08)
    # Part 2 (0.14-1.86s): heavy iron hinge slow friction groan with mid-high presence so it reads clearly in rain
    d_hinge = fade(normalize(decode_f32(sn / "creepy_door_slow_creak_03.wav", start=4.35, duration=1.72, af="asetrate=48000*0.78,aresample=24000,highpass=f=75,lowpass=f=4600,equalizer=f=1600:width_type=o:width=1.5:g=3.5"), -13.5, 0.88), 0.06, 0.16)
    # Wood body drag through the 1.875s swing
    d_wood = fade(normalize(decode_f32(doors / "qubodup-DoorOpen05.flac", start=0.0, duration=0.95, af="asetrate=96000*0.68,aresample=24000,highpass=f=45,lowpass=f=1900,equalizer=f=220:width_type=o:width=1.4:g=2.5"), -15.5, 0.85), 0.04, 0.22)
    # Part 3 (1.78-2.28s): weighty leaf settle right on 1.875s (deep thump + audible timber stop knock for mobile speakers)
    d_settle_sub = fade(normalize(decode_f32(doors / "qubodup-DoorClose06.flac", start=0.0, duration=0.58, af="asetrate=44100*0.66,aresample=24000,highpass=f=38,lowpass=f=720,equalizer=f=110:width_type=o:width=1.3:g=3.5"), -13.5, 0.88), 0.010, 0.16)
    d_settle_wood = fade(normalize(decode_f32(doors / "qubodup-DoorClose06.flac", start=0.0, duration=0.38, af="asetrate=44100*0.82,aresample=24000,highpass=f=260,lowpass=f=2800"), -15.5, 0.84), 0.006, 0.10)

    d01_dry = mix_layers(2.35, [
        (0.00, d_start_low, 0.96),
        (0.00, d_start_click, 0.55),
        (0.14, d_hinge, 0.96),
        (0.45, d_wood, 0.72),
        (1.78, d_settle_sub, 0.98),
        (1.79, d_settle_wood, 0.62),
    ])
    d01_wet = stone_reverb(d01_dry, tail_sec=0.95, wet=0.28, decay=1.35)
    d01 = normalize_soft(fade(d01_wet[:round(3.15 * RATE)], 0.006, 0.30), -14.2, 0.90)
    built["D01"] = {
        "file": "D01_cathedral_door_open.wav",
        "metrics": save_wav(ROOT / "D01_cathedral_door_open.wav", d01),
        "edit_range": "Synced to 1.875s Door_Open (loudness-boosted): timber start (0.0s) + iron hinge presence (0.14-1.86s) + wood drag + leaf settle (1.78-1.95s) + stone tail (to 3.15s)",
    }

    # ------------------------------------------------------------------
    # D02 - Saint Samuel Cathedral locked door heavy timber bump (Candidate A, pure CC0, no metal latch)
    # ------------------------------------------------------------------
    d02 = build_d02_samples(doors)
    built["D02"] = {
        "file": "D02_cathedral_door_locked.wav",
        "metrics": save_wav(ROOT / "D02_cathedral_door_locked.wav", d02),
        "edit_range": "0.00s dark wood thud (qubodup-DoorClose06/01 + light reverb) + 0.32s tts/D02_cathedral_guide.wav (Sulafat, 90-7200Hz, stone_reverb tail=1.35s wet=0.34 decay=1.85, active RMS -16.5 dBFS, peak<=0.85)",
    }

    # ------------------------------------------------------------------
    # H01 - Prayer hall interior room tone (10.0s SEAMLESS LOOP)
    # ------------------------------------------------------------------
    h01_src = decode_f32(sn / "room_tone_light_2.wav", start=12.0, duration=11.0, af="highpass=f=38,lowpass=f=1800,equalizer=f=110:width_type=o:width=1.6:g=4.0,equalizer=f=320:width_type=o:width=1.5:g=1.5")
    # Add subtle cavernous stone air diffusion before circular loop cut
    h01_diff = stone_reverb(h01_src, tail_sec=0.5, wet=0.32, decay=1.8)[:len(h01_src)]
    h01_loop = make_seamless_loop(h01_diff, overlap_sec=1.0)
    h01 = normalize(h01_loop, -30.0, 0.45)
    built["H01"] = {
        "file": "H01_prayer_hall_ambience_loop.wav",
        "metrics": save_wav(ROOT / "H01_prayer_hall_ambience_loop.wav", h01),
        "edit_range": "Room Tone Light Household 2.wav 12.0-23.0s sculpted for vaulted stone hall, 1.0s circular crossfade (10.0s loop)",
    }

    # ------------------------------------------------------------------
    # H02 - One starlight aperture lighting up (M1: ~0.75s base + 2x octave shimmer, -18.2 dBFS)
    # ------------------------------------------------------------------
    h02 = build_h02_samples(sn)
    built["H02"] = {
        "file": "H02_starlight_chime.wav",
        "metrics": save_wav(ROOT / "H02_starlight_chime.wav", h02),
        "edit_range": "M1: Crystal_wine_glass_07.wav 0.80-1.55s base (280-6500Hz) + 0.80-2.30s 2x octave (asetrate=384000, 900-4800Hz) x0.265, 95ms soft attack, -18.2 dBFS peak<=0.46",
    }

    # ------------------------------------------------------------------
    # H03 - Altar stone hall resonance (M1: ~2.8s extended from new H02 tail returning to H01, -19.8 dBFS)
    # ------------------------------------------------------------------
    h03 = build_h03_samples(h02, h01)
    built["H03"] = {
        "file": "H03_altar_resonance.wav",
        "metrics": save_wav(ROOT / "H03_altar_resonance.wav", h03),
        "edit_range": "M1: Extended from new H02 tail (@0.18s) via stone_reverb(2.35s, wet=0.88, decay=2.4) into H01 stone floor (2.80s, -19.8 dBFS, peak<=0.60)",
    }

    # ------------------------------------------------------------------
    # Preview 1: 7x H02 (0.62s cadence) followed by H03 (+3.90s from star 1) over H01
    # ------------------------------------------------------------------
    prev_stars_meta = build_starlight_preview(h01, h02, h03)
    prev_cathedral_meta = build_cathedral_cutscene_preview(h01, h02, h03)

    # ------------------------------------------------------------------
    # Preview 2: Representative dialogue clues + C10 + D01 mixed over project street rain (0.55 runtime gain)
    # ------------------------------------------------------------------
    rain_path = REPO / "character-miniprogram/src/sub-pack-2/roam/static/audio/sfx-rain-light-ambience-loop.wav"
    rain_12 = decode_f32(rain_path)
    rain_layers: list[tuple[float, list[float], float]] = []
    cursor = 0.8
    for cid in ("C01", "C02", "C03", "C04", "C05", "C07", "C08", "C09", "C10", "D01"):
        seg = decode_f32(ROOT / built[cid]["file"])
        gain = 1.0 if cid == "D01" else 0.95
        rain_layers.append((cursor, seg, gain))
        cursor += len(seg) / RATE + 0.65
    total_rain_sec = cursor + 0.6
    reps = math.ceil((total_rain_sec * RATE) / max(1, len(rain_12))) + 1
    rain_bed = (rain_12 * reps)[:round(total_rain_sec * RATE)]
    prev_rain = normalize(fade(mix_layers(total_rain_sec, [(0.0, rain_bed, 0.55)] + rain_layers), 0.05, 0.4), -19.0, 0.90)
    prev_rain_meta = save_wav(PREVIEWS / "dialogue_in_rain_check.wav", prev_rain)

    # ------------------------------------------------------------------
    # Runtime encoded versions for all 25 items (all active)
    # ------------------------------------------------------------------
    runtime_summary = {}
    total_active_bytes = 0
    for aid, info in sorted(built.items()):
        is_loop = aid in ("A09", "H01")
        rt = encode_runtime(ROOT / info["file"], aid, is_loop=is_loop)
        runtime_summary[aid] = rt
        total_active_bytes += rt["size_bytes"]

    summary = {
        "master_count": len(built),
        "masters": built,
        "runtime_active_25_bytes": total_active_bytes,
        "runtime": runtime_summary,
        "previews": {
            "H02x7_H03_starlight_sequence.wav": prev_stars_meta,
            "cathedral_cutscene_confirm.wav": prev_cathedral_meta,
            "dialogue_in_rain_check.wav": prev_rain_meta,
        },
    }
    (ROOT / "build-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Built {len(built)} masters + 2 previews + {len(runtime_summary)} runtime assets.")
    print(f"Total runtime size (25 active assets): {total_active_bytes:,} bytes ({total_active_bytes/1024:.1f} KB)")
    for aid in sorted(built):
        m = built[aid]["metrics"]
        rt = runtime_summary[aid]
        print(f"  {aid} {built[aid]['file']:34s} master={m['duration_sec']:5.2f}s {m['size_bytes']:7d}B rms={m['rms_db']:6.1f}dB pk={m['peak']:.3f} | rt={rt['file']:8s} {rt['size_bytes']:7d}B")


if __name__ == "__main__":
    main()
