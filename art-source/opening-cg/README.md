# 《重返 1349（Return to 1349）》开场 CG 制作说明（阶段一）

本目录归档《重返 1349》开场 CG（32.15 秒、16:9 横屏、UE5 3A 维多利亚暗黑哥特电影 CG 质感）的参考素材、5 张锁死关键帧、5 段 Google Flow 原始动态素材、字幕/Logo 叠层、可复现 FFmpeg 后期脚本与 1080p 母带成品。

## v3 审片版（2026-11-30 · 镜 5 比例专项修复 + 双版本成片）

- **范围与复用**：仅重做镜 5（`keyframes/kf05_v3.jpg` + `raw-clips/shot05_take3.mp4`）；镜 1–4 严格复用 `shot01_take1.mp4`、`shot02_take2.mp4`、`shot03_take2.mp4`、`shot04_take2.mp4`，零额外点数浪费。
- **镜 5 比例与尺度修复**：
  - 使用 `Nano Banana 2.1`（`16:9`、思考等级 `高`、`x2`，0 点）两轮迭代锁死 `keyframes/kf05_v3.jpg`（`1376×768`，参考 `kf04_v2.jpg` + `01-audrey-3d-face.jpg` + `02-audrey-dress.jpg`）：彻底修复 `kf05_v2` 的大头窄肩小伞与路灯偏矮问题，锁定 7 头身 17 岁写实贵族少女比例、膝上中景不露脚构图、大尺寸墨绿金骨拱面雨伞及明显高出伞顶的左侧铸铁煤气路灯透视。
  - 使用 `Omni 1.2 Flash`（`16:9`、`720p`、`8 秒`、`x1`、`帧`模式，首帧 `kf05_v3.jpg`，24 点）首遍通过生成 `raw-clips/shot05_take3.mp4`（`1280×720`、`24 fps`、`8.04 s`、`3,900,710 B`）：全程 8 帧保持稳定膝上中景平轨绕拍，严禁拉远露脚，零动态比例漂移，第 6–8 秒浓厚黄灰毒雾平稳漫屏；原生音轨为干石板脚步、冷风与低沉大提琴余韵，严格无人声、无雨声、无爆音。
  - 后期按 `shot05_take3` 浓雾涌起节奏，将官方 Logo 叠层微调为 `29.45s–32.05s`（淡入 `0.75s` / 淡出 `0.75s`），其余字幕、黑金题字、`C01` 远距雾中哭声、`A09` 巷风收尾与 `-16 LUFS` 响度归一保持一致。
- **点数结算**：起始 `864` 点 → 剩余 **`840` 点**，本次 v3 仅净消耗 **`24` 点**（远低于 `48` 点上限）；可见水印保持关闭，未改动项目「记忆」。
- **双版本成片参数**：
  - [1080p 归档母带](return-to-1349-opening-master.mp4)：`1920×1080`、`24 fps`、`H.264 High@4.1`（`-preset slow -crf 16`，`8111 kbps`）、`yuv420p`、BT.709 primaries/matrix（源片 sRGB 传输 `iec61966-2-1`）、`AAC-LC 191 kbps / 48 kHz / stereo`、`+faststart`（`moov` 在 `mdat` 之前），时长 `32.167 s`，大小 **`33,408,663 B`（`31.86 MiB`）**，响度 **`-15.65 LUFS`** / 真峰值 **`-1.43 dBTP`**，`SHA-256 = 82acb66c14e9dbc304e96d3081b75f8874ddc2bb5cf1d788614696168cb8a00e`，`MD5 = e1b7243e103cc10e05658cc1e63e6e2e`。
  - **720p 甜点档 COS 运行时版**（`tmp/cos-upload/video/opening-cg-1349.mp4`）：`1280×720`、`24 fps`、`H.264 High@3.1`（2-pass VBR `2400k` / `maxrate 3500k` / `bufsize 7000k`，`-preset slow -x264-params aq-mode=3:aq-strength=0.9`，实测 `2395 kbps`）、`yuv420p`、`AAC-LC 127 kbps / 48 kHz / stereo`、`+faststart`（`moov` 在 `mdat` 之前），时长 `32.167 s`，大小 **`10,170,183 B`（`9.70 MiB` / `10.17 MB`，落入 `9.5–11.5 MB` 目标）**，响度 **`-15.67 LUFS`** / 真峰值 **`-1.41 dBTP`**，`SHA-256 = 41537ccf1aa40ca51f5a8c2b47a65bc86c5b47e00b63e53315031855de022ed2`，`MD5 = b632d4129917cdc23016087499c4bac7`。
