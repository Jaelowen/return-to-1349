# 奥黛丽·霍尔头部与金发 · 资产来源与选用清单

**第一阶段材料盘点与第二阶段正式重制均已完成。** 实际成品见 [README.md](README.md)、[audrey-remake.blend](audrey-remake.blend) 与 [audrey-remake.glb](audrey-remake.glb)。优先以《愚者》下午茶版与 3D 游戏实机近景确定人物识别度与温和淡笑比例，按用户反馈微调为更圆润柔和的脸型、饱满脸腮与小巧红润唇形，并用原著约束金色长发与碧绿深邃眼色。

[同机位前后对照](previews/before-after-comparison.jpg) · [近景与四视图总览](previews/remake-turnaround-closeup.jpg) · [四动作回导核验](previews/animation-check-4actions.jpg) · [雨街伞下 16:9 近景](previews/rain-street-under-umbrella-3q.png) · [同版正侧背参考](previews/game-turnaround.jpg) · [原著与改编的区分](reference/lore/appearance.md) · [网格、材质与复用结论](MODEL_CANDIDATES.md) · [GLB 回导验证](validation/glb-roundtrip.json) · [逐项下载记录](reference/fetch-log.json)

## 一、已有

| 文件 | 实际核对与用途 |
|---|---|
| [3D Scan Store 头部（精简版）](3D_ScanStore_Free+Head/) | 已按方案 B 精简为脚本所需的 5 个 OBJ（`Head`、`Realtime Eyeball Left/Right`、`Eye Wet`、`Lashes`）与 5 张 JPG（`Face_Albedo/Normal/Roughness`、`Eyes_Balls_Diffuse/Normals`），共 137 MB；未用到的 ZTL/TGA/PSD/TIFF/FBX/Marmoset 已清理，需原全量包可由作者发布页重新下载。[原场景缩略图](previews/head-author-thumbnail.png) · [作者发布页](https://www.3dscanstore.com/blog/Free-3D-Head-Model) |
| Digital Reality Lab 全身扫描（已清理） | 仅用于第一阶段头颈肩比例目视对照，未并网或引用；`Full-Body-A-Pose-Sample-02/`（1.0 GB）已删除，原来源保留备查。[作者发布页](https://www.digitalrealitylab.com/sample-model/) |
| [下午茶截图一](截屏2026-11-23%2023.42.53.png) · [截图二](截屏2026-11-23%2023.43.06.png) | 两张 PNG 均已解码，2816 × 1762。一张是坐姿睁眼近景，一张带右侧闭眼人像。与官方 00:15 和 00:17 附近的构图对应；原截图精确帧号未知。[游戏发布页](https://www.taptap.cn/moment/832301057827670050) |
| [《螺旋圆舞曲》联动原有图](../adurey-hall/audrey-crossover.jpg) | 已解码，1194 × 969。立绘左侧有同角色多种表情，可比较柔和眉眼与闭口线。开发与运营团队／广州天梯；沿用原文件。[联动发布帖](https://www.taptap.cn/moment/18301913682412213) · [对应规格原图入口](https://img2-tc.tapimg.com/bbcode/images/086a18fe31298d5bd61b854675243b84.jpg) |
| [持伞行走工程](../audrey-walk-variants/audrey-walk-variants.blend) · [漫游 GLB](../audrey-walk-variants/audrey-walk-variants.glb) | SHA-256 前缀与漫游代码中的版本 6153975afb69f4da 一致。实读 2 个网格、200 个关节及 Idle、Walk_Lift、Walk_Outward、Walk_Swing。身体、裙、伞与动作作为集成底版。[角色原署名](../adurey-hall/SOURCES.md) · [伞的来源](../audrey-umbrella/SOURCES.md) |
| [Beatrice 卷发（用户补充）](reference/models/curly-hair-1-beatrice-character-hair-free/) | 原始 ZIP 与内层 ZIP 校验通过，解压后的资源与包内逐项一致。FBX 7400 含两个带 UV 的网格，合计 39,250 三角面，无骨骼绑定；四张 2048² 主贴图已解码，FBX 引用的六张图像均在。原作者说明保存在 source 子目录。[网格与贴图检查](validation/beatrice-hair.json) · [CT Reed 配布页](https://sketchfab.com/3d-models/curly-hair-1-beatrice-character-hair-free-89ed2c07a0d9418d9d6b231bedf2772a) |

## 二、本轮下载

| 已落盘材料 | 来源与具体用途 |
|---|---|
| 《愚者》[下午茶主图](reference/official/game-card-1.png)、[长图鉴](reference/official/game-card-2.png)、[横版角色立绘](reference/official/game-card-3.png)、[竖版角色立绘](reference/official/game-card-4.png) | 诡秘之主：愚者官方。依次为 3840 × 2160、2160 × 6224、3840 × 2160、1080 × 1920。看额前分束、面颊两侧鬓卷、头饰、长发下沿与裙肩的关系。Bangumi 上同构图的低清 JPG 已合并登记，保留官方 PNG。[图鉴发布页](https://www.taptap.cn/moment/832308710079466430) |
| [下午茶视频画面及原分辨率取帧](reference/official/tea/) | 同一官号的公开播放器，1920 × 1080。00:15 坐姿淡笑，00:17 双人像构图中的侧脸。另有櫻翎字幕转载，其说明标出来源短链；实际取帧使用官方 TapTap 版本。[官方原帖](https://www.taptap.cn/moment/832301057827670050) · [字幕版](https://www.youtube.com/watch?v=yHQ-C8WugeI) |
| [《诡秘之主》3D 游戏视频与参考帧](reference/official/game-3d/) | 游戏发布角色 PV，TapTap 二呆转载的本地版本为 2560 × 1440。01:05.5 是正视闭口、上眼睑放松的近景，01:34 转向一侧，能比较脸颊、鼻尖与鬓发的遮挡。另从 iosefka 的测试版录像播放器读取 5 张 3840 × 2160 原帧：02:10.0 正面、02:10.85 四分之三、02:11.4 向侧面过渡、02:12.2 侧面、02:15.0 正背面。后脑两股发束向内汇合，饰链从中央垂下，下层金发独立披散。取帧按各自播放器计时。[同版头肩裁切对照](previews/game-turnaround.jpg)[游戏发布页](https://www.bilibili.com/video/BV1yQnszjED4/) · [取帧版](https://www.taptap.cn/moment/721317329111092259) · [实机录像](https://www.youtube.com/watch?v=pvYqECFYYOY&t=131s) |
| [动画人物档案](reference/donghua/Audrey_Hall_Character_File.jpg) · [动画分镜与取帧](reference/donghua/) | 人物档案 2841 × 4223，图带腾讯视频标识，取自旧图库 CDN。动画 PV 由诡秘之主官方发布；本机访问 B 站返回 412，逐秒分镜取自 Chinese Animation 中国动画的转载。00:07 是眼睛与额发，00:15 是侧后转头。分镜单格 422 × 180，仅供轮廓参考。[人物档案文件页](https://lordofmysteries.wiki.gg/wiki/File:Audrey_Hall_Character_File.jpg) · [官方 PV](https://www.bilibili.com/video/BV1LnT4zuE9E/) · [取帧版](https://www.youtube.com/watch?v=sk4XNRcswck) |
| [起点人设转载](reference/official/73105_S517E.jpg)、[起点 2021 角色卡](reference/official/Qidian-SSR-Maiden.jpg)、[《愚者》单人立绘转载](reference/official/73105_i67E3.jpg) | 前者为 Bangumi 标注的起点人设，画师未核实；2021 角色卡的图库署名为叁乔居。分别用于对照长发与衣裙轮廓、自然笑容和发束展开。保留转载来源层级。[起点人设索引](https://bgm.tv/character/73105/photo/23080) · [角色卡文件页](https://lordofmysteries.wiki.gg/wiki/File:Qidian-SSR-Maiden.jpg) · [《愚者》立绘索引](https://bgm.tv/character/73105/photo/22965) |
| [Female Hair Styles](reference/models/hair_nodes-female_hair_styles.blend) | Daniel Bystedt；包内附 CC BY-SA 署名与 19 个文本数据块。读到 9 个网格、8 个 Hair Curves 数据块和 3 个图像数据块，还从内嵌数据解码出一张 512² PNG。取长发、编发和卷束的构造方法。[官方工程入口](https://www.blender.org/download/demo/geometry-nodes/hair_nodes-female_hair_styles.blend/) |
| [绿色眼睛贴图](reference/models/green_eye.png) | MakeHuman System Assets，OpenGameArt 整理者 hardboileduser。1024 × 1024，含双眼与巩膜；适合重新映射到头扫眼球后建立独立虹膜材质。[文件发布页](https://opengameart.org/content/makehuman-system-assets-eyes) |
| [3D Scan Store 同拓扑标准基体](reference/models/3dscanstore-base-meshes/) | 免登录官方下载 `Base+Meshes.zip`（2,620,006 B，SHA-256 `e275a96ffe64baa0b1ec56bc46508c09e3070e7d80a1cb3719df41aba98c9c36`），CRC 校验通过。实测 `Female Average Head.obj` 与 `Head.obj` 完全同拓扑、同 UV（12,466 顶点、12,410 四边形、12,608 UV，`max_uv_diff = 0.0`），用于无损嫁接闭合女性嘴唇并塑造平静微笑。[官方发布页](https://www.3dscanstore.com/blog/Free-Base-Mesh) · [直链](https://samplescan.s3-us-west-2.amazonaws.com/Base+Meshes.zip) |
| [真人半挽编发背面](reference/models/looped-half-up-crown-braid.png) | Missy Sue，650 × 2329。看左右编发在后脑汇合的高度、上层压住下层的位置和保留下垂的发量。作为结构参照，不能据此认定奥黛丽采用相同结法。[原教程](https://missysue.com/2014/11/looped-half-up-crown-braid/) |

## 三、需要手动领取的可选文件

**必需手动下载项为零。** 尚余一套半挽发片，可在想直接试装时领取，保存原包和 README 即可。

| 入口 | 应点的按钮或文件 | 当前获取情况 | 建议保存目录 | 影响开工 |
|---|---|---|---|---|
| [josephpalma111 · 半挽长发发片](https://www.cgtrader.com/3d-models/character/woman/game-ready-3d-hair-half-up-half-down-hairstyle) | 若已购买或决定购买，从订单下载 **BLEND 或 FBX** 与 **TEXTURES** 两部分 | 商品页注明购后下载；本轮未购买。适合直接试装半挽发髻和下垂发层 | `reference/models/half-up-hair-cards/` | 否，已有编发、长发工程和真人背面 |

MMD 奥黛丽线索为**仅展示，未找到模型文件**，不需要手工追索。初搜还见到 CG StudioX 的长卷与编髻展示，部位较通用，已在机器清单登记。[奥黛丽 MMD 展示与借物表](https://www.bilibili.com/video/BV1EWJuz4EBJ/) · [长卷](https://sketchfab.com/3d-models/female-hair-cards-style-10-long-curly-c1adc33293cd4e5aa5795e351b964bcf) · [编髻](https://sketchfab.com/3d-models/female-hair-cards-style-6-braids-bun-041b7bdec15f4e64870bd671851cdb8a)

## 核验范围

- **第一阶段输入核验**：[OBJ 顶点、面与 UV](validation/obj-meshes.json) · [BLEND 数据块](validation/blend-blocks.json) · [扫描贴图与解码尺寸](validation/scan-textures.json) · [发型内嵌图像](validation/hair-textures.json) · [漫游 GLB](validation/roam-glb.json) · [参考图片解码](validation/image-check.json) · [Beatrice 卷发核验](validation/beatrice-hair.json)。
- **第二阶段成品核验**：[独立 GLB 回导验证](validation/glb-roundtrip.json)（Blender 4.5.16 LTS 全新回导 14 个导出网格、139,270 三角面、26 材质、18 张内嵌图、200 骨骼、4 动作 0–48 帧全部有限）；人工逐图检查前后对照、近景表情、四段动画接合及 `backlund-street.glb` 雨街伞下 16:9 近景。未补充新的外部下载；真机 Three.js 渲染与性能留待接入阶段验证。
