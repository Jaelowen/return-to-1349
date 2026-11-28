#!/usr/bin/env python3
"""Generate comprehensive art-source/audio/manifest.json and runtime catalog TS module."""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]  # art-source/audio
REPO = ROOT.parents[1]
SUMMARY = json.loads((ROOT / "build-summary.json").read_text(encoding="utf-8"))
TTS_DIR = ROOT / "tts"

# Remove unused raw downloads that were probed during discovery but not referenced by any deliverable
UNUSED_RAW = [
    "raw/sonniss/birds1_1.wav",
    "raw/sonniss/birds1_2.wav",
    "raw/sonniss/birds2_1.wav",
    "raw/sonniss/birds2_2.wav",
    "raw/sonniss/room2_1.wav",
    "raw/sonniss/room2_2.wav",
    "raw/sonniss/locks_1.wav",
    "raw/sonniss/locks_2.wav",
    "raw/sonniss/paper2_1.wav",
    "raw/sonniss/paper2_2.wav",
    "raw/sonniss/breath_1.wav",
    "raw/sonniss/breath_2.wav",
    "raw/sonniss/sponge_05.wav",
    "raw/sonniss/crystal_glass_01.wav",
    "raw/sonniss/creepy_door_impact_01.wav",
]
for rel in UNUSED_RAW:
    p = ROOT / rel
    if p.exists():
        p.unlink()


def load_tts_meta(name: str) -> dict:
    d = json.loads((TTS_DIR / name).read_text(encoding="utf-8"))
    req = d["request"]
    content = req["input"][0]["content"][0]
    style = content["annotations"][0]["style"]
    voice = req["generation_config"]["speech_config"][0]["voice"]
    return {
        "tts_meta_file": f"tts/{name}",
        "endpoint": d.get("endpoint"),
        "model": d.get("model_reported") or req.get("model"),
        "voice": voice,
        "text": content["text"],
        "style_prompt": style,
        "dry_sha256": d.get("sha256"),
    }


SONNISS_LIC = "Sonniss GDC Game Audio Bundle License (Royalty-Free, Commercial & Non-Commercial Game Use, No Attribution Required)"
KENNEY_LIC = "CC0 1.0 Universal (Public Domain)"
PD_LIC = "Public Domain (Wikimedia Commons)"
CC0_LIC = "CC0 1.0 Universal (https://creativecommons.org/publicdomain/zero/1.0/)"
CCBY2_LIC = "CC BY 2.0 (https://creativecommons.org/licenses/by/2.0/)"