- **审片与对比素材**：[镜 5 新关键帧](keyframes/kf05_v3.jpg) · [镜 5 8 帧抽帧](preview/shot05_take3_sheet.jpg) · [全片 12 帧审片拼图 v3](preview/final-contact-sheet-v3.jpg) · [1080p 母带 vs 720p 运行时画质对比](preview/v3-master-vs-runtime.jpg)。
- **质检结果**：双成片 `ffmpeg -v error -xerror -f null -` 均零错误全量解码通过；目检 12 帧与并排对比图确认暗室阴影及黄黑浓雾无明显色带糊块、三大红线全部守住；Gemini 全片 5 镜分段听检评级 `EXCELLENT / APPROVED`。**停在人工审片节点**，待确认后再执行 COS 上传与小程序接入。

---

## v2 审片版（2026-11-30）

- 镜 1 复用 `raw-clips/shot01_take1.mp4`。镜 2–5 采用 `raw-clips/shot02_take2.mp4` 至 `raw-clips/shot05_take2.mp4`，对应关键帧 `keyframes/kf02_v2.jpg` 至 `keyframes/kf05_v2.jpg`。
- 镜 2 以帷幕遮住奥黛丽，台词「黛西，已经没事了。」的字幕位于成片约 6.00–8.90 秒。镜 3 以怀表、水纹和全街浓雾完成入梦转场。镜 4 保留贝克兰德题字和远处黛西哭声。镜 5 从侧脸绕到伞后，随浓雾加深进入 Logo 和巷风收尾。
- [镜 4 抽帧](preview/shot04_take2_sheet.jpg) · [镜 5 抽帧](preview/shot05_take2_sheet.jpg) · [全片 12 帧审片拼图](preview/final-contact-sheet-v2.jpg)
- 镜 5 早先两次生成失败，扣点均退回。成功素材归档后余额为 864 点，从 v1 完成时的 948 点起合计净消耗 84 点。
- [1080p 母带](return-to-1349-opening-master.mp4) 为 1920×1080、24 fps、H.264 High/AAC-LC，时长 32.167 秒，大小 34,071,495 字节。完整音画解码通过，响度 −16.2 LUFS，真峰值 −1.4 dBTP。
- 全片自动听检通过。镜 2 台词清晰，镜 4 远处哭声与雾街底音融合，「妈妈」清晰可辨，后半句受混响影响较模糊；片尾脚步与巷风自然淡出。待人工审片。
- 下文第 1–2 节为 v1 制作归档。v2 的复现命令见第 3 节。

---

## 1. 生成平台、模型与实际点数消耗

- **平台与项目**：Google Flow 项目 `https://flow.google.com/u/1/project/eeb002a1-5d7d-4d93-9eb2-dfe71c14fa6d`（账号 `jaelowenliu@gmail.com`，可见水印关闭）。
- **项目「记忆（Memory）」风格锁**：已在 Flow 项目记忆中写入 UE5 3A 预渲染暗黑维多利亚电影 CG 质感、奥黛丽与黛西角色设定及三大红线（全程无雨、圣赛缪尔教堂纯黑对称双塔紧闭大门无星光无十字架、严禁 AI 生成文字/Logo）。
- **点数结算（起始 `1,050` 点 → 结束 `948` 点，总计仅消耗 `102` 点，远低于 300–570 点预算上限）**：

