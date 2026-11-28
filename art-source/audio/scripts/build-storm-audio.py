#!/usr/bin/env python3
"""Build final selected storm cutscene audio assets (S01, S02, S03) for Return to 1349.

Selected versions:
  - S01 (Oracle B): Algenib dry TTS ("奇克，你越界了。") + overcast-sky convolution IR + subtle divine low harmonic
  - S02 (Wind A):   Sonniss blustery + harsh mountain + pass-by sweetener, dynamic lowpass west->street->east sweep
  - S03 (Thunder A): Sonniss Soundopolis Boom 005 + InspectorJ Distant 01 rolling district tail

Also exports:
  - Compact 64 kbps 24 kHz mono runtime MP3s to art-source/audio/runtime/ and tmp/cos-upload/audio/
  - Full cutscene confirmation preview (S01 -> S02 -> S03 -> Street Rain -> Umbrella Rain) to
    art-source/audio/previews/S01_S02_S03_storm_sequence_confirm.wav and ~/Downloads/
"""
from __future__ import annotations

import array
import hashlib
import json
import math
import random
import shutil
import subprocess
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]  # art-source/audio
REPO = ROOT.parents[1]
RAW_SONNISS = ROOT / "raw/sonniss"
RAW_CAND = ROOT / "raw/storm_candidates"
TTS_DIR = ROOT / "tts"
TTS_CAND = TTS_DIR / "storm_candidates"
PREVIEWS = ROOT / "previews"
RUNTIME = ROOT / "runtime"
COS_STAGE = REPO / "tmp/cos-upload/audio"
DOWNLOADS = Path("/Users/jaelowen/Downloads")
RAIN_STREET = REPO / "character-miniprogram/src/sub-pack-2/roam/static/audio/sfx-rain-light-ambience-loop.wav"
RAIN_UMBRELLA = REPO / "character-miniprogram/src/sub-pack-2/roam/static/audio/sfx-rain-on-umbrella-loop.wav"
COS_AUDIO_BASE = "https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audio"

RATE = 24000
MP3_BITRATE = "64k"

SELECTED_RAW = [
    "wind_sr_blustery_08.wav",
    "wind_sr_harsh_mtn_02.wav",
    "wind_whoosh_slide_15.wav",
    "thunder_sp_boom_005.wav",
    "thunder_insj_distant_01.wav",
]


def ensure_preserved_sources() -> None:
    RAW_SONNISS.mkdir(parents=True, exist_ok=True)
    for name in SELECTED_RAW:
        dst = RAW_SONNISS / name
        src = RAW_CAND / name
        if not dst.is_file():
            if not src.is_file():
                raise FileNotFoundError(f"Missing selected raw file: {name}")
            shutil.copy2(src, dst)

    dry_wav_dst = TTS_DIR / "S01_lord_of_storms.wav"
    dry_json_dst = TTS_DIR / "S01_lord_of_storms.json"
    if not dry_wav_dst.is_file():
        shutil.copy2(TTS_CAND / "S01_dry_Algenib.wav", dry_wav_dst)
    if not dry_json_dst.is_file():
        meta = json.loads((TTS_CAND / "S01_dry_Algenib.json").read_text(encoding="utf-8"))
        meta["id"] = "S01_lord_of_storms"
        meta["asset"] = "S01 风暴之主神谕（“奇克，你越界了。”）"
        meta["character"] = "风暴之主 (Lord of Storms)"
        dry_json_dst.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def read_f32(path: Path, start: float = 0.0, duration: float | None = None, af: str | None = None, rate: int = RATE) -> list[float]:
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-v", "error"]
    if start > 0:
        cmd += ["-ss", f"{start:.3f}"]
    cmd += ["-i", str(path)]
    if duration is not None:
        cmd += ["-t", f"{duration:.3f}"]
    cmd += ["-map", "0:a:0"]
    if af:
        cmd += ["-af", af]
    cmd += ["-ac", "1", "-ar", str(rate), "-f", "f32le", "-"]
    return list(array.array("f", subprocess.check_output(cmd)))