ITEMS = [
    # --- A01 - A10 ---
    {
        "id": "A01",
        "category": "ambient",
        "title": "南巷窗内拧湿衣",
        "purpose": "南巷西侧底层亮窗内传出的拧湿衣与落水入盆声，表现东区洗衣妇生活记忆的日常底色（间歇播放）。",
        "playback": {"mode": "intermittent", "minIntervalSec": 9, "maxIntervalSec": 16, "refDistance": 2.2, "maxDistance": 11.0, "volume": 0.42},
        "position": [-3.3, 1.8, 22.1],
        "nearest_walkable": [-2.9, 0.16, 22.1],
        "landmark": "South Alley west lit window (resident-south-1)",
        "lore_basis": "《诡秘之主》第二卷《无面人》第263章《秸秆们》：洗衣妇丽芙的日常劳作意象；南巷窗内空间为本项目街区梦境改编。",
        "freesound_reference": "https://freesound.org/people/marlonnnnnn/sounds/833473/ (HTTP 302 login required; replaced with direct-download originals, no web preview used)",
        "sources": [
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202018%20-%20Game%20Audio%20Bundle/TheWorkRoom%20Audio%20Post%20-%20Cloths%20%26%20Sponges%20Foley/Sponge%2026.wav", "author": "TheWorkRoom Audio Post (Sonniss GDC 2018)", "license": SONNISS_LIC},
            {"url": "https://commons.wikimedia.org/wiki/File:Bathtub_water_splashes.ogg", "author": "gradha", "license": PD_LIC},
        ],
    },
    {
        "id": "A02",
        "category": "ambient",
        "title": "相邻住宅抖开湿衣搭绳",
        "purpose": "南巷东侧住宅传出的轻抖湿衣与水滴声，与 A01 形成街巷洗衣生活呼应（间歇播放）。",
        "playback": {"mode": "intermittent", "minIntervalSec": 10, "maxIntervalSec": 18, "refDistance": 2.2, "maxDistance": 11.0, "volume": 0.40},
        "position": [3.2, 2.2, 26.5],
        "nearest_walkable": [3.05, 0.16, 26.87],
        "landmark": "South Alley east residential terrace",
        "lore_basis": "《诡秘之主》第263章《秸秆们》东区洗衣妇公寓生活意象（项目街区占位氛围改编）。",
        "freesound_reference": "https://freesound.org/people/JonnyRuss01/sounds/478192/ (HTTP 302 login required; replaced)",
        "sources": [
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202018%20-%20Game%20Audio%20Bundle/TheWorkRoom%20Audio%20Post%20-%20Cloths%20%26%20Sponges%20Foley/Cloth%2061.wav", "author": "TheWorkRoom Audio Post (Sonniss GDC 2018)", "license": SONNISS_LIC},
            {"url": "https://gamesounds.xyz/Kenney%27s%20Sound%20Pack/RPG%20Audio/cloth2.ogg", "author": "Kenney.nl", "license": KENNEY_LIC},
            {"url": "https://commons.wikimedia.org/wiki/File:Bathtub_water_splashes.ogg", "author": "gradha (A01 water drip stem)", "license": PD_LIC},
        ],
    },
    {
        "id": "A03",
        "category": "ambient",
        "title": "住宅窗后单词册翻页",
        "purpose": "南巷西侧住宅窗后弗莱娅翻动单词册的一声清脆翻页（间歇播放）。",
        "playback": {"mode": "intermittent", "minIntervalSec": 11, "maxIntervalSec": 20, "refDistance": 2.0, "maxDistance": 9.5, "volume": 0.38},
        "position": [-3.3, 1.8, 37.4],
        "nearest_walkable": [-2.9, 0.16, 37.4],
        "landmark": "South Alley west lit window (resident-south-2)",
        "lore_basis": "《诡秘之主》第263章《秸秆们》：大女儿弗莱娅在家温习单词册的日常细节（项目氛围占位）。",
        "freesound_reference": "https://freesound.org/people/OwlStorm/sounds/151221/ (HTTP 302 login required; replaced)",
        "sources": [
            {"url": "https://commons.wikimedia.org/wiki/File:Turning_a_page.ogg", "author": "planish", "license": PD_LIC},
            {"url": "https://opengameart.org/content/10-book-page-flips", "author": "StarNinjas", "license": CC0_LIC},
        ],
    },
    {
        "id": "A04",
        "category": "ambient",
        "title": "拐角茶店窗边瓷杯落碟",
        "purpose": "佩斯菲尔街拐角茶店南巷橱窗旁的瓷杯轻落杯碟声（间歇播放）。",
        "playback": {"mode": "intermittent", "minIntervalSec": 9, "maxIntervalSec": 17, "refDistance": 2.2, "maxDistance": 10.0, "volume": 0.38},
        "position": [-3.3, 1.9, 10.1],
        "nearest_walkable": [-2.9, 0.16, 10.1],
        "landmark": "Corner Tea Shop south alley display window",
        "lore_basis": "贝克兰德街区下午茶生活氛围；对应本项目 03_Corner_Shop 拐角茶店建筑。",
        "freesound_reference": "https://freesound.org/people/TheHiraHira/sounds/460241/ (HTTP 302 login required; replaced)",
        "sources": [
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202016%20-%20Game%20Audio%20Bundle/3maze%20-%20%20The%20Kitchen/moving_china_plates_002.wav", "author": "3maze (Sonniss GDC 2016)", "license": SONNISS_LIC},
        ],
    },
    {
        "id": "A05",
        "category": "ambient",
        "title": "茶店里侧茶壶倒茶",
        "purpose": "拐角茶店主街一侧传出的茶壶倒水并收住水流声，与 A04 错开 7.64 m（间歇播放）。",
        "playback": {"mode": "intermittent", "minIntervalSec": 10, "maxIntervalSec": 18, "refDistance": 2.2, "maxDistance": 10.5, "volume": 0.40},
        "position": [-8.7, 1.9, 4.7],
        "nearest_walkable": [-8.85, 0.16, 4.33],
        "landmark": "Corner Tea Shop main street display window",
        "lore_basis": "贝克兰德街区茶店生活氛围；对应本项目 03_Corner_Shop 主街橱窗，与 A04 错位。",
        "freesound_reference": "https://freesound.org/people/BeeProductive/sounds/395615/ (HTTP 302 login required; replaced)",
        "sources": [
            {"url": "https://commons.wikimedia.org/wiki/File:Pouring_water_in_mug_in_sink.ogg", "author": "earthcalling", "license": PD_LIC},
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202016%20-%20Game%20Audio%20Bundle/3maze%20-%20%20The%20Kitchen/pouring_wine_002.wav", "author": "3maze (Sonniss GDC 2016)", "license": SONNISS_LIC},
        ],
    },
    {
        "id": "A06",
        "category": "ambient",
        "title": "主街车道马匹踏石远去",
        "purpose": "十字路口东侧主街石板车道上单匹马走过并渐行渐远（间歇播放）。",
        "playback": {"mode": "intermittent", "minIntervalSec": 14, "maxIntervalSec": 24, "refDistance": 3.5, "maxDistance": 18.0, "volume": 0.48},
        "position": [5.5, 0.4, 0.0],
        "nearest_walkable": [5.5, 0.0, 0.0],
        "landmark": "Main Street cobblestone carriageway east of crossroads",
        "lore_basis": "贝克兰德石板主街马车/骑马交通氛围（参考《吸引？》马车驶过佩斯菲尔街意象）。",
        "freesound_reference": "https://freesound.org/people/craigsmith/sounds/438190/ (HTTP 302 login required; replaced)",
        "sources": [
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202017%20-%20Game%20Audio%20Bundle/G4F%20SFX%20-%20Horses/G4F%20SFX06%20-%20HORSES%20-%20Walking%20on%20stone%2003.wav", "author": "G4F SFX (Sonniss GDC 2017)", "license": SONNISS_LIC},
        ],
    },
    {
        "id": "A07",
        "category": "ambient",
        "title": "排屋窗边木窗闩轻响",
        "purpose": "主街北侧排屋窗边短促的木/铁窗闩扣合声（间歇播放）。",
        "playback": {"mode": "intermittent", "minIntervalSec": 12, "maxIntervalSec": 22, "refDistance": 2.2, "maxDistance": 10.5, "volume": 0.40},
        "position": [11.2, 2.2, -4.8],
        "nearest_walkable": [11.48, 0.16, -4.52],
        "landmark": "East Main Street north terrace window (resident-east-13)",
        "lore_basis": "大雾霾渐起时居民紧闭门窗的街景细节（项目氛围改编）。",
        "freesound_reference": "https://freesound.org/people/xkeril/sounds/815492/ (HTTP 302 login required; replaced)",
        "sources": [
            {"url": "https://commons.wikimedia.org/wiki/File:Springlocked_cellar_door.ogg", "author": "stephan", "license": PD_LIC},
            {"url": "https://lpc.opengameart.org/content/door-open-door-close-set", "author": "qubodup", "license": CC0_LIC},
        ],
    },
    {
        "id": "A08",
        "category": "ambient",
        "title": "临街屋内木椅轻挪",
        "purpose": "西主街临街屋内木椅在木地板上轻挪一次的声响（间歇播放）。",
        "playback": {"mode": "intermittent", "minIntervalSec": 12, "maxIntervalSec": 22, "refDistance": 2.2, "maxDistance": 10.5, "volume": 0.40},
        "position": [-21.2, 2.2, -4.8],
        "nearest_walkable": [-20.92, 0.16, -4.52],
        "landmark": "West Main Street north terrace window (resident-west-21)",
        "lore_basis": "贝克兰德临街民宅室内起居动静（项目氛围占位）。",
        "freesound_reference": "https://freesound.org/people/Joao_Janz/sounds/485143/ (HTTP 302 login required; replaced)",
        "sources": [
            {"url": "https://commons.wikimedia.org/wiki/File:Creaky_wooden_swivel_chair.ogg", "author": "chocoholic", "license": PD_LIC},
        ],
    },
    {
        "id": "A09",
        "category": "ambient",
        "title": "通往广场侧巷断续风声（局部循环）",
        "purpose": "北巷两侧排屋遮挡形成的低沉断续穿巷风，仅在北巷局部无缝循环。",
        "playback": {"mode": "loop", "refDistance": 3.5, "maxDistance": 16.0, "volume": 0.34},
        "position": [0.0, 2.5, -28.0],
        "nearest_walkable": [0.0, 0.0, -28.0],
        "landmark": "North Lane corridor leading to Saint Samuel Plaza",
        "lore_basis": "大雾霾傍晚狭窄街巷风声过渡，引向圣赛缪尔教堂前广场。",
        "freesound_reference": "https://freesound.org/people/newlocknew/sounds/881374/ (HTTP 302 login required; replaced)",
        "sources": [
            {"url": "https://commons.wikimedia.org/wiki/File:Howling_wind.ogg", "author": "Tvabutzku1234", "license": CC0_LIC},
            {"url": "https://opengameart.org/content/wind-whoosh-loop", "author": "OpenGameArt CC0 contributor", "license": CC0_LIC},
        ],
    },
    {
        "id": "A10",
        "category": "ambient",
        "title": "教堂前广场边缘鸽群振翅飞离",
        "purpose": "圣赛缪尔教堂前广场东侧边缘数只白鸽扑翼飞离的干净振翅声（间歇播放）。",
        "playback": {"mode": "intermittent", "minIntervalSec": 13, "maxIntervalSec": 23, "refDistance": 3.0, "maxDistance": 15.0, "volume": 0.44},
        "position": [6.5, 0.5, -39.5],
        "nearest_walkable": [6.5, 0.17, -39.5],
        "landmark": "Saint Samuel Cathedral plaza east edge",
        "lore_basis": "《诡秘之主》《吸引？》原文：“大门敞开着……白鸽飞舞 / 驻足观赏了一阵白鸽们的舞蹈”（见 LORE_REQUIREMENTS.md）。",
        "freesound_reference": "https://freesound.org/people/TRP/sounds/616623/ (HTTP 302 login required; replaced with clean cloth-flutter wing foley, zero urban noise)",
        "sources": [
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202018%20-%20Game%20Audio%20Bundle/TheWorkRoom%20Audio%20Post%20-%20Cloths%20%26%20Sponges%20Foley/Cloth%2029.wav", "author": "TheWorkRoom Audio Post (Sonniss GDC 2018)", "license": SONNISS_LIC},
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202018%20-%20Game%20Audio%20Bundle/TheWorkRoom%20Audio%20Post%20-%20Cloths%20%26%20Sponges%20Foley/Cloth%2061.wav", "author": "TheWorkRoom Audio Post (Sonniss GDC 2018)", "license": SONNISS_LIC},
            {"url": "https://gamesounds.xyz/Kenney%27s%20Sound%20Pack/RPG%20Audio/cloth1.ogg", "author": "Kenney.nl", "license": KENNEY_LIC},
        ],
    },
    # --- C01 - C10 ---
    {
        "id": "C01",
        "category": "clue",
        "title": "黛西寻亲",
        "purpose": "与其他 C 系列线索一致按普通线索触发：走近北巷时清晰听到小女孩哭喊“妈妈！……弗莱娅！”，播完需离开再返回才重播，无全局循声重复播报。",
        "playback": {"mode": "clue", "triggerDistance": 6.5, "refDistance": 6.0, "maxDistance": 12.5, "quietNorthOfZ": -34.0, "cooldownSec": 4.0, "volume": 0.96},
        "position": [-1.8, 1.3, -22.5],
        "nearest_walkable": [-1.8, 0.0, -22.5],
        "landmark": "North Lane mid-corridor",
        "lore_basis": "《诡秘之主》第二卷《无面人》第263章《秸秆们》：黛西在雾霾失散后寻找母亲丽芙与姐姐弗莱娅（项目占位台词改写）。",
        "sources": [{"url": "https://generativelanguage.googleapis.com/v1beta/interactions", "author": "Google Gemini TTS (gemini-3.8-flash-tts)", "license": "Generated project dialogue asset"}],
        "tts": [load_tts_meta("C01_daisy.json")],
    },
    {
        "id": "C02",
        "category": "clue",
        "title": "老科勒盼新年",
        "purpose": "老科勒提着火腿纸袋走过主街，贴近的内心盘算声。",
        "playback": {"mode": "clue", "triggerDistance": 6.5, "refDistance": 6.0, "maxDistance": 12.5, "cooldownSec": 4.0, "volume": 0.96},
        "position": [12.5, 1.4, 2.8],
        "nearest_walkable": [12.5, 0.0, 2.8],
        "landmark": "East Main Street south pavement",
        "lore_basis": "《诡秘之主》第263章《秸秆们》：老科勒买了火腿，盘算留一块和土豆煮一锅过新年（项目占位台词改写）。",
        "sources": [
            {"url": "https://generativelanguage.googleapis.com/v1beta/interactions", "author": "Google Gemini TTS (gemini-3.8-flash-tts)", "license": "Generated project dialogue asset"},
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202018%20-%20Game%20Audio%20Bundle/Sound%20Ex%20Machina%20-%20PAPER%20%26%20CARDBOARD/Crumpling%20an%20A4%20sheet.wav", "author": "Sound Ex Machina (Sonniss GDC 2018)", "license": SONNISS_LIC},
            {"url": "https://gamesounds.xyz/Kenney%27s%20Sound%20Pack/RPG%20Audio/cloth1.ogg", "author": "Kenney.nl", "license": KENNEY_LIC},
        ],
        "tts": [load_tts_meta("C02_kohler.json")],
    },
    {
        "id": "C03",
        "category": "clue",
        "title": "老科勒察觉雾异常",
        "purpose": "沿用 C02 老科勒男声，表现突然吸入刺鼻浓雾并用衣袖掩口鼻的质感。",
        "playback": {"mode": "clue", "triggerDistance": 6.5, "refDistance": 6.0, "maxDistance": 12.5, "cooldownSec": 4.0, "volume": 0.96},
        "position": [27.5, 1.4, -2.8],
        "nearest_walkable": [27.5, 0.0, -2.8],
        "landmark": "East Main Street north pavement (mid-east)",
        "lore_basis": "《诡秘之主》第263章《秸秆们》：老科勒在东区街头最先察觉黄黑色大雾刺鼻异常（项目占位台词改写）。",
        "sources": [
            {"url": "https://generativelanguage.googleapis.com/v1beta/interactions", "author": "Google Gemini TTS (gemini-3.8-flash-tts)", "license": "Generated project dialogue asset"},
            {"url": "https://gamesounds.xyz/Kenney%27s%20Sound%20Pack/RPG%20Audio/cloth3.ogg", "author": "Kenney.nl", "license": KENNEY_LIC},
        ],
        "tts": [load_tts_meta("C03_kohler.json")],
    },
    {
        "id": "C04",
        "category": "clue",
        "title": "老科勒的火腿纸袋落地（纯拟音）",
        "purpose": "两下艰难呼吸 → 重物纸包落地 → 手把纸袋往怀里拖，纯拟音无台词。",
        "playback": {"mode": "clue", "triggerDistance": 6.5, "refDistance": 6.0, "maxDistance": 12.5, "cooldownSec": 4.0, "volume": 0.96},
        "position": [42.0, 0.6, 2.8],
        "nearest_walkable": [42.0, 0.0, 2.8],
        "landmark": "East Main Street far east pavement",
        "lore_basis": "《诡秘之主》第263章《秸秆们》：老科勒倒下时火腿纸包滚落并被死死护向怀中的悲剧瞬间（项目纯拟音表现）。",
        "freesound_reference": "https://freesound.org/people/vhschool2019/sounds/716928/ (HTTP 302 login required; replaced)",
        "sources": [
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202020%20-%20Game%20Audio%20Bundle/Articulated%20Sounds%20-%20Human%20Male%20Breathe/HUMAN%20BREATH%20Male_Mouth%20Inhale%20and%20Exhale%20Like%20Got%20Frightened%20Intermittent%20_C.wav", "author": "Articulated Sounds (Sonniss GDC 2020)", "license": SONNISS_LIC},
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202018%20-%20Game%20Audio%20Bundle/Sound%20Ex%20Machina%20-%20PAPER%20%26%20CARDBOARD/Crumpling%20an%20A4%20sheet.wav", "author": "Sound Ex Machina (Sonniss GDC 2018)", "license": SONNISS_LIC},
            {"url": "https://commons.wikimedia.org/wiki/File:Book_paper_pages_assorted.ogg", "author": "stephan", "license": PD_LIC},
            {"url": "https://lpc.opengameart.org/content/door-open-door-close-set", "author": "qubodup (low-pass weight thud)", "license": CC0_LIC},
            {"url": "https://gamesounds.xyz/Kenney%27s%20Sound%20Pack/RPG%20Audio/dropLeather.ogg", "author": "Kenney.nl", "license": KENNEY_LIC},
        ],
    },
    {
        "id": "C05",
        "category": "clue",
        "title": "丽芙盘算生计",
        "purpose": "湿衣挂起后丽芙平常而忧虑地盘算去找厨房零工，与 C07/C08 病倒语气形成对照。",
        "playback": {"mode": "clue", "triggerDistance": 6.5, "refDistance": 6.0, "maxDistance": 12.5, "cooldownSec": 4.0, "volume": 0.96},
        "position": [3.2, 1.8, 20.5],
        "nearest_walkable": [2.9, 0.16, 20.5],
        "landmark": "South Alley east tenement south of spawn",
        "lore_basis": "《诡秘之主》第263章《秸秆们》：丽芙洗完当日零活后盘算去大户厨房找活补贴家用（项目占位台词改写）。",
        "sources": [
            {"url": "https://generativelanguage.googleapis.com/v1beta/interactions", "author": "Google Gemini TTS (gemini-3.8-flash-tts)", "license": "Generated project dialogue asset"},
            {"url": "art-source/audio/A02_wet_cloth_shake.wav", "author": "Project A02 wet cloth stem", "license": SONNISS_LIC},
        ],
        "tts": [load_tts_meta("C05_liv.json")],
    },
    {
        "id": "C06",
        "category": "clue",
        "title": "丽芙出门前嘱咐大女儿",
        "purpose": "丽芙与屋内弗莱娅的一问一答，固定母女两条声线。",
        "playback": {"mode": "clue", "triggerDistance": 6.5, "refDistance": 6.0, "maxDistance": 12.5, "cooldownSec": 4.0, "volume": 0.96},
        "position": [-3.2, 1.7, 36.0],
        "nearest_walkable": [-2.9, 0.16, 36.0],
        "landmark": "South Alley west residential doorway",
        "lore_basis": "《诡秘之主》第263章《秸秆们》：丽芙出门前嘱咐弗莱娅稍晚去学校接妹妹黛西（项目占位台词改写）。",
        "sources": [
            {"url": "https://generativelanguage.googleapis.com/v1beta/interactions", "author": "Google Gemini TTS (gemini-3.8-flash-tts)", "license": "Generated project dialogue asset"},
        ],
        "tts": [load_tts_meta("C06a_liv.json"), load_tts_meta("C06b_freja.json")],
    },
    {
        "id": "C07",
        "category": "clue",
        "title": "丽芙倒下",
        "purpose": "房门刚动、独立咳嗽层打断动作，弗莱娅急扶、丽芙气短回应，台词清晰。",
        "playback": {"mode": "clue", "triggerDistance": 6.5, "refDistance": 6.0, "maxDistance": 12.5, "cooldownSec": 4.0, "volume": 0.96},
        "position": [-28.5, 1.6, -4.4],
        "nearest_walkable": [-28.5, 0.16, -4.4],
        "landmark": "West Main Street north residential doorway",
        "lore_basis": "《诡秘之主》第263章《秸秆们》：雾霾袭来后丽芙在公寓内剧烈咳嗽倒下，仍惦记去便宜的慈善医院（项目占位台词改写）。",
        "freesound_reference": "https://freesound.org/people/OwlStorm/sounds/151213/ (HTTP 302 login required; replaced with Wikimedia CC BY 2.0 real cough recordings)",
        "sources": [
            {"url": "https://generativelanguage.googleapis.com/v1beta/interactions", "author": "Google Gemini TTS (gemini-3.8-flash-tts)", "license": "Generated project dialogue asset"},
            {"url": "https://commons.wikimedia.org/wiki/File:The-description-of-cough-sounds-by-healthcare-professionals-1745-9974-2-1-S3.ogg", "author": "Smith J, Ashurst H, Jack S, Woodcock A, Earis J", "license": CCBY2_LIC},
            {"url": "https://commons.wikimedia.org/wiki/File:The-description-of-cough-sounds-by-healthcare-professionals-1745-9974-2-1-S5.ogg", "author": "Smith J, Ashurst H, Jack S, Woodcock A, Earis J", "license": CCBY2_LIC},
            {"url": "https://lpc.opengameart.org/content/door-open-door-close-set", "author": "qubodup", "license": CC0_LIC},
        ],
        "tts": [load_tts_meta("C07a_freja.json"), load_tts_meta("C07b_liv.json")],
    },
    {
        "id": "C08",
        "category": "clue",
        "title": "丽芙交代藏钱",
        "purpose": "已验收的 9.2 秒丽芙绝境交代藏钱原录（原始干声保留于 tts/C08_liv.wav），母带响度拉齐至 -17.4 dB 确保雨中可懂。",
        "playback": {"mode": "clue", "triggerDistance": 6.5, "refDistance": 6.0, "maxDistance": 12.5, "cooldownSec": 4.0, "volume": 0.96},
        "position": [-44.5, 1.6, 4.4],
        "nearest_walkable": [-44.5, 0.16, 4.4],
        "landmark": "West Main Street south residential terrace",
        "lore_basis": "《诡秘之主》第263章《秸秆们》：丽芙临危告诉藏在墙洞里的积蓄、让家人去找好医生（项目占位台词改写，复用已有已验收录次）。",
        "sources": [
            {"url": "https://generativelanguage.googleapis.com/v1beta/interactions", "author": "Google Gemini TTS (gemini-3.8-flash-tts, pre-verified take)", "license": "Generated project dialogue asset"},
        ],
        "tts": [load_tts_meta("C08_request.json")],
    },
    {
        "id": "C09",
        "category": "clue",
        "title": "学校疏散",
        "purpose": "零星学生咳嗽 → 老师组织撤离“都跟上，去旁边的教堂！” → 几双鞋起步；与 C01 相距 21.12 m。",
        "playback": {"mode": "clue", "triggerDistance": 6.5, "refDistance": 6.0, "maxDistance": 12.5, "cooldownSec": 4.0, "volume": 0.96},
        "position": [-13.0, 1.6, -4.6],
        "nearest_walkable": [-13.0, 0.16, -4.6],
        "landmark": "Loen Charity Bursary Foundation / No. 22 institutional steps",
        "lore_basis": "《诡秘之主》第263章《秸秆们》：东区边缘公立初等学校老师在大雾袭来时带领学生前往旁边的教堂避难（梦境记忆占位改写，只称“旁边的教堂”）。",
        "sources": [
            {"url": "https://generativelanguage.googleapis.com/v1beta/interactions", "author": "Google Gemini TTS (gemini-3.8-flash-tts)", "license": "Generated project dialogue asset"},
            {"url": "https://commons.wikimedia.org/wiki/File:The-description-of-cough-sounds-by-healthcare-professionals-1745-9974-2-1-S3.ogg", "author": "Smith J, Ashurst H, Jack S, Woodcock A, Earis J", "license": CCBY2_LIC},
            {"url": "https://gamesounds.xyz/Kenney%27s%20Sound%20Pack/RPG%20Audio/footstep00.ogg", "author": "Kenney.nl (footstep00-04)", "license": KENNEY_LIC},
        ],
        "tts": [load_tts_meta("C09_teacher.json")],
    },
    {
        "id": "C10",
        "category": "clue",
        "title": "梦境中的人群（原著意象梦境改编）",
        "purpose": "由已有分轨混合远处咳嗽、近处没喘匀的一口气与更远的一声新版 C01 哭喊，短暂重叠后归静；布设于南巷深处居民区，远离圣赛缪尔教堂与广场（距教堂正门 99.1 m、距最近线索 C06 17.30 m）。",
        "playback": {"mode": "clue", "triggerDistance": 6.5, "refDistance": 6.0, "maxDistance": 12.5, "cooldownSec": 5.0, "volume": 0.96},
        "position": [0.0, 1.5, 53.0],
        "nearest_walkable": [0.0, 0.0, 53.0],
        "landmark": "South Alley far-south residential tenement corridor (away from Cathedral & Plaza)",
        "lore_basis": "基于《诡秘之主》第263章《秸秆们》贝克兰德大雾霾群像意象的梦境改编（非原著逐字对白，由本项目已有分轨混合）。",
        "sources": [
            {"url": "https://opengameart.org/content/old-man-cough", "author": "OpenGameArt CC0 contributor", "license": CC0_LIC},
            {"url": "art-source/audio/stems/C04_labored_breath_stem.wav", "author": "Project C04 breath stem", "license": SONNISS_LIC},
            {"url": "art-source/audio/stems/C07_cough_layer_stem.wav", "author": "Project C07 cough stem", "license": CCBY2_LIC},
            {"url": "art-source/audio/stems/C01_distant_cry_stem.wav", "author": "Project C01 filtered distant cry stem", "license": "Generated project dialogue stem"},
        ],
    },
    # --- D01, D02, H01 - H03 ---
    {
        "id": "D01",
        "category": "cathedral",
        "title": "圣赛缪尔双扇大门开启",
        "purpose": "绑定 CathedralController 门扇开始打开的状态变化（第 7 条线索过场 t=2.35s 固定增益 0.88，自由漫游门前满音量），贴合 Door_Open 1.875s 动画（厚重木料起动、金属铰链摩擦、1.875s 门扇落位+石厅尾响），每次实际打开只播一次。",
        "playback": {"mode": "event", "event": "cathedral:door_open_start", "animationClip": "Door_Open", "animationDurationSec": 1.875, "refDistance": 8.5, "maxDistance": 28.0, "minAttenuation": 0.65, "volume": 1.0, "cutsceneVolume": 0.88},
        "position": [0.0, 1.8, -46.1],
        "nearest_walkable": [0.0, 0.8, -46.1],
        "landmark": "Saint Samuel Cathedral double doors (Door_Left / Door_Right)",
        "lore_basis": "圣赛缪尔教堂正门双扇黑木大门（见 art-source/Backlund/LORE_REQUIREMENTS.md 与 saint-samuel-cathedral.glb Door_Open）。",
        "freesound_reference": "https://freesound.org/people/Sandwichbill/sounds/842232/ (HTTP 302 login required; used user-provided CC0 backup qubodup-DoorSet.7z + Sonniss slow hinge)",
        "sources": [
            {"url": "https://lpc.opengameart.org/sites/default/files/qubodup-DoorSet.7z", "author": "qubodup (OpenGameArt)", "license": CC0_LIC},
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202018%20-%20Game%20Audio%20Bundle/RZ%20Post%20-%20The%20Creepy%20Door/Creepy%20Door%2C%20Slow%20Creak_03.wav", "author": "RZ Post (Sonniss GDC 2018)", "license": SONNISS_LIC},
        ],
    },
    {
        "id": "D02",
        "category": "cathedral",
        "title": "圣赛缪尔锁门撞击与神殿引导语音",
        "purpose": "收集满 7 条线索前教堂门处于 locked 状态时，玩家走到教堂大门前推门受阻触发一次黑木闷响（t=0.00s），并于 t=0.32s 接续门后圣赛缪尔石厅传出的低语引导「谛听七次呓语，神会指引迷途的羔羊」（11.0s 冷却防刷屏，零文字/零弹窗）。",
        "playback": {"mode": "event", "event": "cathedral:door_locked_bump", "cooldownSec": 11.0, "volume": 0.90},
        "position": [0.0, 1.6, -46.1],
        "nearest_walkable": [0.0, 0.8, -45.6],
        "landmark": "Saint Samuel Cathedral locked double doors (Door_Left / Door_Right)",
        "lore_basis": "第 7 条线索解锁前圣赛缪尔教堂紧闭黑木大门的物理阻隔触感与门后黑夜圣殿低语引导。",
        "sources": [
            {"url": "https://lpc.opengameart.org/sites/default/files/qubodup-DoorSet.7z", "author": "qubodup (OpenGameArt, qubodup-DoorClose06.flac & qubodup-DoorClose01.flac)", "license": CC0_LIC},
            {"url": "https://generativelanguage.googleapis.com/v1beta/interactions", "author": "Google Gemini TTS (gemini-3.8-flash-tts, Sulafat)", "license": "Generated project dialogue asset"},
        ],
        "tts": [load_tts_meta("D02_cathedral_guide.json")],
    },
    {
        "id": "H01",
        "category": "cathedral",
        "title": "圣赛缪尔祈祷厅室内底声（无缝循环）",
        "purpose": "10 秒无缝循环石厅空气底声；跨过门槛入厅（及第 7 过场 t=4.85s 跨门槛入殿）时配合街雨降至 0.28×、伞雨静音，突出高而空的昏暗石厅宁静感。",
        "playback": {"mode": "interior_loop", "zone": "insideCathedral", "volume": 0.58},
        "position": [0.0, 4.0, -61.0],
        "nearest_walkable": [0.0, 0.8, -61.0],
        "landmark": "Saint Samuel Cathedral Grand Prayer Hall (Nave)",
        "lore_basis": "《诡秘之主》《吸引？》：“主体空间为昏暗而安宁的大祈祷厅”（见 LORE_REQUIREMENTS.md）。",
        "freesound_reference": "https://freesound.org/people/composingatnight/sounds/697579/ (HTTP 302 login required; replaced with Sonniss room tone sculpted for stone hall)",
        "sources": [
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202019%20-%20Game%20Audio%20Bundle/2496SoundEffects%20-%20Room%20Tones%20and%20Quiet%20Places%20Pack%201/Room%20Tone%20Light%20Household%202.wav", "author": "2496SoundEffects (Sonniss GDC 2019)", "license": SONNISS_LIC},
        ],
    },
    {
        "id": "H02",
        "category": "cathedral",
        "title": "单颗星辰孔洞点亮（M1 方案）",
        "purpose": "约 0.75 秒起音柔软且带 2× 高八度玻璃泛音的星辰点亮声（-18.2 dBFS），第 7 条线索过场中 StarLight_01..07 每 0.62 秒从左到右依次触发，使用 2 个交替槽位防截尾。",
        "playback": {"mode": "event", "event": "starlight:ignite_single", "slots": 2, "intervalSec": 0.62, "volume": 0.90},
        "position": [0.0, 9.5, -75.0],
        "nearest_walkable": [0.0, 1.12, -73.0],
        "landmark": "Saint Samuel Sanctuary upper wall StarLight_01..07",
        "lore_basis": "《诡秘之主》《吸引？》圣赛缪尔教堂前墙上方孔洞照入星辰般纯净光芒；7 孔洞为本项目 LORE_REQUIREMENTS.md 约定。",
        "freesound_reference": "https://freesound.org/people/timsc/sounds/170335/ (HTTP 302 login required; replaced with Sonniss crystal wine glass harmonic)",
        "sources": [
            {"url": "https://gamesounds.xyz/Sonniss.com%20-%20GDC%202017%20-%20Game%20Audio%20Bundle/Raconteur%20Sound%20-%20Crystal%20Glasses-%20Tones%20and%20Drones/Crystal%2C%20Glass%2C%20Red%20Wine%2C%20Tone%2C%20Rubbing%2C%20Musical_07.wav", "author": "Raconteur Sound (Sonniss GDC 2017)", "license": SONNISS_LIC},
        ],
    },
    {
        "id": "H03",
        "category": "cathedral",
        "title": "圣坛石厅余响（M1 方案）",
        "purpose": "从新版 H02 尾音延展约 2.8 秒的石厅回响并自然回归 H01 底声（-19.8 dBFS）；第 7 过场 t=9.35s 紧咬第 7 颗星尾音触发。",
        "playback": {"mode": "event", "event": "starlight:sanctuary_settle", "triggerAtSec": 9.35, "volume": 0.92},
        "position": [0.0, 4.5, -74.0],
        "nearest_walkable": [0.0, 1.12, -73.0],
        "landmark": "Saint Samuel Cathedral Sanctuary & Dark Sacred Emblem",
        "lore_basis": "圣赛缪尔教堂圣坛与七星辰孔洞点亮后的宁静石厅余响（项目改编，见 LORE_REQUIREMENTS.md）。",
        "sources": [
            {"url": "art-source/audio/H02_starlight_chime.wav", "author": "Extended from H02 tail + vaulted stone hall reverb -> H01", "license": SONNISS_LIC},
        ],
    },
]

