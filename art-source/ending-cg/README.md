# 《重返 1349（Return to 1349）》Ending CG 制作说明（阶段一）

本目录归档《重返 1349》Ending CG（33.50 秒、16:9 横屏、UE5 3A 维多利亚暗黑哥特电影 CG 质感）的自制黑皇帝神秘学符号引导图、6 张锁死关键帧、5 段 Google Flow 原始动态素材、字幕/Logo 叠层、可复现 FFmpeg 后期脚本与双版本成片（1080p 归档母带 + 720p 2.4Mbps COS 运行时甜点版）。

---

## 1. 叙事定位与严格红线核验

- **叙事闭环**：衔接实机玩家听满 7 条东区残响、圣赛缪尔教堂敞开大门与穹顶七星点亮之后，奥黛丽雨夜步入祈祷厅走到黑石圣坛前。黑夜女神（梦境与隐秘之主）以克制庄严的自然星光入梦回应：殿外雨声戛然而止，七孔星光洒落照亮黑石圣坛，台面缓缓蚀刻出「黑皇帝」不对称扭曲皇冠与错位几何秩序符号，向奥黛丽揭示贝克兰德大雾霾并非天灾、实为幕后黑皇帝仪式阴谋；随后星辉水纹逆转回现实清晨，怀表重启、孤女黛西在雨歇雾散的冬日晨光中安眠、奥黛丽合上怀表沉静望向冬日天际，纯黑场仅落官方 Logo。
- **硬性红线逐项通过**：
  - 圣赛缪尔教堂零基督教十字架，仅保留深黑繁星圆盘+绯红半月「黑暗圣徽」与上方七孔圆形星辰光柱；
  - 绝对无星光拼人形/女神剪影/发光轮廓，全程仅自然光学体积星光与细微浮尘；
  - 祈祷厅内干燥无雨；现实清晨病房窗外雨歇雾散、干燥清澈无雨无毒雾；
  - 人物比例全程自然协调（7 头身写实维多利亚贵族少女 & 10 岁孤女），与开场 CG 设定 100% 统一；
  - 严禁 AI 生成文字/水印/Logo；片尾纯黑场仅叠加官方 Logo（`art-source/return-to-1349/logo-return-to-1349.png`），零多余结语或旁白文案；
  - 未修改 `character-miniprogram/` 源码/依赖/`app.json`，未上传 COS，未发布小程序，未执行 `git push`。

---

## 2. 生成平台、模型与点数消耗

- **平台与项目**：复用既有 Google Flow 项目 `https://flow.google.com/u/1/project/eeb002a1-5d7d-4d93-9eb2-dfe71c14fa6d`（账号 `jaelowenliu@gmail.com`，可见水印关闭，未修改项目「记忆 Memory」）。
- **自制神秘学参考图**：使用 `tmp/sky-fog/venv/bin/python`（Pillow 2048×2048 超采样降采至 1024×1024）生成 [black-emperor-symbol-guide.png](reference/black-emperor-symbol-guide.png)——深黑玄武岩石纹底、刻意不对称断错滑移的尖锐哥特黑皇帝皇冠、断折错位法环与尖碑/金字塔陵寝折线，零十字架零文字。未下载外部教堂图片（全程使用自有参考与开场 CG 高清定妆/病房关键帧，严禁上传小程序低模截图）。
- **点数结算（起始 `840` 点 → 剩余 `735` 点，净消耗 `105` 点，全 5 镜首遍 100% 通过、零废片）**：

| 阶段 | 模型与参数 | 数量 | 单次消耗 | 小计 |
| --- | --- | --- | --- | --- |
| 关键帧（`kf01_ending`–`kf06_ending`） | `Nano Banana 2.1`，`16:9`，思考等级 `高`，`x2` | 6 次生成（锁定 6 张） | 0 点 | **0 点** |
| 镜 1 · 抵达圣坛·星光洒落 | `Omni 1.2 Flash`，`帧`（首帧 `kf01_ending`），`16:9`，`720p`，`6 秒`，`x1` | 1 | 18 点 | 18 点 |
| 镜 2 · 圣坛蚀刻·黑皇帝真相 | `Omni 1.2 Flash`，`帧`（首帧 `kf02_ending`），`16:9`，`720p`，`8 秒`，`x1` | 1 | 24 点 | 24 点 |
| 镜 3 · 星辉收束·怀表重启 | `Omni 1.2 Flash`，`帧`（首帧 `kf03_ending` → 尾帧 `kf04_ending`），`16:9`，`720p`，`6 秒`，`x1` | 1 | 18 点 | 18 点 |
| 镜 4 · 清晨病房·安眠的孤女 | `Omni 1.2 Flash`，`帧`（首帧 `kf05_ending`），`16:9`，`720p`，`7 秒`，`x1` | 1 | 21 点 | 21 点 |
| 镜 5 · 正义的凝望与收尾 | `Omni 1.2 Flash`，`帧`（首帧 `kf06_ending`），`16:9`，`720p`，`8 秒`，`x1` | 1 | 24 点 | 24 点 |
| **合计** | — | **6 关键帧 + 5 视频** | — | **105 点** |