| 阶段 | 模型与参数 | 数量 | 单次消耗 | 小计 |
| --- | --- | --- | --- | --- |
| 关键帧（KF1–KF5 + KF3 重绘） | `Nano Banana 2.1`，`16:9`，思考等级 `高`，`x2` | 6 次生成（锁定 5 张） | 0 点 | **0 点** |
| 镜 1 · 惊醒 | `Omni 1.2 Flash`，`帧`（首帧 KF1），`16:9`，`720p`，`6 秒`，`x1` | 1 | 18 点 | 18 点 |
| 镜 2 · 安抚 | `Omni 1.2 Flash`，`帧`（首帧 KF2），`16:9`，`720p`，`7 秒`，`x1` | 1 | 21 点 | 21 点 |
| 镜 3 · 入梦 | `Omni 1.2 Flash`，`帧`（首帧 KF3 + 尾帧 KF4），`16:9`，`720p`，`6 秒`，`x1` | 1 | 18 点 | 18 点 |
| 镜 4 · 第五纪 1349 年末 | `Omni 1.2 Flash`，`帧`（首帧 KF4），`16:9`，`720p`，`7 秒`，`x1` | 1 | 21 点 | 21 点 |
| 镜 5 · 撑伞入雾 | `Omni 1.2 Flash`，`帧`（首帧 KF5），`16:9`，`720p`，`8 秒`，`x1` | 1 | 24 点 | 24 点 |
| **合计** | — | **5 帧 + 5 视频** | — | **102 点** |

---

## 2. 两幕五镜分镜与提示词归档

### 镜 1 · 惊醒（成片时间 `0.00s – 5.50s`）
- **锁死关键帧**：`keyframes/kf01-daisy-wake.jpg`（参考 `03-daisy-ref.jpg`）
- **原始视频**：`raw-clips/shot01_take1.mp4`（6.04s，裁剪至 5.50s，片头 0.45s 黑场淡入）
- **关键帧提示词**：
  > Unreal Engine 5 AAA pre-rendered cinematic 3D CG still frame, 16:9 widescreen, semi-realistic dark Victorian gothic fantasy aesthetic (benchmarking Lies of P, Bloodborne, and Lord of the Mysteries official 3D game trailer). Inside a dim 1890s Victorian Backlund charity infirmary bedroom at late twilight: aged dark wooden paneled walls, austere black wrought-iron hospital bed, a flickering antique brass gas wall sconce casting warm amber chiaroscuro light and volumetric floating dust motes. Through a tall grimy Victorian sash window in the soft-focus background, only a bleak overcast grey winter dusk sky is visible — strictly NO rain, completely dry window glass. On the iron bed, inspired by the young Victorian girl's facial proportions in the reference (transformed into hyper-detailed 3D CG, NOT an oil painting), a frail pale 10-year-old orphan girl named Daisy with slightly disheveled dark-brown short braided hair has bolted upright from a nightmare, panting in terror. Her red-rimmed wide dark eyes stare forward in shock, thin shoulders hunched and wrapped in a worn coarse grey wool blanket, her small pale hands desperately clutching the crumpled off-white linen sheet edge in the lower foreground. Photorealistic PBR materials: individual hair strands, translucent subsurface scattering skin, rough wool weave, tarnished iron, 35mm cinema film grain, shallow depth of field, warm amber rim lighting against deep teal-charcoal shadows. Strictly NO text, NO subtitles, NO watermarks, NO rain.