COS_AUDIO_BASE = "https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audio"
manifest_items = []
for item in ITEMS:
    aid = item["id"]
    m_info = SUMMARY["masters"][aid]
    rt_info = dict(SUMMARY["runtime"][aid])
    rt_info["cos_url"] = f"{COS_AUDIO_BASE}/{rt_info['file']}"
    entry = dict(item)
    entry["file"] = m_info["file"]
    entry["edit_range"] = m_info["edit_range"]
    entry["master"] = m_info["metrics"]
    entry["runtime"] = rt_info
    manifest_items.append(entry)

tz = timezone(timedelta(hours=8))
manifest = {
    "schema_version": "1.0.0",
    "project": "重返 1349 (Return to 1349)",
    "generated_at": datetime.now(tz).isoformat(timespec="seconds"),
    "master_directory": "art-source/audio/",
    "preserved_existing_files": [
        "sfx-footstep-wet-stone.wav",
        "sfx-rain-light-ambience-loop.mp3",
        "sfx-rain-on-umbrella-loop.wav",
    ],
    "voice_roster": {
        "丽芙 (Liv)": {"voice": "Kore", "model": "gemini-3.8-flash-tts", "clues": ["C05", "C06", "C07", "C08"]},
        "老科勒 (Old Kohler)": {"voice": "Charon", "model": "gemini-3.8-flash-tts", "clues": ["C02", "C03"]},
        "弗莱娅 (Freja)": {"voice": "Aoede", "model": "gemini-3.8-flash-tts", "clues": ["C06", "C07"]},
        "黛西 (Daisy)": {"voice": "Leda", "model": "gemini-3.8-flash-tts", "clues": ["C01"]},
        "小学老师 (Schoolteacher)": {"voice": "Orus", "model": "gemini-3.8-flash-tts", "clues": ["C09"]},
        "黑夜圣殿低语 (Cathedral Guide)": {"voice": "Sulafat", "model": "gemini-3.8-flash-tts", "assets": ["D02"]},
    },
    "freesound_note": (
        "All 15 referenced Freesound /download/ endpoints returned HTTP 302 redirecting to /home/login/ "
        "(no logged-in Freesound session in this environment). Per instructions, Freesound web preview files "
        "(-lq.mp3 / -lq.ogg) were NOT used; every asset was produced from direct-download original recordings "
        "(CC0 OpenGameArt qubodup-DoorSet & Kenney & 10 Book Page Flips, Wikimedia Commons Public Domain / CC0 / CC BY 2.0, "
        "and Sonniss GDC Royalty-Free 24-bit WAV packs) plus verified Gemini TTS."
    ),
    "summary": {
        "deliverable_count": len(manifest_items),
        "runtime_active_count": len(manifest_items),
        "runtime_active_total_bytes": SUMMARY["runtime_active_25_bytes"],
        "all_masters_full_decode_passed": all(x["master"]["full_decode"] == "passed" for x in manifest_items),
        "all_runtime_full_decode_passed": all(x["runtime"]["full_decode"] == "passed" for x in manifest_items),
        "any_clipped": any(x["master"]["clipped"] or x["runtime"]["clipped"] for x in manifest_items),
    },
    "previews": {
        f"previews/{name}": meta
        for name, meta in SUMMARY["previews"].items()
    },
    "items": manifest_items,
}

(ROOT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("Wrote art-source/audio/manifest.json:", len(manifest_items), "items")
print("Summary:", json.dumps(manifest["summary"], ensure_ascii=False))