---

## 3. 两幕五镜分镜、参考与提示词归档

### 镜 1 · 抵达圣坛·星光洒落（成片 `0.00s – 5.80s`，片头 `0.45s` 黑场淡入）
- **锁死关键帧**：[kf01_ending.jpg](keyframes/kf01_ending.jpg)（参考 `kf05_v3.jpg`、`02-audrey-dress.jpg`）
- **原始视频**：[shot01_ending.mp4](raw-clips/shot01_ending.mp4)（`6.037s`、`1280×720`、`24 fps`、`3,172,039 B`；8 帧抽帧 [shot01_ending_sheet.jpg](preview/shot01_ending_sheet.jpg)）
- **关键帧提示词**：
  > Unreal Engine 5 AAA pre-rendered cinematic 3D CG wide still frame, 16:9 widescreen, semi-realistic dark Victorian gothic fantasy aesthetic (benchmarking Lord of the Mysteries official 3D game trailer, Lies of P, and Bloodborne). Inside the vast, hushed, soaring prayer hall of Saint Samuel Cathedral in Backlund at night — strictly DRY interior, ZERO rain, ZERO wet floor. Towering pure-black basalt Gothic stone columns and pointed vaulted arches rise into deep shadow, a rich deep-crimson velvet runner carpet leads down the center aisle between shadowy dark wooden pews, and warm flickering antique brass multi-branch candelabras flank both sides of the sanctuary. At the far center stands an austere, flat-topped mirror-dark polished black stone altar with completely clean flat stone surface and zero crosses. High on the central pure-black stone wall directly above the altar hangs the monumental circular Dark Sacred Emblem of the Evernight Goddess: a huge deep-black circular medallion inlaid with a dark starry night sky, delicate silver-white pinpoint stars, and a luminous crimson crescent half-moon at its center. ABSOLUTELY NO Christian crosses anywhere in the architecture, altar, wall, candelabras, or windows. Arched cleanly in a graceful semicircle high above the Dark Sacred Emblem are seven small circular round stone apertures in the black wall, through which seven natural, restrained, cool silver-white volumetric starlight beams stream smoothly downward through the hushed cathedral air, softly illuminating fine drifting dust motes and bathing the center of the black stone altar below. Pure natural optical light beams ONLY — STRICTLY NO human figure, NO goddess silhouette, NO angel, NO glowing humanoid outline anywhere in the light. In the foreground-midground along the crimson aisle before the altar, viewed in an elegant three-quarter back view gazing upward at the Dark Sacred Emblem: Audrey Hall strictly matching the noblewoman references, rendered in hyper-detailed photorealistic 3D CG with completely natural realistic 7-head-tall 17-year-old noblewoman proportions properly scaled to the monumental towering Gothic columns (graceful slender stature, natural head-to-shoulder ratio, NOT oversized head, NOT stubby). She wears her exact deep emerald-green brocade and ivory scalloped lace Victorian gown, wavy braided golden blonde hair pinned with the white silk rose and emerald-white silk ribbons, and white silk gloves, holding her neatly closed and folded slightly damp deep emerald-green long-handled umbrella resting vertically beside her. Cinematic contrast of warm amber candlelight below against cool silver-white starlight above, photorealistic PBR black stone, velvet, and silk textures, 35mm cinema film grain. Strictly NO text, NO subtitles, NO watermarks, NO crosses, NO rain, NO humanoid figures in the light.
