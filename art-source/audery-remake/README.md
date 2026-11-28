# 奥黛丽·霍尔头部与金发重制（第二阶段交付）

独立于现行漫游资产 `../audrey-walk-variants/` 的可编辑头部与金发重制工程。面向《重返 1349》开场与结尾近景，基于本地已盘点的 3D Scan Store 头扫、MakeHuman 绿色虹膜贴图与原持伞行走底版完成重塑、材质调和、半挽长卷金发重建、权重接合与独立 GLB 导出。原漫游工程与生产配置均未改动。

## 交付清单

- `audrey-remake.blend`：可编辑 Blender 4.5.16 LTS 工程副本（已内嵌全部贴图，默认 `Idle` 帧 0，保留全部 200 骨骼与 4 段动作），`41,595,331` 字节（`39.67 MiB`），SHA-256：`56530e5b4f9f724487eb4ba328d6a7a5783f0c0639e2796425d7d12fda01ed2f`。
- `audrey-remake.glb`：独立自包含 glTF 2.0 二进制模型，`19,308,396` 字节（`18.41 MiB`），SHA-256：`b5257d1230c6f25aeef70980f10f165553fdd49d0694566693e1b80f9e8d5348`。14 个导出网格（139,270 三角面，略低于原版约 14.3 万面）、26 个材质、18 张内嵌贴图、0 外部 URI、1 副骨架（200 关节）、4 段动画（`Idle`、`Walk_Lift`、`Walk_Outward`、`Walk_Swing`）。
- `textures/`：12 张重制用 PBR 贴图（面部 2K Albedo/Normal/Roughness、碧绿虹膜 1K Albedo/Normal、羽化眉睫 RGBA、金色发片 1K RGBA/Normal、头皮与编发纤维贴图）。
- `previews/before-after-comparison.jpg`：旧版底版与重制版同机位正脸、四分之三、纯侧脸、正背面四角度对照。
- `previews/remake-turnaround-closeup.jpg`：重制版面部特写（同拓扑微笑嘴唇与碧绿虹膜）及四视图总览。
- `previews/lip-closeup.png`：嘴唇微距特写（同拓扑 `Female Average Head.obj` 闭合唇形嫁接 + 微笑塑形 + 真实唇纹法线/缎面粗糙度）。
- `previews/animation-check-4actions.jpg`：由导出成品 `audrey-remake.glb` 全新回导渲染的 `Idle`、`Walk_Swing`、`Walk_Lift`、`Walk_Outward` 及背侧动作核验图。
- `previews/rain-street-under-umbrella-3q.png`：手机横屏构图（16:9，1280×720）下的贝克兰德雨街伞下四分之三近景（直接导入真实 `backlund-street.glb` 与 `audrey-remake.glb` 渲染）。
- `validation/glb-roundtrip.json`：Blender 4.5.16 LTS 全新回导 `audrey-remake.glb` 的网格、材质、贴图、骨架与四段动作 0–48 帧有限性检查记录。
- `scripts/`：完整可复现脚本（`build_face_albedo.py`、`build_audrey.py`、`render_rain_street_and_anims.py`、`compose_previews.py`）。
- `ASSET_SOURCES.md` 与 `MODEL_CANDIDATES.md`：更新后的完整素材来源与实际选用结论。

## 实际复用与修改说明

