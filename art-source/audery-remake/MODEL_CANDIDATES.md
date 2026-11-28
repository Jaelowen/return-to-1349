# 头部、眼睛和发型的复用候选与第二阶段实际选用结论

| 优先级、来源与第二阶段结论 | 可取用的部分 | 实际选用、修改与集成结果 |
|---|---|---|
| **已采用** · 已有 3D Scan Store 头扫 | `Head.obj`（12,410 面）、`Realtime Eyeball Left/Right.obj`、`Eye Wet.obj`、`Face_Albedo/Normal/Roughness.jpg`、`Eyes_Balls_Diffuse/Normals.jpg` | 直接作为新头部与眼部底模。按瞳距对齐底版骨架后塑形为更圆润柔和的鹅蛋脸与饱满脸腮，闭合原扫描 2.6 mm 唇缝并修成小巧微笑唇形；放弃易起灰雾的独立半透明 `Lens` 网格，改在眼球材质直接启用 `Coat Weight=0.90` 获取锐利眼神光。[规格](https://www.3dscanstore.com/blog/Free-3D-Head-Model) |
| **已采用（嘴唇同拓扑嫁接）** · 3D Scan Store Free Base Mesh | `Base+Meshes.zip` 中 `Female Average Head.obj`（12,466 顶点 / 12,410 四边形 / 12,608 UV） | 实测与 `Head.obj` 拓扑及 UV 100% 逐点一致（`max_uv_diff = 0.0`），原生嘴唇已自然闭合且唇峰/下唇结构清晰。在口周 208 顶点锚环对齐后无损嫁接至 `Head.obj` 并施加平滑颧大肌微笑塑形，彻底消除原强行闭合 2.6 mm 唇缝导致的内陷与塌陷。[官方发布页](https://www.3dscanstore.com/blog/Free-Base-Mesh) |
| **曲线提取后降面重建** · 同包眉毛和睫毛 | `Lashes.obj`（36,195 面）、`Brows.obj`（87,922 面） | 原高模面数过高不适合移动端；第二阶段从 `Lashes.obj` 自动提取精确上下睑睫毛根曲线并贴合塑形后眼睑，重建为 792 三角面卷翘上下睫毛与 180 三角面羽化金棕眉毛发片，兼顾近景细节与低面预算。 |
| **比例对照未并网** · 已有 Digital Reality Lab | `subdiv1.obj`、`subdiv5.obj` | 仅作颈肩与锁骨比例参照，未合并网格或贴图。[来源](https://www.digitalrealitylab.com/sample-model/) |
| **已采用（集成底版）** · 持伞行走版 | `../audrey-walk-variants/audrey-walk-variants.blend` | 完整沿用身体、衣裙、持伞、200 骨骨架 `AudreyHall_Rig` 与 `Idle`、`Walk_Lift`、`Walk_Outward`、`Walk_Swing` 四段动作；移除旧头/旧发/旧眼，拆分保留白玫瑰丝带头饰、后脑珍珠发饰与翡翠耳坠并对齐至新头型与编发。[原工程说明](../audrey-walk-variants/README.md) |
| **结构参照未直接导出** · Daniel Bystedt 发型工程 | `hair_nodes-female_hair_styles.blend` | 程序化 Hair Curves 展开后远超微信小程序移动端面数上限；第二阶段借鉴其分缝与层次组织思路，改用程序化低面发片（`Audrey_Hair_Cards`，17,308 三角面，`MASK` 裁切）+ 实心三股交织 3D 编发（`Audrey_Hair_Braids`，3,240 三角面）+ 退缩头皮帽（4,720 三角面）完整重建，总面数低于原模型。[工程发布入口](https://www.blender.org/download/demo/geometry-nodes/hair_nodes-female_hair_styles.blend/) |
| **已采用** · MakeHuman System Assets | `green_eye.png`（1024² 双眼图集） | 提取碧绿径向虹膜纹理并合成至头扫 `Eyes_Balls_Diffuse.jpg` UV 空间，强化深松绿外环与深黑瞳孔、上睑环境遮蔽，建立独立材质 `Audrey_Eye_Emerald_Iris`，在棚拍与雨街伞下均保持清透深邃。[贴图与署名](https://opengameart.org/content/makehuman-system-assets-eyes) |
| **结构参照** · Missy Sue 半挽编发教程 | `looped-half-up-crown-braid.png` | 用于确定左右编发在后脑交汇的高度、交叉层次及下方保留披发厚度。[原教程](https://missysue.com/2014/11/looped-half-up-crown-braid/) |
| **评估后弃用** · CT Reed / continuumreed | `beatricehair.fbx`（Curly Hair 1，39,250 三角面，未绑定） | 第二阶段在服务器四角度实拍渲染验证：该模型为紧密 3B/3C 螺旋小卷发（偏蓬松非洲卷），与奥黛丽柔和的维多利亚金色大波浪轮廓差距较大，故未采用。[验证记录](validation/beatrice-hair.json) · [配布页](https://sketchfab.com/3d-models/curly-hair-1-beatrice-character-hair-free-89ed2c07a0d9418d9d6b231bedf2772a) |
| **未采购（不需要）** · josephpalma111 | Game Ready 3d hair – half up half down | 已有自建程序化发片与实心三股编发完整满足近景与移动端面数要求，未购买。[配布页](https://www.cgtrader.com/3d-models/character/woman/game-ready-3d-hair-half-up-half-down-hairstyle) |
| **仅展示（已结束）** · TDA 改式 MMD | 仅展示视频，无模型文件入口 | 未找到可核验模型文件，保持终止状态。[展示页](https://www.bilibili.com/video/BV1EWJuz4EBJ/) |
