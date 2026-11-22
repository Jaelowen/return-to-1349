# 圣赛缪尔教堂候选 3D 素材比较与选型说明

本文件记录阶段 2 中对公开教堂 GLB/3D 素材的检索、下载校验、Blender 4.5.16 LTS 实测拆解结果及最终选型方案。

---

## 1. 候选素材横向对比

| 候选名称与来源 | 许可协议 | 下载与获取状态 | 几何与结构规格（实测/API） | 优缺点与适用性评估 |
| --- | --- | --- | --- | --- |
| **1. 3DAssets.dev — Vampire Crypt and Gothic Cathedral**（127 件模块化套件，含已下载 **42** 个 GLB） | **CC0 1.0 Universal** | **全部直接下载成功**（`reference/models/3dassets-gothic-cathedral/`，总计 42 个 GLB，Blender 4.5.16 全部成功导入并检查） | `KHR_mesh_quantization` + `EXT_texture_webp`（256×256 贴图）；组合示例 `23058` 仅 21,136 tris / 517 KB；建筑模块按 4 m 模数网格设计；单组件 60 ~ 8,204 tris | **最优主选**。天然提供双钟楼基座/钟声层/女廊/尖顶、西立面玫瑰窗墙、4 m 中殿/侧廊/盲拱壁、肋架拱顶、五边形圣坛、长椅、告解室、讲道坛、烛台与带独立铰链的 `portal-door`；极轻量适合微信小程序。需整体按 `1.25×` 缩放建筑以适配 1.6 m 第三人称视角与 4.2 m 相机臂，重做门扇动画对称性，剔除尖塔/祭台/山墙上的金色十字架与吸血鬼题材道具，并改为纯黑石材。 |
| **2. Innerscene — Generic Gothic Cathedral** | CC0 1.0 | **本地已有**（`sources/cathedral.glb`，17,860,912 B，SHA-256 `d611e2c6...`） | 379k 级面数（整城旧版中占比大）；外墙与内部仅 `Dark interior` 封闭面，无分开的门扇铰链，无圣坛/长椅/祈祷厅可通行内饰 | **不作为主建筑**。此前仅用作十字路口西北角远景占位模型；没有可打开的独立大门和室内通行空间，且单体体积过大（17 MiB）。 |
| **3. Sketchfab — Gothic Cathedral / Gnemegorl** (`8b8f08c852e949ecba39ca0dd29448f0`) | CC Attribution | **未免登录下载**（API `download` 返回 `HTTP 401 Unauthorized`，需登录授权令牌） | API 统计：304,315 顶点 / 537,464 面 | 面数超过 53 万（对微信小包/移动端过重），且无法无鉴权直下，**不选用**。 |
| **4. Sketchfab — Low Poly Medieval Gothic Church** (`b5eaf6f238b1490a80c682ed238a7230`) | CC Attribution | **未免登录下载**（`HTTP 401 Unauthorized`） | API 统计：4,897 顶点 / 9,548 面 | 仅极简低模外观，无完整可探索内饰，需鉴权，**不选用**。 |
| **5. Sketchfab — Medieval Church / AnyRPG** (`c932bc5680854c8ea2f89d4556dce7f1`) | CC Attribution | **未免登录下载**（`HTTP 401 Unauthorized`） | API 统计：26,493 顶点 / 48,167 面 | 偏乡村小教堂体量且需鉴权下载，无法满足双钟楼大教堂外观与规模，**不选用**。 |
| **6. Sketchfab — Church / Tiago Lopes** (`867a847b67364484bf44912e1af190af`) | CC Attribution | **未免登录下载**（`HTTP 401 Unauthorized`） | API 统计：7,184 顶点 / 13,382 面 | 小型单一教堂且需鉴权下载，**不选用**。 |
| **7. Poly Haven API 公开扫描**（522 模型 / 871 材质） | CC0 1.0 | API 列表检索完成（`reference/models/polyhaven-candidates.json`） | 模型仅 11 个哥特标签家具（椅/桌/柜/雕像），无教堂建筑；材质有 69 项石砖/板岩/铺地（如 `castle_wall_slates`、`cobblestone_pavement`） | 无可用教堂建筑本体；如需更高分辨率暗黑石墙/广场地砖贴图，可在后续正式建模中按需复用或复用现有 `Bricks001` / `PavingStones001` 深色化版本。 |