- **视频提示词（`Omni 1.2 Flash`，6s）**：
  > Unreal Engine 5 AAA cinematic 3D CG animation. Starting from this exact frame inside the dim 1890s Victorian infirmary bedroom: the frail 10-year-old girl Daisy shudders in sudden nightmare shock, gasping sharply for breath and letting out a stifled dry cough as her small pale fingers clutch even tighter onto the crumpled linen bedsheet, her thin shoulders trembling beneath the coarse grey wool blanket. The antique brass gas wall sconce flame flickers softly, casting subtle shifting warm amber shadows across the aged wooden paneling and floating dust motes; outside the grimy sash window the overcast grey winter sky remains strictly dry with NO rain. The camera performs a slow, intimate cinematic dolly-in push from her trembling clutched hands toward her frightened, red-rimmed wide eyes. Native cinematic audio only, STRICTLY NO DIALOGUE OR SPEECH: realistic startled ragged breathing, a suppressed weak dry cough, crisp rustling of coarse linen bedding and wool blanket, steady clear mechanical ticking of an antique pocket watch in the quiet dim room, and an extremely faint, somber low cello drone underneath. Strictly NO text, NO subtitles, NO rain.

### 镜 2 · 安抚（成片时间 `5.15s – 12.05s`，前 0.35s 叠化衔接）
- **锁死关键帧**：`keyframes/kf02-audrey-pacify.jpg`（参考 `01-audrey-3d-face.jpg`、`02-audrey-dress.jpg`、`04-pocket-watch.jpg`、`kf01-daisy-wake.jpg`）
- **原始视频**：`raw-clips/shot02_take1.mp4`（7.04s，裁剪至 6.90s）
- **人声方案**：**Omni 原生中文直出首遍通过（PASS）**——标准自然温柔的贵族少女普通话「黛西，看着我。已经没事了。」，无洋腔、无错漏字，口型与室内混响/大提琴/结尾 5 下清晰怀表滴答天然融合，无需改用 TTS 替代。后期于 `6.00s – 9.85s` 叠加极简宋体象牙金字幕。
- **关键帧提示词**：
  > Unreal Engine 5 AAA pre-rendered cinematic 3D CG hero close-up frame, 16:9 widescreen, semi-realistic dark Victorian gothic fantasy aesthetic (benchmarking Lord of the Mysteries official 3D game trailer, Lies of P, and Bloodborne). Inside the exact same dim 1890s Victorian Backlund charity infirmary bedroom from the infirmary reference (aged dark wood paneling, warm flickering amber brass gas wall sconce, black wrought-iron bed, coarse grey wool blanket). On the right-center, Audrey Hall leans gently beside the bed in breathtaking close-up: her face, delicate porcelain skin, intricate braided wavy golden blonde hair, and luminous emerald-green eyes strictly match the 3D blonde noblewoman reference; deep within her emerald irises gleams an extremely subtle, warm, restrained pale-gold shimmer (calm supernatural soothing aura, NOT glowing laser eyes). Transfer the Victorian aristocratic dress from the costume reference into hyper-detailed photorealistic 3D PBR textures (NOT 2D anime): ivory lace bodice and deep emerald-green brocade silk gown, a delicate white silk rose with emerald-and-white silk ribbons pinned on the left side of her hair, an ornate pearl-and-emerald choker, and crisp white silk gloves. In the soft lower-left foreground, her white-gloved hand rests gently and reassuringly over the frail pale trembling hand of the dark-haired 10-year-old orphan girl Daisy wrapped in the grey blanket; on the dark wooden bedside table beside them sits the open antique tarnished brass pocket watch from the watch reference. Warm amber chiaroscuro lighting, volumetric floating dust motes, individual hair strands, subsurface scattering skin, 50mm cinema lens shallow depth of field, 35mm film grain. Strictly NO rain, NO text, NO subtitles, NO watermarks.