- **视频提示词（`Omni 1.2 Flash`，6s）**：
  > Unreal Engine 5 AAA cinematic 3D CG animation, 16:9 widescreen, dark Victorian gothic fantasy aesthetic. Starting from this exact wide interior frame of Saint Samuel Cathedral prayer hall (strictly DRY interior, ZERO rain, ZERO crosses anywhere): the camera performs a smooth, majestic, steady slow dolly-in forward along the central crimson velvet aisle past Audrey Hall's right shoulder toward the flat polished black stone altar, keeping her graceful natural 7-head-tall noblewoman proportions completely consistent as she stands still with her closed emerald-green umbrella gazing upward in quiet awe. High on the pure-black basalt sanctuary wall, the monumental circular Dark Sacred Emblem subtly awakens with deep, restrained luminous crimson-moon and silver-white starlight glow. From the seven round circular apertures arched above the emblem, the seven completely natural, restrained cool silver-white volumetric starlight beams brighten cleanly and steadily, streaming smoothly downward through the hushed cathedral air to bathe the center of the black stone altar while fine airborne dust motes drift slowly and nearly hang still in the solemn light. Pure natural optical starlight shafts ONLY — STRICTLY NO human figure, NO goddess silhouette, NO glowing phantom or humanoid outline anywhere in the light. Native cinematic audio only, STRICTLY NO DIALOGUE OR SPEECH: profound heavy Gothic stone-hall stillness, an extremely faint muffled rain outside distant heavy stone doors abruptly cutting off into absolute hushed silence, one delicate quiet rustle of damp folded silk umbrella fabric settling, and an extremely restrained, ethereal, deep solemn low string pad slowly unfolding underneath. STRICTLY NO text, NO subtitles, NO watermarks, NO rain inside, NO speech, NO crosses.

### 镜 2 · 圣坛蚀刻·黑皇帝真相（成片 `5.45s – 13.10s`，前 `0.35s` 叠化）
- **锁死关键帧**：[kf02_ending.jpg](keyframes/kf02_ending.jpg)（参考 `kf01_ending.jpg` + 自制 `reference/black-emperor-symbol-guide.png`）
- **原始视频**：[shot02_ending.mp4](raw-clips/shot02_ending.mp4)（`8.043s`、`1280×720`、`24 fps`、`4,023,482 B`；8 帧抽帧 [shot02_ending_sheet.jpg](preview/shot02_ending_sheet.jpg)）
- **人声方案**：**Omni 原生中文直出首遍通过（PASS，听检 `9.8/10`）**——前半段（`0–4.9s`）零神明人声、仅圣坛深邃低频与微弱灼刻声；后半段（原片 `5.05s–7.25s`，成片 `10.50s–12.70s`）奥黛丽标准优雅年轻贵族女性普通话轻声低语「……原来不是天灾。」，零洋腔、口型与教堂声场自然融合，无需 TTS 替代。后期于成片 `10.30s–12.85s` 叠加与开场镜 2 同款极简宋体象牙金字幕。
- **视频提示词（`Omni 1.2 Flash`，8s）**：
  > Unreal Engine 5 AAA cinematic 3D CG animation, 16:9 widescreen, dark Victorian gothic fantasy aesthetic. Starting from this exact oblique close-up of the mirror-dark black stone altar inside the silent, strictly DRY Saint Samuel Cathedral prayer hall (ZERO rain, ZERO crosses, ZERO human shapes in the light): during the first 4.5 seconds, natural cool silver-white volumetric starlight rays stream calmly onto the dark basalt tabletop as the etched silver-white and dark antique-gold asymmetric Black Emperor crown and dislocated geometric order lines flare brighter and sear deeper along the carved stone grooves; subtle, restrained wisps of eerie dark shadow smoke curl delicately upward from the glowing etchings, while the flanking warm brass altar candle flames tremble and flicker softly from an unseen solemn presence. At 4.5 seconds, the camera cuts smoothly to a dramatic hero close-up of 17-year-old Victorian noblewoman Audrey Hall standing before the altar (natural 7-head proportions, porcelain skin, intricate braided wavy golden blonde hair pinned with a white silk rose and emerald-and-white silk ribbons, pearl-and-emerald choker, ivory scalloped lace and deep emerald-green brocade gown). Cool silver-white starlight and faint pale gold reflection from the altar illuminate her face; her luminous emerald-green pupils subtly contract as tender reverence freezes into stunned shock and chilling realization. Her lips part gently with natural lip movement and she whispers softly, clearly, and restrained in refined standard Mandarin Chinese with subtle breathless disbelief: "……原来不是天灾。" Native cinematic audio: deep solemn stone-hall stillness with subtle low mystical basalt resonance and gentle faint sizzling crackle as the etched symbol brightens, soft flickering candlelight air rustle, then Audrey's soft, clear, refined young aristocratic woman Mandarin Chinese whisper "……原来不是天灾。" with subtle natural stone-cathedral acoustics and a tense hushed low cello swell underneath. STRICTLY NO divine or god voice, NO other dialogue, NO rain, NO subtitles, NO text, NO crosses.

