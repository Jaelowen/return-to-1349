#!/usr/bin/env python3
"""Generate dry Mandarin dialogue WAVs via Google Gemini TTS interactions API.

Reads GEMINI_API_KEY exclusively from /Users/jaelowen/Downloads/API_key/gemini_key.env.
Never logs, prints, or persists the API key or auth headers.
Reuses already-verified local WAVs unless --force <id> is specified.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]  # art-source/audio
TTS_DIR = ROOT / "tts"
TTS_DIR.mkdir(parents=True, exist_ok=True)
KEY_PATH = Path("/Users/jaelowen/Downloads/API_key/gemini_key.env")
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions"
MODEL = "gemini-3.8-flash-tts"

LINES = [
    {
        "id": "C01_daisy",
        "asset": "C01 黛西寻亲（占位改写）",
        "character": "黛西",
        "voice": "Leda",
        "text": "妈妈！……弗莱娅！",
        "style": (
            "用自然的普通话。你是大约十岁的小女孩黛西，在漆黑呛人的浓雾里和家人走散，已经彻底慌了、急得哭出来。"
            "第一声“妈妈！”要急促、惊慌、带着明显的哭腔、鼻音和害怕的颤音向雾里喊出；"
            "紧接着自然真实地抽泣吸一口气（能听出明显的哭声和慌张换气）；"
            "随后立刻喊出“弗莱娅！”（必须清晰读作 fú-lái-yà，三个字吐字分明），"
            "注意节奏一定要收紧、短促急切、三个字干净利落一口气喊完，尾字“娅”短促收住，绝不拉长尾音、绝不拖腔拖沓。"
            "只念台词，保留自然哭声与抽泣换气，纯干声、无音乐、无环境音。"
        ),
    },
    {
        "id": "C02_kohler",
        "asset": "C02 老科勒盼新年（占位改写）",
        "character": "老科勒",
        "voice": "Charon",
        "text": "好不容易买到火腿，切一块和土豆煮一锅。新年够吃了。",
        "style": (
            "用清晰标准的普通话。你是贝克兰德东区上了年纪的穷苦老人老科勒，攒钱买到火腿走在街上，带着一点珍视与踏实的盼头盘算新年饭。"
            "保持低沉敦厚的老年男声质感，实声发声、吐字清晰利落、语速舒缓稳重，不呢喃不含糊、不吞音。"
            "先自然温和地念出“好不容易买到火腿，”，略顿再清楚说出“切一块和土豆煮一锅。”，"
            "停顿半拍后带着欣慰清晰念出“新年够吃了。”。"
            "只念台词，纯干声，无音乐、无环境音。"
        ),
    },
    {
        "id": "C03_kohler",
        "asset": "C03 老科勒察觉雾异常（占位改写）",
        "character": "老科勒",
        "voice": "Charon",
        "text": "这雾……怎么这么呛？",
        "style": (
            "用自然的普通话，延续老科勒低沉略哑的老年男声。你走在街上突然闻到浓雾刺鼻发呛，"
            "先疑惑地低声说“这雾……”，短促吸气、喉咙发紧，随后像是抬起衣袖捂住口鼻问“怎么这么呛？”，"
            "吐字清楚但略带憋闷感。只念台词，保留干声，无音乐、无环境音。"
        ),
    },
    {
        "id": "C05_liv",
        "asset": "C05 丽芙盘算生计（占位改写）",
        "character": "丽芙",
        "voice": "Kore",
        "text": "今天的衣服就这些。得去问问，哪家厨房还缺人。",
        "style": (
            "用自然的普通话，你是洗衣妇丽芙（与平时一致的成年女声）。此时雾霾还没袭来，"
            "你刚洗完今天的衣服，活结束得太早，担心收入。语气平常、克制、略带劳碌后的轻叹与忧虑，"
            "不要惊慌或喘息。“今天的衣服就这些。”自然停顿半拍，再平稳地说“得去问问，哪家厨房还缺人。”。"
            "只念台词，保留干声，无音乐、无环境音。"
        ),
    },
    {
        "id": "C06a_liv",
        "asset": "C06 丽芙嘱咐大女儿-丽芙（占位改写）",
        "character": "丽芙",
        "voice": "Kore",
        "text": "弗莱娅，晚些去接黛西。",
        "style": (
            "用自然的普通话，你是洗衣妇丽芙，出门找零工前在门口向屋里的大女儿平常地嘱咐。"
            "“弗莱娅”（读作 fú-lái-yà）叫得自然亲切，语气平和家常、吐字清楚。"
            "只念台词，保留干声，无音乐、无环境音。"
        ),
    },
    {
        "id": "C06b_freja",
        "asset": "C06 丽芙嘱咐大女儿-弗莱娅（占位改写）",
        "character": "弗莱娅",
        "voice": "Aoede",
        "text": "好。",
        "style": (
            "用自然的普通话，你是十来岁的少女弗莱娅，在屋里听见妈妈出门前的嘱咐，"
            "轻快、清脆、懂事地应一声“好。”。只念台词，保留干声，无音乐、无环境音。"
        ),
    },
    {
        "id": "C07a_freja",
        "asset": "C07 丽芙倒下-弗莱娅（占位改写）",
        "character": "弗莱娅",
        "voice": "Aoede",
        "text": "妈，我扶你去医院。",
        "style": (
            "用自然的普通话，你是十来岁的少女弗莱娅，看见妈妈刚扶住门就咳嗽倒下，"
            "又急又慌但努力稳住自己，急切扶住妈妈说：“妈，我扶你去医院。”语速略快、关切清楚。"
            "只念台词，保留干声，无音乐、无环境音。"
        ),
    },
    {
        "id": "C07b_liv",
        "asset": "C07 丽芙倒下-丽芙（占位改写）",
        "character": "丽芙",
        "voice": "Kore",
        "text": "慈善医院就行。",
        "style": (
            "用自然的普通话，你是洗衣妇丽芙，刚剧烈咳嗽完、胸口发紧气息很短，"
            "身体发软却仍惦记省钱，气短、虚弱但吐字清楚地说：“慈善医院就行。”"
            "与平时平稳语气明显不同，保留自然浅呼吸，无音乐、无环境音。"
        ),
    },
    {
        "id": "C09_teacher",
        "asset": "C09 学校疏散-老师（占位改写）",
        "character": "小学老师",
        "voice": "Orus",
        "text": "都跟上，去旁边的教堂！",
        "style": (
            "用自然的普通话。你是东区公立初等学校的男老师，浓雾涌来时沉着果断地组织学生撤离。"
            "声音洪亮清晰、有力镇定，略带紧迫感但不慌乱，喊出：“都跟上，去旁边的教堂！”"
            "只念台词，保留干声，无音乐、无环境音。"
        ),
    },
    {
        "id": "D02_cathedral_guide",
        "asset": "D02 圣赛缪尔锁门撞击与神殿引导语音",
        "character": "黑夜圣殿低语",
        "voice": "Sulafat",
        "text": "谛听七次呓语，神会指引迷途的羔羊",
        "style": (
            "标准清晰普通话；黑夜女神圣赛缪尔教堂深处传出的沉静、安宁、庄严而克制的神圣女声低语，"
            "语速从容舒缓、吐字分明——确保“谛听（dì-tīng）”“七次呓语（qī cì yì-yǔ）”清晰自然，"
            "逗号处略微停顿，随后以温和笃定的落调念出“神会指引迷途的羔羊（shén huì zhǐ-yǐn mí-tú de gāo-yáng）”；"
            "纯干声、无音乐、无环境音。"
        ),
    },
]


def load_api_key() -> str:
    if not KEY_PATH.is_file():
        raise RuntimeError("Missing Gemini key file")
    for raw in KEY_PATH.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if "=" in line:
            k, v = line.split("=", 1)
            if k.strip() in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "API_KEY"):
                val = v.strip().strip('"').strip("'")
                if val:
                    return val
        else:
            return line
    raise RuntimeError("No API key found in env file")


def probe_wav(wav_path: Path) -> dict:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_name,sample_rate,channels,bits_per_sample:format=duration,size",
            "-of",
            "json",
            str(wav_path),
        ]
    )
    info = json.loads(out.decode("utf-8"))
    subprocess.check_call(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-i",
            str(wav_path),
            "-map",
            "0:a:0",
            "-f",
            "null",
            "-",
        ]
    )
    return info


def extract_audio_payload(resp_obj: dict) -> tuple[bytes, str]:
    """Recursively search Gemini interactions response for base64 audio data."""
    def walk(node):
        if isinstance(node, dict):
            # Case 1: { "type": "audio", "data": "...", "mime_type": "..." }
            if node.get("type") == "audio" and isinstance(node.get("data"), str):
                return base64.b64decode(node["data"]), node.get("mime_type") or node.get("mimeType") or "audio/wav"
            # Case 2: inline_data / inlineData
            for k in ("inline_data", "inlineData"):
                if k in node and isinstance(node[k], dict) and isinstance(node[k].get("data"), str):
                    return base64.b64decode(node[k]["data"]), node[k].get("mime_type") or node[k].get("mimeType") or "audio/wav"
            # Case 3: direct data + audio mime
            mime = node.get("mime_type") or node.get("mimeType") or ""
            if isinstance(mime, str) and mime.startswith("audio/") and isinstance(node.get("data"), str):
                return base64.b64decode(node["data"]), mime
            for v in node.values():
                found = walk(v)
                if found:
                    return found
        elif isinstance(node, list):
            for item in node:
                found = walk(item)
                if found:
                    return found
        return None

    found = walk(resp_obj)
    if not found:
        raise RuntimeError(f"No audio payload found in response keys={list(resp_obj.keys())}")
    return found


def save_as_wav(raw_bytes: bytes, mime: str, out_wav: Path) -> None:
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WAVE":
        out_wav.write_bytes(raw_bytes)
        return
    # Handle raw L16 / PCM or encoded audio
    if "pcm" in mime.lower() or "l16" in mime.lower():
        rate = "24000"
        if "rate=" in mime:
            rate = mime.split("rate=", 1)[1].split(";", 1)[0].strip()
        proc = subprocess.run(
            [
                "ffmpeg",
                "-hide_banner",
                "-nostdin",
                "-v",
                "error",
                "-f",
                "s16le",
                "-ar",
                rate,
                "-ac",
                "1",
                "-i",
                "pipe:0",
                "-y",
                str(out_wav),
            ],
            input=raw_bytes,
            check=True,
        )
        return
    tmp = out_wav.with_suffix(".raw_in")
    tmp.write_bytes(raw_bytes)
    try:
        subprocess.check_call(
            [
                "ffmpeg",
                "-hide_banner",
                "-nostdin",
                "-v",
                "error",
                "-i",
                str(tmp),
                "-ac",
                "1",
                "-ar",
                "24000",
                "-c:a",
                "pcm_s16le",
                "-y",
                str(out_wav),
            ]
        )
    finally:
        tmp.unlink(missing_ok=True)


def generate_one(spec: dict, api_key: str, force: bool = False) -> dict:
    wav_path = TTS_DIR / f"{spec['id']}.wav"
    meta_path = TTS_DIR / f"{spec['id']}.json"

    if not force and wav_path.is_file() and wav_path.stat().st_size > 1000 and meta_path.is_file():
        print(f"[REUSE] {spec['id']} -> {wav_path.name}")
        return json.loads(meta_path.read_text(encoding="utf-8"))

    payload = {
        "model": MODEL,
        "input": [
            {
                "type": "user_input",
                "content": [
                    {
                        "type": "text",
                        "text": spec["text"],
                        "annotations": [
                            {
                                "type": "speech_metadata",
                                "style": spec["style"],
                            }
                        ],
                    }
                ],
            }
        ],
        "response_format": {"type": "audio"},
        "generation_config": {
            "speech_config": [
                {
                    "voice": spec["voice"],
                }
            ]
        },
    }

    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        ENDPOINT,
        data=body,
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            resp_data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_text = exc.read().decode("utf-8", "ignore")[:500]
        # Never leak keys
        err_text = err_text.replace(api_key, "[REDACTED]")
        summary = {"id": spec["id"], "status": exc.code, "error": err_text}
        (TTS_DIR / f"{spec['id']}.error.json").write_text(
            json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        raise RuntimeError(f"HTTP {exc.code} for {spec['id']}: {err_text}") from None

    audio_bytes, mime = extract_audio_payload(resp_data)
    save_as_wav(audio_bytes, mime, wav_path)
    verification = probe_wav(wav_path)
    sha256 = hashlib.sha256(wav_path.read_bytes()).hexdigest()

    meta = {
        "asset": spec["asset"],
        "character": spec["character"],
        "endpoint": ENDPOINT,
        "request": payload,
        "model_reported": resp_data.get("model") or MODEL,
        "mime_returned": mime,
        "verification": verification,
        "full_decode": "passed",
        "sha256": sha256,
    }
    meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    dur = verification.get("format", {}).get("duration", "?")
    print(f"[OK] {spec['id']} ({spec['voice']}) -> {wav_path.name} ({dur}s, {wav_path.stat().st_size} B)")
    return meta


def main() -> int:
    args = sys.argv[1:]
    force_ids: set[str] = set()
    only_ids: set[str] = set()
    i = 0
    while i < len(args):
        if args[i] == "--force" and i + 1 < len(args):
            force_ids.add(args[i + 1])
            i += 2
        elif args[i] == "--only" and i + 1 < len(args):
            only_ids.add(args[i + 1])
            i += 2
        else:
            i += 1

    api_key = load_api_key()
    failed = []
    for spec in LINES:
        if only_ids and spec["id"] not in only_ids:
            continue
        try:
            generate_one(spec, api_key, force=(spec["id"] in force_ids))
        except Exception as exc:
            print(f"[FAIL] {spec['id']}: {exc}", file=sys.stderr)
            failed.append(spec["id"])
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