def write_wav(path: Path, samples: list[float], rate: int = RATE) -> None:
    pcm = array.array("h", (max(-32767, min(32767, round(x * 32767.0))) for x in samples))
    with wave.open(str(path), "wb") as w:
        w.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        w.writeframes(pcm.tobytes())


def rms(buf: list[float]) -> float:
    return math.sqrt(sum(x * x for x in buf) / max(1, len(buf)))


def norm(buf: list[float], target_db: float = -18.0, peak_lim: float = 0.86) -> list[float]:
    r = rms(buf)
    p = max((abs(x) for x in buf), default=0.0)
    if r < 1e-8 or p < 1e-8:
        return list(buf)
    g = min((10.0 ** (target_db / 20.0)) / r, peak_lim / p)
    return [x * g for x in buf]


def soft_limit(buf: list[float], target_db: float = -15.5, peak_lim: float = 0.88, thresh_db: float = -34.0) -> list[float]:
    win = round(0.025 * RATE)
    active = []
    for i in range(0, len(buf), win):
        seg = buf[i:i + win]
        if 20.0 * math.log10(max(rms(seg), 1e-9)) > thresh_db:
            active.extend(seg)
    r = rms(active) if active else rms(buf)
    if r < 1e-8:
        return list(buf)
    g = (10.0 ** (target_db / 20.0)) / r
    out = []
    for x in buf:
        v = x * g
        av = abs(v)
        if av > 0.74:
            av = 0.74 + (peak_lim - 0.74) * math.tanh((av - 0.74) / 0.28)
            out.append(math.copysign(av, v))
        else:
            out.append(v)
    return out


def fade(buf: list[float], fi: float = 0.015, fo: float = 0.24) -> list[float]:
    out = list(buf)
    n = len(out)
    ni = min(n, round(fi * RATE))
    no = min(n, round(fo * RATE))
    for i in range(ni):
        out[i] *= 0.5 * (1.0 - math.cos(math.pi * i / max(1, ni)))
    for i in range(no):
        out[n - 1 - i] *= 0.5 * (1.0 - math.cos(math.pi * i / max(1, no)))
    return out


def mix_layers(total_sec: float, layers: list[tuple[float, list[float], float]]) -> list[float]:
    n = round(total_sec * RATE)
    out = [0.0] * n
    for offset_sec, samples, gain in layers:
        idx0 = round(offset_sec * RATE)
        for i, v in enumerate(samples):
            j = idx0 + i
            if 0 <= j < n:
                out[j] += v * gain
    return out


def trim_and_pad_dry(samples: list[float], lead_pad: float = 0.08, tail_pad: float = 0.08) -> list[float]:
    win = round(0.015 * RATE)
    start = 0
    for i in range(0, len(samples), win):
        if 20.0 * math.log10(max(rms(samples[i:i + win]), 1e-9)) > -42.0:
            start = max(0, i - round(lead_pad * RATE))
            break
    end = len(samples)
    for i in range(len(samples) - win, start, -win):
        if 20.0 * math.log10(max(rms(samples[i:i + win]), 1e-9)) > -44.0:
            end = min(len(samples), i + win + round(tail_pad * RATE))
            break
    return samples[start:end]


def trim_silence_tail(buf: list[float], thresh_db: float = -56.0, keep_tail: float = 0.28) -> list[float]:
    win = round(0.03 * RATE)
    end = len(buf)
    for i in range(len(buf) - win, 0, -win):
        if 20.0 * math.log10(max(rms(buf[i:i + win]), 1e-9)) > thresh_db:
            end = min(len(buf), i + win + round(keep_tail * RATE))
            break
    return buf[:end]