- **视频提示词（`Omni 1.2 Flash`，7s）**：
  > Unreal Engine 5 AAA cinematic 3D CG animation. Starting from this exact warm amber gaslit infirmary bedroom frame: the elegant golden-haired Victorian noblewoman Audrey Hall gently leans closer beside the bed, her white-gloved hand tenderly covering the trembling small hand of the frightened dark-haired girl Daisy on the grey blanket. Looking softly into Daisy's eyes, a very subtle, restrained, warm pale-gold shimmer glints briefly deep within Audrey's emerald-green irises as her soothing presence takes effect. Speaking in calm, gentle, refined, clear standard Mandarin Chinese with soft natural lip movement, Audrey says softly and reassuringly: "黛西，看着我。已经没事了。" As she speaks, Daisy's panicked breathing visibly slows, her trembling stops, and her terrified eyes soften into quiet calm. In the final two seconds, the camera glides smoothly down and right toward the open antique brass pocket watch resting on the wooden bedside table as its ticking visibly slows down. Warm flickering amber wall sconce light, floating dust motes, strictly NO rain outside the window. Native cinematic audio: Audrey's gentle, warm, aristocratic young woman Mandarin Chinese voice speaking "黛西，看着我。已经没事了。" with intimate quiet wooden-room acoustics, soft silk fabric rustle, Daisy's sighing breath calming down, antique brass pocket watch ticking steadily then slowing, and a whisper-soft warm low cello undertone. Strictly NO subtitles, NO text, NO rain.

### 镜 3 · 入梦（成片时间 `11.70s – 17.50s`，前 0.35s 怀表匹配叠化）
- **锁死关键帧**：`keyframes/kf03-dream-transition.jpg`（参考 `kf04-backlund-smog.jpg`，剔除初版表盘现代字样，改为纯罗马数字机械表盘）
- **原始视频**：`raw-clips/shot03_take1.mp4`（6.04s，首帧 KF3 + 尾帧 KF4，裁剪至 5.80s）
- **视频提示词（`Omni 1.2 Flash`，6s，首帧 KF3 → 尾帧 KF4）**：
  > Unreal Engine 5 AAA cinematic 3D CG surreal dream-entry transition. Starting from the antique brass pocket watch on the wooden bedside table: the slender watch hand clicks once sharply and freezes completely still. Delicate, gossamer-thin pale-gold concentric Mind World water ripples silently expand outward from the frozen watch across the dim bedroom. Wherever the shimmering golden ripples pass, the aged wooden walls, iron bed, and flickering amber gaslight peel away and dissolve into fine drifting ash and mist, while a massive, choking tide of thick yellow-black toxic coal smog surges forward out of the void, swallowing the room completely and smoothly gliding forward into the final frame of the empty 1890s Victorian Backlund cobblestone street with amber cast-iron gas streetlamps and the looming distant pure-black twin-tower Gothic cathedral (strictly NO rain, NO crosses, NO glowing stars). Native cinematic audio only, STRICTLY NO DIALOGUE OR SPEECH: a crisp metallic pocket watch tick followed by a sharp mechanical halt click, then an ethereal deep resonant subconscious water-ripple hum as the quiet indoor room ambiance pulls away into silence, abruptly giving way to a biting cold Victorian alleyway wind and the heavy muffled roar of rolling toxic smog. Strictly NO text, NO subtitles, NO rain.

### 镜 4 · 第五纪 1349 年末（成片时间 `17.10s – 24.10s`，前 0.40s 无缝匹配叠化）
- **锁死关键帧**：`keyframes/kf04-backlund-smog.jpg`（参考 `05-cathedral-towers.jpg`、`06-backlund-city.jpg`）
- **原始视频**：`raw-clips/shot04_take1.mp4`（7.04s，裁剪至 7.00s）
- **后期合成**：
  - `18.30s – 22.90s` 叠加极简黑金宋体字幕 `第五纪 1349 年末 · 贝克兰德`；
  - `18.85s – 23.89s` 轻柔混入项目已有 `art-source/audio/C01_daisy_calling.wav`（「妈妈！……弗莱娅！」），施加 `320–2150 Hz` 浓雾带通滤波与街道空间混响，与实机哭声 100% 同声线。