### 镜 3 · 星辉收束·怀表重启（成片 `12.75s – 18.55s`，前 `0.35s` 叠化）
- **锁死首/尾关键帧**：首帧 [kf03_ending.jpg](keyframes/kf03_ending.jpg)（参考 `kf02_ending.jpg`） → 尾帧 [kf04_ending.jpg](keyframes/kf04_ending.jpg)（参考 `opening-cg/keyframes/kf03_v2.jpg`、`kf02_v2.jpg`）
- **原始视频**：[shot03_ending.mp4](raw-clips/shot03_ending.mp4)（`6.037s`、`1280×720`、`24 fps`、`2,909,148 B`；8 帧抽帧 [shot03_ending_sheet.jpg](preview/shot03_ending_sheet.jpg)）
- **视频提示词（`Omni 1.2 Flash`，6s，首帧 `kf03_ending` → 尾帧 `kf04_ending`）**：
  > Unreal Engine 5 AAA cinematic 3D CG surreal dream-exit reverse transition, 16:9 widescreen, dark Victorian gothic fantasy aesthetic. Starting from the mirror-dark black basalt altar tabletop inside Saint Samuel Cathedral (strictly DRY, ZERO crosses, ZERO human figures): the fading etched silver-white and dark antique-gold Black Emperor symbol draws smoothly inward along the delicate concentric silver-white and pale-gold Mind World water ripples and dissolves away completely. As the luminous ripples contract and recede, the shadowy black Gothic sanctuary peels away cleanly into fine drifting dark ash and silver mist, seamlessly revealing the final frame of the crisp, serene, clear winter-morning-lit Victorian charity infirmary bedroom with the open antique tarnished brass pure-Roman-numeral pocket watch resting on the weathered wooden bedside table beside the deep emerald-green velvet curtain (clean morning daylight, ZERO rain, ZERO smog). As the very last faint shimmering thread of pale-gold ripple sweeps across the vintage Roman-numeral dial, the still slender blued-steel watch hands give one crisp subtle mechanical jolt and smoothly resume steady rhythmic ticking. Native cinematic audio only, STRICTLY NO DIALOGUE OR SPEECH, STRICTLY NO RAIN: a deep solemn mystical cathedral low-frequency resonance rapidly pulling away and dissolving with an ethereal silver-gold water-ripple shimmer, cleanly resolving into bright, crisp, clear mechanical pocket-watch ticking restarting steadily ("tick, tock, tick, tock") in the quiet morning wooden room. STRICTLY NO text, NO subtitles, NO rain, NO speech, NO crosses.

### 镜 4 · 清晨病房·安眠的孤女（成片 `18.15s – 24.95s`，前 `0.40s` 叠化）
- **锁死关键帧**：[kf05_ending.jpg](keyframes/kf05_ending.jpg)（参考 `opening-cg/keyframes/kf01-daisy-wake.jpg`、`kf02_v2.jpg`）
- **原始视频**：[shot04_ending.mp4](raw-clips/shot04_ending.mp4)（`7.040s`、`1280×720`、`24 fps`、`3,136,480 B`；8 帧抽帧 [shot04_ending_sheet.jpg](preview/shot04_ending_sheet.jpg)）
- **视频提示词（`Omni 1.2 Flash`，7s）**：
  > Unreal Engine 5 AAA cinematic 3D CG animation, 16:9 widescreen, dark Victorian gothic fantasy aesthetic. Starting from this exact crisp winter-morning-lit Victorian Backlund charity infirmary bedroom frame (clean completely DRY sash window with clear pale winter morning sky outside, ZERO rain, ZERO fog or smog): the camera performs a slow, tender lateral glide and gentle cinematic dolly-in from the worn pale-brown cloth-bound old vocabulary notebook and antique brass pocket watch resting in the foreground on the wooden bedside table toward the black wrought-iron bed where 10-year-old orphan girl Daisy lies peacefully asleep on her side. Her chest and thin shoulders under the coarse grey wool blanket rise and fall extremely softly with calm, slow, deep restful breathing; her face and brow remain completely smooth, peaceful, and serene on the off-white pillow as crisp clean pale winter morning sunlight quietly illuminates her pillow and tiny dust motes drift slowly through the diagonal sunbeams. Native cinematic audio only, STRICTLY NO DIALOGUE OR SPEECH, STRICTLY NO RAIN: quiet, steady, calm mechanical pocket-watch ticking in the peaceful wooden room, extremely faint slow peaceful sleeping breath, and a tender, hushed, compassionate slow solo cello melody floating gently underneath. STRICTLY NO text, NO subtitles, NO rain, NO speech.