def build_sky_ir(out_wav: Path) -> Path:
    rng = random.Random(134902)
    duration_sec = 2.55
    predelay_ms = 58.0
    decay_sec = 1.08
    early_taps = [(58, 0.38), (104, 0.31), (168, 0.24), (248, 0.18), (355, 0.13)]
    air_damp = 0.85

    n = round(duration_sec * RATE)
    ir = [0.0] * n
    for t_ms, gain in early_taps:
        idx = round((t_ms / 1000.0) * RATE)
        spread = round(0.006 * RATE)
        for k in range(-spread, spread + 1):
            j = idx + k
            if 0 <= j < n:
                win = 0.5 * (1.0 + math.cos(math.pi * k / max(1, spread)))
                ir[j] += gain * win * (0.55 + 0.45 * rng.uniform(-1.0, 1.0))

    pd = round((predelay_ms / 1000.0) * RATE)
    lp = lp2 = 0.0
    for i in range(pd, n):
        t = (i - pd) / RATE
        bloom = min(1.0, t / 0.045)
        bloom = bloom * bloom * (3.0 - 2.0 * bloom)
        env = bloom * (0.68 * math.exp(-t / (decay_sec * 0.45)) + 0.32 * math.exp(-t / decay_sec))
        alpha = max(0.06, 0.48 * math.exp(-t * air_damp))
        white = rng.uniform(-1.0, 1.0)
        lp = lp + alpha * (white - lp)
        lp2 = lp2 + (alpha * 0.85) * (lp - lp2)
        ir[i] += lp2 * env * 0.42

    fo = min(n, round(0.18 * RATE))
    for i in range(fo):
        ir[n - 1 - i] *= 0.5 * (1.0 - math.cos(math.pi * i / max(1, fo)))

    energy = math.sqrt(sum(x * x for x in ir))
    if energy > 1e-9:
        scale = 0.85 / energy
        ir = [max(-0.95, min(0.95, x * scale)) for x in ir]
    write_wav(out_wav, ir)
    return out_wav


def swept_passby_wind(samples: list[float], peak_t: float, rise_w: float, fall_w: float, min_fc: float, max_fc: float) -> list[float]:
    n = len(samples)
    out = [0.0] * n
    lp1 = lp2 = 0.0
    for i, x in enumerate(samples):
        t = i / RATE
        if t < peak_t:
            u = (peak_t - t) / max(0.05, rise_w)
            shape = math.exp(-0.5 * u * u * 1.45)
        else:
            u = (t - peak_t) / max(0.05, fall_w)
            shape = math.exp(-0.5 * u * u * 1.15)
        ei = min(1.0, t / 0.45)
        ei = ei * ei * (3.0 - 2.0 * ei)
        eo = min(1.0, (n - 1 - i) / (0.75 * RATE))
        eo = eo * eo * (3.0 - 2.0 * eo)
        env = (0.14 + 0.86 * shape) * ei * eo
        fc = min_fc * ((max_fc / min_fc) ** (shape ** 0.85))
        alpha = 1.0 - math.exp(-2.0 * math.pi * fc / RATE)
        lp1 += alpha * (x - lp1)
        lp2 += alpha * (lp1 - lp2)
        out[i] = lp2 * env
    return out


def probe_and_verify(path: Path) -> dict:
    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error",
        "-show_entries", "stream=codec_name,sample_rate,channels,bits_per_sample,bit_rate:format=duration,size",
        "-of", "json", str(path),
    ]).decode("utf-8"))
    subprocess.check_call([
        "ffmpeg", "-hide_banner", "-nostdin", "-v", "error", "-xerror",
        "-i", str(path), "-map", "0:a:0", "-f", "null", "-",
    ])
    s = read_f32(path)
    pk = max((abs(x) for x in s), default=0.0)
    r = rms(s)
    end_r = rms(s[-round(0.05 * RATE):])
    data = path.read_bytes()
    sha256 = hashlib.sha256(data).hexdigest()
    md5 = hashlib.md5(data).hexdigest()
    st = info["streams"][0]
    fmt = info["format"]
    return {
        "codec": st.get("codec_name"),
        "sample_rate": int(st.get("sample_rate", 0)),
        "channels": int(st.get("channels", 0)),
        "duration_sec": round(float(fmt.get("duration", 0.0)), 4),
        "size_bytes": int(fmt.get("size", 0)),
        "rms_db": round(20.0 * math.log10(max(r, 1e-9)), 2),
        "peak": round(pk, 4),
        "clipped": pk >= 0.995,
        "end_50ms_db": round(20.0 * math.log10(max(end_r, 1e-9)), 1),
        "full_decode": "passed",
        "md5": md5,
        "sha256": sha256,
        "version": sha256[:16],
    }