- **视频提示词（`Omni 1.2 Flash`，7s）**：
  > Unreal Engine 5 AAA cinematic 3D CG establishing sequence. Starting from this exact 1890s Victorian Backlund cobblestone street frame on a suffocating leaden-grey winter afternoon — STRICTLY NO RAIN, zero raindrops. Heavy, dense billowing waves of toxic yellow-black coal smog roll rapidly and menacingly low across the empty cobblestones, swirling around the black cast-iron gas streetlamps and swallowing their faint amber halos. The camera glides smoothly forward along the smog-choked street corridor and rises gently upward in a majestic slow crane ascent, keeping the towering distant silhouette of Saint Samuel Cathedral looming sternly at the far end of the mist: pure black dark stone, strictly symmetrical twin Gothic bell towers, heavy closed doors, completely dark with NO glowing stars, NO lights, and ABSOLUTELY NO Christian crosses anywhere. Native cinematic audio only, STRICTLY NO DIALOGUE OR SPEECH: desolate howling winter wind through narrow brick Victorian alleys, heavy ominous low-frequency rumble of rolling dense toxic smog, faint creaking of distant iron streetlamps, and a deep haunting dark orchestral bass undertone. Strictly NO people, NO rain, NO crosses, NO subtitles, NO text.

### 镜 5 · 撑伞入雾 · Return to 1349（成片时间 `23.75s – 32.15s`，前 0.35s 叠化）
- **锁死关键帧**：`keyframes/kf05-audrey-umbrella.jpg`（参考 `kf02-audrey-pacify.jpg`、`kf04-backlund-smog.jpg`、`01-audrey-3d-face.jpg`、`02-audrey-dress.jpg`）
- **原始视频**：`raw-clips/shot05_take1.mp4`（8.04s，末帧静延 0.40s 并柔淡收尾）
- **后期合成**：
  - `29.10s – 32.00s` 在漫屏翻涌的黄灰浓雾中浮现官方复古金字 Logo `art-source/return-to-1349/logo-return-to-1349.png` 后柔和淡散；
  - 尾段 `29.35s – 32.15s` 将原生尾音平滑交叉淡入至项目实机风声循环 `art-source/audio/A09_alley_wind_loop.wav`，实现溶入 3D 实机的声场无缝衔接。
- **视频提示词（`Omni 1.2 Flash`，8s）**：
  > Unreal Engine 5 AAA cinematic 3D CG hero closing sequence. Starting from this exact 1890s Victorian Backlund foggy street corner under the warm amber gas streetlamp — STRICTLY NO RAIN, zero raindrops, dry thick toxic smog only. Hearing a faint distant child's cry from deep down the fog-choked alley, Audrey Hall adjusts her white-gloved grip gracefully on the walnut handle of her open deep emerald-green silk gold-ribbed Victorian umbrella and turns her head gently toward the swirling yellow-black smog ahead, her emerald eyes calm, compassionate, and resolute. The camera smoothly orbits behind her shoulder into a majestic three-quarter back view of her umbrella silhouette as she takes a calm, poised step forward down the cobblestone lane toward the dense yellow-black toxic smog and the faint looming silhouette of the distant pure-black twin-tower Gothic cathedral (no crosses, no glowing stars). In the final two seconds, a thick, velvety wave of heavy yellow-grey smog billows smoothly across the foreground, gradually enveloping the entire frame in atmospheric mist for a clean title reveal. Native cinematic audio only, STRICTLY NO DIALOGUE OR SPEECH: a crisp, delicate rustle of taut silk umbrella fabric settling, one soft poised Victorian heeled footstep on dry cobblestones, cold whistling winter alleyway wind, and a haunting, warm solitary low cello note lingering into the mist. Strictly NO text, NO logos, NO subtitles, NO rain.

---

## 3. 后期复现命令

```bash
tmp/sky-fog/venv/bin/python art-source/opening-cg/build-opening-cg.py
```

当前脚本同时原子输出 [1080p 归档母带](return-to-1349-opening-master.mp4) 与 720p 2-pass `2400k` COS 运行时甜点版（`tmp/cos-upload/video/opening-cg-1349.mp4`）。