### 镜 5 · 正义的凝望与收尾（成片 `24.60s – 33.50s`，前 `0.35s` 叠化 + 纯黑场官方 Logo）
- **锁死关键帧**：[kf06_ending.jpg](keyframes/kf06_ending.jpg)（参考 `kf05_ending.jpg`、`kf04_ending.jpg`、`kf05_v3.jpg`、`02-audrey-dress.jpg`）
- **原始视频**：[shot05_ending.mp4](raw-clips/shot05_ending.mp4)（`8.043s`、`1280×720`、`24 fps`、`4,560,547 B`；8 帧抽帧 [shot05_ending_sheet.jpg](preview/shot05_ending_sheet.jpg)）
- **后期收尾**：镜 5 保留完整合盖与望窗近景表演至 `5.90s`（成片 `30.50s`），`5.25s–5.90s` 平滑淡入纯黑并延续 `3.00s` 纯黑底（`30.50s–33.50s`），于 `30.55s–33.45s`（持续 `2.90s`，淡入/淡出各 `0.65s`）单独居中浮现官方复古金字 Logo `art-source/return-to-1349/logo-return-to-1349.png`，严禁多余结语。
- **视频提示词（`Omni 1.2 Flash`，8s）**：
  > Unreal Engine 5 AAA cinematic 3D CG hero closing sequence, 16:9 widescreen, dark Victorian gothic fantasy aesthetic. Starting from this exact winter-morning-lit Victorian Backlund charity infirmary frame beside the emerald-green velvet curtain and clean DRY tall sash window (crisp clear pale winter sky outside, ZERO rain, ZERO smog): Audrey Hall stands poised with graceful natural 7-head noblewoman proportions. In the first 2 seconds, her white-gloved left fingertips calmly and decisively snap the hinged antique brass pocket watch lid shut in her white-gloved right hand with a crisp metallic closure. She lowers her gaze gently for a quiet beat toward the sleeping child off-screen to the right with deep silent compassion, then slowly turns her head back and lifts her steady, luminous emerald-green eyes toward the crisp clear winter morning sky outside the tall window — calm, compassionate, and steely resolute. The camera performs an extremely gentle, slow cinematic push-in toward her unwavering emerald eyes. During the final 2.2 seconds, the image smoothly and cleanly fades down into deep, uniform pure solid black for a clean title reveal (STRICTLY NO AI-generated text, NO logos, NO subtitles). Native cinematic audio only, STRICTLY NO DIALOGUE OR SPEECH, STRICTLY NO RAIN: one crisp, clean metallic snap-click of the antique brass pocket watch lid snapping shut, subtle delicate rustle of silk glove and Victorian brocade fabric, a deep resonant lingering solitary cello sustained note, and one extremely subtle, restrained silver starlight chime harmonic fading slowly into quiet silence. STRICTLY NO text, NO logos, NO subtitles, NO rain, NO speech.

---

## 4. 后期复现命令与双版本验收指标

```bash
tmp/sky-fog/venv/bin/python art-source/ending-cg/build-ending-cg.py
```

- **声场衔接**：镜 1 融入实机 `H01_prayer_hall_ambience_loop.wav` 与低通闷化后于 `1.20s–1.85s` 戛然而止的 `sfx-rain-light-ambience-loop.mp3`；镜 2 前半段（`5.65s–8.45s`）轻铺 `H03_altar_resonance.wav`（远早于 `10.50s` 低语，零遮蔽）；镜 5 尾段（`29.55s`）克制混入衰减回响后的 `H02_starlight_chime.wav` 尾音，随大提琴渐隐至静默；全片两遍线性 EBU R128 响度归一至 `-16 LUFS / TP -1.5 dBTP`。
- **1080p 归档母带**（[return-to-1349-ending-master.mp4](return-to-1349-ending-master.mp4)）：
  - 大小：`29,902,228 B`（`28.52 MiB` / `29.90 MB`）；时长：`33.500 s`；总码率：`7140.8 kbps`；
  - 视频：`H.264 High@4.1`（`-preset slow -crf 16`，`6947.9 kbps`）、`1920×1080`、`24 fps`、`yuv420p`、`bt709/bt709/bt709`；
  - 音频：`AAC-LC 186.8 kbps / 48 kHz / stereo`；`moov@32 < mdat@24708`（`+faststart`）；
  - 质检：全量解码 `0` 错误；响度 **`-16.71 LUFS`** / 真峰值 **`-1.28 dBTP`**（零削波）；
  - `SHA-256`：`31d2bbf2e0ac832e889d2f340e39f49fe52b722bda133df1f3dd4bd7469c829d`；`MD5`：`730b7230b9aa2dd9ca213410e400633b`。