def encode_mp3(master_wav: Path, out_name: str) -> dict:
    rt_path = RUNTIME / out_name
    subprocess.check_call([
        "ffmpeg", "-hide_banner", "-nostdin", "-v", "error", "-y",
        "-i", str(master_wav), "-map", "0:a:0",
        "-ac", "1", "-ar", str(RATE),
        "-c:a", "libmp3lame", "-b:a", MP3_BITRATE,
        "-write_xing", "0", str(rt_path),
    ])
    COS_STAGE.mkdir(parents=True, exist_ok=True)
    cos_path = COS_STAGE / out_name
    shutil.copy2(rt_path, cos_path)
    meta = probe_and_verify(cos_path)
    meta["file"] = out_name
    meta["runtime_path"] = f"art-source/audio/runtime/{out_name}"
    meta["cos_stage_path"] = f"tmp/cos-upload/audio/{out_name}"
    meta["cos_object_key"] = f"audio/{out_name}"
    meta["cos_url"] = f"{COS_AUDIO_BASE}/{out_name}"
    return meta


def main() -> None:
    ensure_preserved_sources()
    stems_dir = ROOT / "stems"
    stems_dir.mkdir(parents=True, exist_ok=True)

    # ------------------------------------------------------------------
    # S01: Lord of Storms Oracle (Selected Version B: Algenib + overcast sky IR)
    # ------------------------------------------------------------------
    dry_src = TTS_DIR / "S01_lord_of_storms.wav"
    dry_af = (
        "highpass=f=72,"
        "equalizer=f=160:width_type=o:width=1.3:g=2.8,"
        "equalizer=f=2900:width_type=o:width=1.4:g=3.2,"
        "equalizer=f=4500:width_type=o:width=1.2:g=1.4,"
        "acompressor=threshold=-21dB:ratio=2.8:attack=5:release=100:makeup=3dB"
    )
    dry_prep = trim_and_pad_dry(read_f32(dry_src, af=dry_af), lead_pad=0.08, tail_pad=0.08)
    dry_norm = soft_limit(dry_prep, target_db=-16.0, peak_lim=0.84, thresh_db=-35.0)
    tmp_dry = stems_dir / "_tmp_s01_dry.wav"
    ir_wav = stems_dir / "S01_overcast_sky_ir.wav"
    write_wav(tmp_dry, dry_norm)
    build_sky_ir(ir_wav)

    wet_af = "highpass=f=170,lowpass=f=2800,equalizer=f=320:width_type=o:width=1.4:g=1.2"
    wet_raw = subprocess.check_output([
        "ffmpeg", "-hide_banner", "-nostdin", "-v", "error",
        "-i", str(tmp_dry), "-i", str(ir_wav),
        "-filter_complex", f"[0:a]apad=pad_dur=2.95,highpass=f=180[d];[d][1:a]afir=dry=1:wet=1:gtype=rms,{wet_af}[w]",
        "-map", "[w]", "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-",
    ])
    wet_sig = list(array.array("f", wet_raw))
    dry_r = rms(dry_norm)
    wet_r = rms(wet_sig[:len(dry_norm) + RATE])
    wet_scale = (dry_r / max(wet_r, 1e-8)) * 0.50

    sub_sig = read_f32(
        tmp_dry,
        af="asetrate=24000*0.84,aresample=24000,atempo=1.190476,highpass=f=70,lowpass=f=340,equalizer=f=140:width_type=o:width=1.4:g=3.0",
    )
    sub_scale = (dry_r / max(rms(sub_sig), 1e-8)) * 0.22
    sub_sig = [x * sub_scale for x in sub_sig]
    tmp_dry.unlink(missing_ok=True)

    n_s01 = max(len(dry_norm), len(wet_sig), len(sub_sig))
    s01_mix = [0.0] * n_s01
    for i, x in enumerate(dry_norm):
        s01_mix[i] += x * 0.94
    for i, x in enumerate(wet_sig):
        s01_mix[i] += x * wet_scale
    for i, x in enumerate(sub_sig):
        if i < n_s01:
            s01_mix[i] += x
    s01 = soft_limit(fade(trim_silence_tail(s01_mix, thresh_db=-56.0, keep_tail=0.28), 0.012, 0.24), target_db=-15.2, peak_lim=0.86, thresh_db=-35.0)
    s01_path = ROOT / "S01_storm_oracle.wav"
    write_wav(s01_path, s01)

    # ------------------------------------------------------------------
    # S02: Strong Wind (Selected Version A: street-level approach -> sweep -> east recede)
    # ------------------------------------------------------------------
    w1 = norm(read_f32(RAW_SONNISS / "wind_sr_blustery_08.wav", start=9.2, duration=5.5, af="highpass=f=65,lowpass=f=5800,equalizer=f=320:width_type=o:width=1.4:g=2.5"), -18.0)
    w2 = norm(read_f32(RAW_SONNISS / "wind_sr_harsh_mtn_02.wav", start=6.0, duration=5.5, af="highpass=f=120,lowpass=f=4800,equalizer=f=950:width_type=o:width=1.5:g=2.0"), -20.0)
    w_pass = norm(read_f32(RAW_SONNISS / "wind_whoosh_slide_15.wav", start=0.2, duration=3.5, af="highpass=f=140,lowpass=f=3200"), -22.0)
    w_base = mix_layers(5.5, [(0.0, w1, 0.80), (0.0, w2, 0.58)])
    w_swept = swept_passby_wind(w_base, peak_t=2.35, rise_w=1.15, fall_w=1.55, min_fc=240.0, max_fc=4600.0)
    w_full = mix_layers(5.5, [(0.0, w_swept, 1.0), (1.05, fade(w_pass, 0.55, 0.95), 0.24)])
    s02 = soft_limit(fade(w_full, 0.08, 0.55), target_db=-16.0, peak_lim=0.86)
    s02_path = ROOT / "S02_storm_wind.wav"
    write_wav(s02_path, s02)

    # ------------------------------------------------------------------
    # S03: In-Cloud Thunder + Rolling Tail (Selected Version A)
    # ------------------------------------------------------------------
    t1 = norm(read_f32(RAW_SONNISS / "thunder_sp_boom_005.wav", start=6.15, duration=7.0, af="highpass=f=42,lowpass=f=3600,equalizer=f=150:width_type=o:width=1.4:g=3.0,equalizer=f=420:width_type=o:width=1.5:g=1.8"), -16.0)
    t2 = norm(read_f32(RAW_SONNISS / "thunder_insj_distant_01.wav", start=0.85, duration=6.8, af="highpass=f=48,lowpass=f=2400,equalizer=f=200:width_type=o:width=1.5:g=2.5"), -19.5)
    t_mix = mix_layers(7.0, [(0.0, fade(t1, 0.03, 0.90), 0.92), (0.18, fade(t2, 0.12, 1.15), 0.42)])
    s03 = soft_limit(fade(t_mix, 0.025, 0.95), target_db=-15.0, peak_lim=0.88)
    s03_path = ROOT / "S03_storm_thunder.wav"
    write_wav(s03_path, s03)

    # ------------------------------------------------------------------
    # Encode Runtime MP3s & stage to tmp/cos-upload/audio/
    # ------------------------------------------------------------------
    s01_master_meta = probe_and_verify(s01_path)
    s02_master_meta = probe_and_verify(s02_path)
    s03_master_meta = probe_and_verify(s03_path)

    s01_rt = encode_mp3(s01_path, "S01.mp3")
    s02_rt = encode_mp3(s02_path, "S02.mp3")
    s03_rt = encode_mp3(s03_path, "S03.mp3")

    # ------------------------------------------------------------------
    # Combined Confirmation Preview (Storyboard Timeline)
    #   0.00s: S01 Oracle B ("奇克" 0.08-1.02s -> cut in pause 1.02-1.60s -> "你越界了。" 1.60-2.98s + sky echo)
    #   3.10s: S02 Wind A enters right as "了" lands, sweeps main street & clears fog eastward
    #   7.60s: In-cloud lightning flash onset (+0.60s -> thunder at 8.20s)
    #   8.20s: S03 Thunder A booms and rolls off into the distance
    #   9.50s: Existing verified street rain loop fades in (0.55 runtime gain)
    #  12.60s: Cut back to Audrey -> existing verified umbrella rain loop fades in (0.23 runtime gain)
    #  16.40s: Smooth preview fade out
    # ------------------------------------------------------------------
    total_prev = 16.4
    rain_s_unit = read_f32(RAIN_STREET)
    rain_u_unit = read_f32(RAIN_UMBRELLA)
    rain_s_len = round((total_prev - 9.50) * RATE)
    rain_u_len = round((total_prev - 12.60) * RATE)
    rain_s = fade((rain_s_unit * (math.ceil(rain_s_len / len(rain_s_unit)) + 1))[:rain_s_len], fi=1.30, fo=0.80)
    rain_u = fade((rain_u_unit * (math.ceil(rain_u_len / len(rain_u_unit)) + 1))[:rain_u_len], fi=0.75, fo=0.80)

    # Use the actual encoded runtime MP3s to verify real runtime playback balance!
    s01_play = read_f32(COS_STAGE / "S01.mp3")
    s02_play = read_f32(COS_STAGE / "S02.mp3")
    s03_play = read_f32(COS_STAGE / "S03.mp3")

    combo = mix_layers(total_prev, [
        (0.00, s01_play, 1.00),
        (3.10, s02_play, 0.92),
        (8.20, s03_play, 0.96),
        (9.50, rain_s, 0.55),
        (12.60, rain_u, 0.23),
    ])
    # Gentle safety soft-clip only above 0.90
    combo_safe = []
    for x in combo:
        if abs(x) > 0.90:
            combo_safe.append(math.copysign(0.90 + 0.06 * math.tanh((abs(x) - 0.90) / 0.15), x))
        else:
            combo_safe.append(x)
    combo_safe = fade(combo_safe, fi=0.015, fo=0.70)

    prev_repo_path = PREVIEWS / "S01_S02_S03_storm_sequence_confirm.wav"
    prev_dl_path = DOWNLOADS / "00_风暴过场最终组合试听_神谕B_强风A_雷声A.wav"
    write_wav(prev_repo_path, combo_safe)
    shutil.copy2(prev_repo_path, prev_dl_path)
    prev_meta = probe_and_verify(prev_dl_path)

    summary = {
        "selection": {
            "S01": "Oracle B (Algenib + overcast sky IR + subtle divine low harmonic)",
            "S02": "Wind A (Street-level blustery gale, west->street->east lowpass sweep)",
            "S03": "Thunder A (In-cloud overhead boom + rolling urban tail)",
        },
        "storyboard_timing_sec": {
            "oracle_start": 0.00,
            "oracle_cheek_end": 1.02,
            "camera_cut_mid": 1.31,
            "oracle_yuejie_start": 1.60,
            "oracle_speech_end": 2.98,
            "wind_start": 3.10,
            "wind_peak": 5.90,
            "lightning_flash_onset": 7.60,
            "thunder_start": 8.20,
            "street_rain_fade_in": 9.50,
            "cut_back_umbrella_rain_in": 12.60,
        },
        "masters": {
            "S01": {"file": s01_path.name, **s01_master_meta},
            "S02": {"file": s02_path.name, **s02_master_meta},
            "S03": {"file": s03_path.name, **s03_master_meta},
        },
        "runtime": {
            "S01": s01_rt,
            "S02": s02_rt,
            "S03": s03_rt,
        },
        "confirmation_preview": {
            "repo_path": str(prev_repo_path.relative_to(REPO)),
            "downloads_path": str(prev_dl_path),
            **prev_meta,
        },
    }
    (ROOT / "storm-audio-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