| 部位 | 实际复用来源 | 修改内容 |
|---|---|---|
| 头部与微笑嘴唇 | `3D_ScanStore_Free+Head/OBJ/Head.obj`（12,410 面） + 3D Scan Store 同拓扑 `Female Average Head.obj`（`Base+Meshes.zip`，同为 12,466 顶点 / 12,410 四边形 / 12,608 UV，`max_uv_diff = 0.0`） | 对齐原底版 `eye.L`/`eye.R` 瞳距；在口周 208 顶点锚环上做等比对齐（`scale = 0.96365`）并按 UV 环 + 3D 前口区门控将 `Female Average Head.obj` 原生闭合嘴唇与口腔内壁无损嫁接至 `Head.obj`；在此基础上施加 `-7.5%` 适度精致收幅、保留饱满唇峰与下唇枕，并施加平滑同步的颧大肌淡笑嘴角上扬与牙弓向后包络；下颈口与原身体锁骨边界顺滑贴合。 |
| 眼球与眼湿线 | `Realtime Eyeball Left/Right.obj`、`Eye Wet.obj` | 眼球放大 5% 增强神采；直接在眼球材质施加高光清漆（`Coat Weight=0.90`）替代易起雾的独立半透明角膜片，确保纯黑瞳孔与锐利眼神光。 |
| 面部与眼部贴图 | `Face_Albedo/Normal/Roughness.jpg`、`Eyes_Balls_Diffuse/Normals.jpg` + MakeHuman `green_eye.png` | 2K 面部 Albedo 保留原扫描精确 UV 唇环（上唇 `py=1044..1080`、真实闭合唇缝 `py=1080`、下唇 `py=1080..1116`）的真实纵向唇纹高频细节与有机唇峰轮廓，调色为贵族玫瑰花瓣粉并淡化嘴角暗影；`audrey_face_normal.jpg` 脸颊柔化 45%、唇部保留 88% 真实唇纹法线（材质强度 0.72）；`audrey_face_roughness.jpg` 唇部设为缎面光泽 `0.26–0.31`、皮肤 `0.42–0.56`；MakeHuman 碧绿虹膜合成至头扫眼球 UV。 |
| 睫毛与眉毛 | 借 `Lashes.obj`（36,195 面）提取精确上下睑根曲线，重建低面发片 | 由原高模 12.4 万面眉睫降面为 792 三角面卷翘上下睫毛与 180 三角面羽化金棕眉毛，适配移动端近景与性能。 |
| 金色半挽长卷发与编发 | 参考《愚者》下午茶/3D 实机四视图与 Missy Sue 编发背面，程序化重建移动端发片与三股实心编发 | 退缩式金色头皮底帽 + 蓬松头顶/后脑过渡层（无黑缝）+ 饱满中分八字刘海与额前碎发（填补额中空隙）+ 双侧 7 层鬓边波浪卷 + 后脑三层维多利亚 S 弯披肩长发（`smoothstep` 平滑让出肩袖，零穿模）+ 两侧绕向后脑交汇的真实三股交织 3D 编发（实体金色纤维贴图，外向法线，零暗端）。发片采用 `alphaMode: MASK`（`CLIP`, cutoff `0.25`）避免 Three.js 移动端半透明排序闪烁。 |
| 身体、衣裙、伞、头饰、骨架与动画 | `../audrey-walk-variants/audrey-walk-variants.blend` | 完整保留身体衣裙、持伞、`AudreyHall_Rig`（200 骨）与 `Idle`、`Walk_Swing`、`Walk_Lift`、`Walk_Outward` 四段 0–48 帧动画；原白玫瑰绿丝带头饰、后脑珍珠发饰与翡翠耳坠独立拆分并精准对齐到新头型、新编发与新耳垂；静态脸、眼、眉睫、编发与头饰权重 1.0 绑定至 `head`，颈部按 `spine01 → neck01 → neck02 → neck03 → head` 平滑过渡，长发中下段按 `head → neck02 → spine01` 柔和过渡。 |

未直接采用的候选说明：
- `beatricehair.fbx`：实测渲染为紧密 3B/3C 螺旋小卷（39,250 三角面且无绑定），与奥黛丽柔和维多利亚大波浪风格不符，未采用。
- `hair_nodes-female_hair_styles.blend`：程序化 Blender Hair Curves 展开面数过高，不适合微信小程序移动端 GLB；仅借鉴其分缝与卷束结构思路。

## 可复现命令

以下步骤在连接至 Ubuntu 建模服务器（Blender 4.5.16 LTS，`wechat-blender`）及本机 Python 虚拟环境（`tmp/sky-fog/venv/bin/python`）中执行并核验：

```bash
# 1. 生成 2K 面部 Albedo（本机，依赖 Pillow + NumPy）
tmp/sky-fog/venv/bin/python art-source/audery-remake/scripts/build_face_albedo.py \
  art-source/audery-remake/3D_ScanStore_Free+Head/Textures/JPG/Face/Face_Albedo.jpg \
  art-source/audery-remake/textures/audrey_face_albedo.jpg

# 2. 远端 Blender 4.5.16 LTS 构建 .blend、导出 .glb、渲染棚拍五视图并执行 GLB 回导验证
wechat-blender -b --factory-startup --python-exit-code 1 \
  --python art-source/audery-remake/scripts/build_audrey.py -- \
  <work_dir> <inputs_dir> art-source/audery-remake/textures

# 3. 远端由导出成品 audrey-remake.glb 渲染四段动作核验图与贝克兰德雨街伞下 16:9 近景
wechat-blender -b --factory-startup --python-exit-code 1 \
  --python art-source/audery-remake/scripts/render_rain_street_and_anims.py -- \
  <work_dir> <inputs_dir>

# 4. 本机拼合四视图前后对照、近景总览与四动作核验图
tmp/sky-fog/venv/bin/python art-source/audery-remake/scripts/compose_previews.py \
  <work_dir> art-source/audery-remake/previews
```

## 已验证与未验证边界

- **已实测验证**：
  - Blender 4.5.16 LTS 完整打包 `.blend` 与导出独立 `.glb`（零外部 URI）；
  - 全新空场景回导 `audrey-remake.glb`：14 个导出网格（139,270 三角面；另含 Blender 骨架导入器默认生成的 80 面骨骼显示体 `Icosphere`）、26 个材质、18 张内嵌图像、200 骨骼、4 段动画 0–48 帧所有采样帧变形顶点 100% 有限；
  - 人工逐张核验棚拍正脸/四分之三/侧脸/背面/特写、前后同机位对照、四段动画（无头颈撕裂、无发束穿肩、无头饰错位、无伞面遮脸）及真实 `backlund-street.glb` 下的手机横屏雨街伞下四分之三近景。
- **未验证（留待接入阶段）**：
  - Three.js r172 微信小程序模拟器与 iOS/Android 真机渲染表现（`KHR_materials_clearcoat` / `KHR_materials_sheen` / `MASK` 发片在微信 WebGL 下的实机观感、FPS、显存与包体/COS 分发）。
  - 本次交付仅限 `art-source/audery-remake/` 独立本地资产，未修改小程序生产入口、未上传 COS、未发布小程序、未推送远端仓库。