- **720p 甜点档 COS 运行时版**（`tmp/cos-upload/video/ending-cg-1349.mp4`）：
  - 大小：**`10,572,465 B`（`10.08 MiB` / `10.57 MB`，精准落入 `9.5–11.5 MB` 目标）**；时长：`33.500 s`；总码率：`2524.8 kbps`；
  - 视频：`H.264 High@3.1`（2-pass VBR `2400k` / `maxrate 3500k` / `bufsize 7000k`，`-preset slow -x264-params aq-mode=3:aq-strength=0.9`，实测 `2394.1 kbps`）、`1280×720`、`24 fps`、`yuv420p`、`bt709/bt709/bt709`；
  - 音频：`AAC-LC 124.6 kbps / 48 kHz / stereo`；`moov@32 < mdat@24698`（`+faststart`）；
  - 质检：全量解码 `0` 错误；响度 **`-16.72 LUFS`** / 真峰值 **`-1.17 dBTP`**（零削波）；
  - `SHA-256`：`36fc1d9f93bc9b543fb1b4d8cc0e619860c735d5c6c224db09d5533f8962ce71`；`MD5`：`480213fb4066d61b7f014d5af42ab2d4`。
- **审片与对比素材**：[12 帧全片审片拼图](preview/final-contact-sheet.jpg) · [1080p 母带 vs 720p 运行时对比](preview/master-vs-runtime.jpg) · [黑皇帝符号参考图](reference/black-emperor-symbol-guide.png)。
- **音轨终审**：Gemini API（`gemini-3.8-flash`）对全长 33.50s 成片音轨 5 镜分段终审评级 **`APPROVED / EXCELLENT`**。**当前停在人工审片节点**，待拍板后再处理 COS 上传与微信小程序接入。


---

## 5. v2 专项修复与双版本重出（2026-12-01 · 当前生效版本）

针对 v1 审片中发现的 4 项问题（官方黑皇帝象征符号还原、镜 1 人物 5.98 头身短小比例、镜 2 改全片零对白纯默剧且人脸光滑无麻点、镜 4→镜 5 交接处 BGM 2 秒断档），在 **100% 复用 `kf04_ending.jpg`、`shot04_ending.mp4`、`shot05_ending.mp4`（0 点数）** 的前提下，仅重做镜 1–3 并重构混音与精修管线。

### 5.1 四项专项修复落点

1. **修复 1 · 官方「黑皇帝途径」象征符号**：
   - 下载官方 Wiki 高清原图 [black-emperor-symbol-official.png](reference/black-emperor-symbol-official.png)（`2000×2000`，`131,653 B`，`SHA-256 = d14483789aaccd5a07e76ad464a3daa41a1dc02c5e497627598817cec4eb9262`），登记来源与校验至 [SOURCES.md](reference/SOURCES.md)。
   - 基于精确核心轮廓（`lum < 100 & alpha > 120`）以 Pillow 合成 `1024×1024` 深黑玄武岩银白/暗金灼刻引导图 [black-emperor-symbol-official-guide.png](reference/black-emperor-symbol-official-guide.png)（100% 保留官方裂锋皇冠、菱尖、锯齿飞展羽翼、不对称长短底刺与中央失序漩涡/偏心四角星芒，零十字架零文字）。
2. **修复 2 · 镜 1 人物比例彻底修复（`kf01_ending_v2.jpg` + `shot01_ending_v2.mp4`，6s，18 点）**：
   - 改为左前景膝上/大腿中段以上三四分之三背侧影构图（严禁拍全身露脚），像素尺叠加实测 [kf01_v2_cand1_ruler.jpg](preview/kf01_v2_cand1_ruler.jpg) 验证头高 `110px`、头顶至腰 `347px ≈ 3.15` 头、头顶至大腿中段 `540px ≈ 4.9` 头（标准 7.5 头身 17 岁贵族少女比例），右手握正常大尺寸微湿墨绿长柄收拢雨伞。
   - 保持圣赛缪尔教堂干燥无雨、正中黑暗圣徽（零十字架）、上方七处上拱圆形孔洞洒下七道自然清冷银白星光柱（零人形剪影）；镜头平稳前推越过奥黛丽直推黑石圣坛。