---

## 2. 已下载 3DAssets 模块 Blender 实测关键发现

全部 42 个 GLB 均已于 Blender 4.5.16 LTS 无头逐一导入并输出结构报告 `validation/cathedral-modules-inspection.json`。核心技术发现如下：

1. **量化子节点变换特性（关键坑点已验证）**：
   - `3dassets.dev` 导出启用了 `KHR_mesh_quantization`，每个 GLB 根节点为 `EMPTY`，各子网格（`*_0`, `*_1`...）携带非单位的 `location` 与 `scale`。在 Blender 中拼装前**必须先执行 `transform_apply(location=True, rotation=True, scale=True)` 烘焙世界变换**，否则直接改写子网格坐标会导致子部件散架。
2. **标准模块实测尺寸（1.0× 原生米制，Blender X 东 / Y 北 / Z 上）**：
   - `22941-rose-window-wall.glb`：2,592 tris；`9.04 m × 1.92 m × 17.0 m`（含顶部十字）；中央尖拱门洞净宽 `3.0 m`，外立面朝 `-Y`。
   - `22950-bell-tower-base.glb` / `22947-bell-tower-stage.glb` / `22951-bell-tower-parapet.glb` / `22948-spire.glb`：
     - 塔体 `4.0 × 4.0 m`（带角隅石/女廊 `4.4 × 4.4 m`）；基座高 `4.06 m`、每层百叶钟声层高 `4.06 m`、镂空女廊高 `3.22 m`、尖顶高 `13.5 m`（总三角面适中，其中 `22951` 女廊 `8,204 tris` 若双塔复用需视面数预算适当减面或控总面数）。
   - `22938-nave-bay.glb` / `22935-nave-bay-blind.glb` / `22937-aisle-bay.glb`：
     - 标准 `4.0 m` 跨度（`22938` 高 `8.0 m`、`1,884 tris`；`22935` 盲拱壁无高亮彩窗、`1,524 tris`；`22937` 侧廊外墙高 `5.07 m`、`616 tris`）。
   - `22954-rib-vault-tile-nave.glb`（跨 `8.0 m` 中殿 × `4.0 m` 进深，1,824 tris）与 `22955-rib-vault-tile.glb`（`4.0 × 4.0 m` 侧廊肋拱，1,600 tris）。
   - `22942-apse.glb`：2,352 tris，开口朝 `-X`、跨度 `8.0 m`（外延 `10.21 m`）、深 `5.56 m`、高 `12.5 m`。
   - **室内家具（全部 CC0，已过滤十字架/墓穴棺材等无关件）**：
     - `22999-pew.glb`（132 tris，宽 `2.78 m`）、`23002-altar.glb`（276 tris，宽 `2.6 m`）、`23000-pulpit.glb`（524 tris）、`23004-confessional.glb`（420 tris，宽 `2.32 m`）、`23003-candelabra.glb`（634 tris）、`23013-iron-chandelier.glb`（1,652 tris）、`23005-lectern.glb`（252 tris）、`23014-choir-stall.glb`（452 tris）、`23015-kneeler.glb`（96 tris）、`23017-bell.glb`（504 tris）。