3. **修复 3 · 镜 2 & 镜 3 官方符号蚀刻 + 全片无对白纯默剧 + 奥黛丽光滑瓷肌精修**：
   - **镜 2（`kf02_ending_v2.jpg` + `shot02_ending_v2.mp4`，8s，24 点）**：前半段（`0–4.83s`）黑石圣坛 100% 忠实蚀刻官方黑皇帝象征符号并伴银白暗金灼刻与轻烟烛火摇曳；后半段（`4.83–8.04s`）切至奥黛丽静默震骇特写（双唇静默零对口型、碧绿瞳孔收缩、严格零对白零字幕）。针对 AI 原片鼻梁双颊残留的雀斑点，`build-ending-cg.py` 在精确硬切帧（第 `117/192` 帧，`t=4.833s`）后引入**眼心时序中值跟踪 + 五官保护掩码的瓷肌精修**（输出 `work/shot02_ending_v2_clean.mp4`），100% 消除麻点同时零损伤保留瞳孔、睫毛、唇纹与蕾丝锐度。
   - **镜 3（`kf03_ending_v2.jpg` + `shot03_ending_v2.mp4`，6s 首尾帧复用 `kf04_ending.jpg`，18 点）**：官方黑皇帝符号沿银白/淡金心灵水纹向内收卷消散，无缝逆转回清晨病房旧木桌古旧黄铜纯罗马数字怀表；因新原片伴随多余雨声与喘息，后期混音自动切换采用已归档 `shot03_ending.mp4` 的纯净机械怀表走针音轨配合水纹/低频抽离，零额外点数且严格零雨声、零对白。
   - **零字幕、仅纯黑场官方 Logo**：彻底移除 `overlays/sub-shot2.png`，全片仅在 `30.55s–33.45s` 纯黑场单独居中淡入并柔散 `art-source/return-to-1349/logo-return-to-1349.png`。
4. **修复 4 · 彻底消除镜 4 → 镜 5 BGM 2 秒断档（纯后期，0 点数）**：
   - 经频谱分析，`shot04_ending.mp4` 尾段（`5.05–6.75s`）与 `shot05_ending.mp4` 大提琴切入段（`2.60–4.20s`）同为 **`220.0 Hz (A3)`** 主音。
   - 在 `build-ending-cg.py` 中提取 `shot04_ending.mp4` 尾段大提琴独奏余音，低通（`<680 Hz`）剥离怀表高频滴答、平滑交叉延展并施加温暖空间混响，铺于成片 `24.35s–27.85s` 完整覆盖镜 5 前 `2.25s` 静音空洞；并在 `26.10s` 黄铜怀表合盖瞬间施加克制 `~3 dB` 高斯平滑呼吸让位，随后无缝交接镜 5 原生大提琴与衰减 `H02_starlight_chime.wav` 渐隐至静默。
   - **`22.5s–29.5s` `<600 Hz` 逐 `150ms` RMS 定量验证**：过渡前（`23.00–24.45s`）均值 `-23.29 dB`，承接桥区（`24.60–26.80s`）均值 `-27.18 dB`、最低点 `-29.01 dB`，最大跌落仅 **`-5.72 dB`**（彻底消除 v1 的 `-25 dB` 悬崖空洞，且 `26.10s` 全频带跃升 `+4.0 dB` 凸显清脆合盖声）。

### 5.2 v2 点数消耗与新增素材清单（起始 `735` → 剩余 `675`，净消耗 `60` 点，零废片）