3. **基督教十字架拆解定位（必须剔除）**：
   - `22948-spire.glb`：`spire_2`（24 tris，`gold` 材质，`z ∈ [11.9, 13.5]`）为尖顶金色十字架，可按独立子对象或材质槽直接整块删除。
   - `22941-rose-window-wall.glb`：`rose-window-wall_3`（24 tris，`gold` 材质，`z ∈ [15.8, 17.0]`）为山墙顶部十字架，直接删除。
   - `22942-apse.glb`：`apse_3`（12 tris，`gold` 材质，`z ∈ [11.5, 12.5]`）为圣坛端屋脊十字架，直接删除。
   - `22943-transept-gable-wall.glb`：同样含 `gold` 材质顶十字架，若使用需删除。
   - `23002-altar.glb`：`altar_3`（180 tris，`gold` 材质，`z ∈ [0.40, 2.22]`）将祭坛前饰金边、两座烛台与中央立式金色十字架合并在了同一网格中；正式建模时需按连通分量/局部高度分离删除十字架部分，保留烛台与包边，或于圣坛正中改为黑夜教会黑暗圣徽。
4. **大门铰链与动画实测（关键发现）**：
   - `22956-portal-door.glb` 具备完整的门框（`portal-door_5` 门拱、`portal-door_4` 门楣浮雕）与左右两片分离的门扇父节点：
     - `door-leaf-west` 铰链中心位于 `[-1.5, 0, 0]`
     - `door-leaf-east` 铰链中心位于 `[+1.5, 0, 0]`
   - 但原 GLB 自带的 `open` / `close` 动画轨道存在**同号旋转问题**（`door-leaf-east` 与 `door-leaf-west` 绑定同一条 `rotation_quaternion` `[1,0,0,0] → [0.6428,0,0,-0.766]`），会导致两扇门同向顺时针旋转而非对称对开（`22957-portal-door-open.glb` 静态展示则正确地向 `-Y` 对称外开 80°）。
   - **修正方案**：在 Blender 正式建模阶段重命名为规范节点 **`Door_Left`** 与 **`Door_Right`**，保留左右门轴的真实铰链原点，分别制作左右对称对开的 `Door_Open` / `Door_Close` 动画（外开约 90°~95° 贴靠门框内侧，避免穿插门框），确保后续剧情和第三人称角色/相机可顺畅出入。

---

## 3. 最终选型与整合策略

1. **主体复用**：采用 **`3dassets.dev` — Vampire Crypt and Gothic Cathedral (CC0)** 建筑模块按 **`1.25×`** 缩放构建主体外壳与室内空间（使门洞净宽达 `3.75 m`、侧廊高 `6.25 m`、中殿柱廊通高 `10.0 m`、拱顶净高 `~14.2 m`，完全容纳 1.6 m 奥黛丽及 `4.2 m` 距离第三人称跟随相机），室内家具（长椅、告解室、祭坛、讲道坛、烛台）保持 **`1.0×`** 人体真实比例。
2. **外观与内饰重塑**：
   - 将原米白/浅灰石材（`bone`、`slate`）统一重调为符合原著的**纯黑煤烟蚀石（Soot-Black Granite / Limestone）**与深墨色屋顶石板、深胡桃木长椅，保留深色微纹理避免黑成死块。
   - **祈祷厅采光隔离**：入口内侧增加短进深门厅（Narthex），保留门厅高处少量暗彩玻璃窗；主祈祷厅侧壁改用盲拱或封暗窗体，将前方圣坛区（Apse）改建/封闭为厚实纯黑端墙，确保只有上方 **7 个实际几何透光孔洞**（`StarLight_01` ~ `StarLight_07`）与门前圣坛形成“黑暗中星辰透入”的纯净感。
   - **黑夜教会专属建模**：在 Blender 独立制作 **3D 黑暗圣徽**（黑底银星芒+半轮绯红之月）安放于圣坛核心位置，制作门前 **石板广场**、**4 级可行走入口台阶**、**门廊平台** 与独立精简碰撞体清单。
3. **产出独立模块化资产**：
   - 将旧占位教堂从 `art-source/Backlund/backlund.blend` 与 `backlund-street.glb` 中移除（同步为正北广场和教堂让出北端 2 组排屋与封路墙）。
   - 圣赛缪尔教堂作为独立 `.blend` 与独立 `saint-samuel-cathedral.glb` 交付并注册加载，避免将全城重新绑死成单个巨型不可维护文件。