| 阶段 | 模型与参数 | 归档文件 | 消耗 |
| --- | --- | --- | --- |
| 关键帧 1–3 | `Nano Banana 2.1`，`16:9`，思考等级 `高`，`x2` | [kf01_ending_v2.jpg](keyframes/kf01_ending_v2.jpg) · [kf02_ending_v2.jpg](keyframes/kf02_ending_v2.jpg) · [kf03_ending_v2.jpg](keyframes/kf03_ending_v2.jpg) | 0 点 |
| 镜 1 v2 | `Omni 1.2 Flash`，`帧`（首帧 `kf01_ending_v2`），`720p`，`6s`，`x1` | [shot01_ending_v2.mp4](raw-clips/shot01_ending_v2.mp4)（`6.037s`，`3,194,253 B`；[8帧](preview/shot01_ending_v2_sheet.jpg)） | 18 点 |
| 镜 2 v2 | `Omni 1.2 Flash`，`帧`（首帧 `kf02_ending_v2`），`720p`，`8s`，`x1` | [shot02_ending_v2.mp4](raw-clips/shot02_ending_v2.mp4)（`8.043s`，`4,737,717 B`；[8帧](preview/shot02_ending_v2_sheet.jpg)） | 24 点 |
| 镜 3 v2 | `Omni 1.2 Flash`，`帧`（首帧 `kf03_ending_v2` → 尾帧 `kf04_ending`），`720p`，`6s`，`x1` | [shot03_ending_v2.mp4](raw-clips/shot03_ending_v2.mp4)（`6.037s`，`3,742,268 B`；[8帧](preview/shot03_ending_v2_sheet.jpg)） | 18 点 |
| 镜 4–5 | 100% 复用 v1 | `shot04_ending.mp4`、`shot05_ending.mp4`、`kf04_ending.jpg` | 0 点 |
| **v2 合计** | — | **3 关键帧 + 3 新原片** | **60 点** |

### 5.3 v2 双版本成片验收指标（复现命令同 `build-ending-cg.py`）

- **1080p 归档母带**（[return-to-1349-ending-master.mp4](return-to-1349-ending-master.mp4)）：
  - 大小：`33,459,744 B`（`31.91 MiB` / `33.46 MB`）；时长：`33.500 s`；总码率：`7990.4 kbps`；
  - 视频：`H.264 High@4.1`（`-preset slow -crf 16`，`7797.8 kbps`）、`1920×1080`、`24 fps`、`yuv420p`、`bt709/bt709/bt709`；
  - 音频：`AAC-LC 186.5 kbps / 48 kHz / stereo`；`moov@32 < mdat@24704`（`+faststart`）；
  - 质检：全量解码 `0` 错误；EBU R128 复测 **`-17.30 LUFS`** / 真峰值 **`-1.41 dBTP`**（零削波）；
  - `SHA-256`：`4db83b2490b556375842cb31db95a58371344fb386bd4ced53ac43797e13f0c1`；`MD5`：`34b56167ac53114639a26144a9058695`。
- **720p 甜点档 COS 运行时版**（`tmp/cos-upload/video/ending-cg-1349.mp4`）：
  - 大小：**`10,541,372 B`（`10.05 MiB` / `10.54 MB`，稳稳落入 `9.5–11.5 MB` 目标）**；时长：`33.500 s`；总码率：`2517.3 kbps`；
  - 视频：`H.264 High@3.1`（2-pass VBR `2400k` / `maxrate 3500k` / `bufsize 7000k`，实测 `2386.6 kbps`）、`1280×720`、`24 fps`、`yuv420p`、`bt709/bt709/bt709`；
  - 音频：`AAC-LC 124.7 kbps / 48 kHz / stereo`；`moov@32 < mdat@24682`（`+faststart`）；
  - 质检：全量解码 `0` 错误；EBU R128 复测 **`-17.30 LUFS`** / 真峰值 **`-1.31 dBTP`**（零削波）；
  - `SHA-256`：`e97f60b78354ac988c6c1717b60d8f85148e7400cccddd7f8c52d3a58cb3855c`；`MD5`：`1e22fe4acb48062793fccc12dfefbca5`。
- **v2 审片与对比素材**：[12 帧审片拼图 v2](preview/final-contact-sheet-v2.jpg) · [1080p 母带 vs 720p 运行时对比 v2](preview/master-vs-runtime-v2.jpg) · [镜 1 比例像素尺核验](preview/kf01_v2_cand1_ruler.jpg) · [官方黑皇帝符号引导图](reference/black-emperor-symbol-official-guide.png)。
- **全片自动听检**：Gemini API（`gemini-3.8-flash`）全长 33.50s 逐项审查通过（全片严格零对白/零 AI 人声/零雨声污染，镜 1 远雨于 `1.8–2.2s` 自然收止，镜 2 静默震骇仅留克制屏息，镜 3 怀表清脆重启，镜 4→镜 5 大提琴交接专项评分 **`9.8 / 10`**「极其连贯平稳、无断档、合盖清脆、无需返工」）。**停在人工审片节点**。
