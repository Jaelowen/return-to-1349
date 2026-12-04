# Return to 1349 微信小游戏开发日志

> 本日志专门记录 `character-minigame/`（微信小游戏阶段，AppID：`wxfa59359e721da21f`）的开发、迁移、构建、包体审计与真机验证。  
> 此前微信小程序阶段的完整历史记录已封存于 `DEVELOPMENT_LOG.md`（对应已封存目录 `character-miniprogram/`），本日志与之严格区分。

---

## 2026-12-02T11:15:00+08:00 · 切换小游戏新标准：重写 `AGENTS.md`、启用独立开发日志并确立 Phase 1–4 迁移基线

### 1. 用户目标与完成的改动

- **切换背景**：原微信小程序审核被拒，项目正式全面转向**微信小游戏**形态；为避免后续会话与旧版微信小程序规范混淆，彻底清理 `AGENTS.md` 中的旧小程序标准，单开本日志 `MINIGAME_DEVELOPMENT_LOG.md`。
- **已完成的前置准备**：
  1. **小游戏账号与资质备案**：完成新小游戏账号基本信息设置（类目选定 `小游戏 → 休闲 → 益智`，不申请支付资质），并完成小游戏备案前置步骤；
  2. **小游戏头像制作**：从 `art-source/return-to-1349/logo-return-to-1349.png` 连通域独立提取字母 `R`（无 `e` 残留、去杂边、最小外接圆居中，最大半径占比 `0.789`），生成暗夜雾底版与透明底版（`512×512` / `144×144`）存于 `art-source/return-to-1349/avatar-r-*.png`，已在后台上传使用；
  3. **小游戏空工程验证**：新建 `character-minigame/`（含 `project.config.json`、`game.json`、`game.js`、`.gitignore`），配置 `compileType: "game"`、横屏 `deviceOrientation: "landscape"` 与小游戏 AppID `wxfa59359e721da21f`，用户已在微信开发者工具中完成导入验证；
  4. **规范与日志切换**：
     - 全面重写 `AGENTS.md`：移除旧版微信小程序、`weapp-vite`、WXML/WXSS/`app.json`、2 MB 分包流程与旧日志指向；确立微信小游戏标准（标准 Vite + `@minisheep/three-platform-adapter/wechat-game`、`three@0.172.0`、4 MB 主包标准、离屏 2D Canvas → Three.js `CanvasTexture` 正交 HUD + 全局触摸分发、`wx.createVideo` + `underGameView: true`、放弃小程序作品集导航页并重做真正游戏主标题 UI）；保留 SSH Mullvad 分流规则、Gemini API 本机工具、25 KB/s 网络速率保护与凭据安全边界；
     - 创建本文件 `MINIGAME_DEVELOPMENT_LOG.md` 作为小游戏阶段唯一活跃开发日志。

### 2. 依赖版本与当前状态

- `character-minigame/` 当前为空壳工程（尚未初始化 `package.json` 与 npm 依赖），目标锁定版本：`three@0.172.0`、`@types/three@0.172.0`、`@minisheep/three-platform-adapter@2.0.4`、`@minisheep/mini-program-polyfill-core@1.1.4`。
- 可复现校验命令（仓库根目录）：
  ```bash
  node -e "JSON.parse(require('fs').readFileSync('character-minigame/project.config.json','utf8')); JSON.parse(require('fs').readFileSync('character-minigame/game.json','utf8')); console.log('JSON OK')"
  node --check character-minigame/game.js
  ```

### 3. 实际检查结果

- `character-minigame/project.config.json`、`game.json` JSON 校验通过；`game.js` 语法检查通过。
- 用户已确认在微信开发者工具中成功导入并打开 `character-minigame/`（小游戏模式）。
- `AGENTS.md` 与 `MINIGAME_DEVELOPMENT_LOG.md` 已完成创建与口径统一。

### 4. 未验证边界与下一步（迁移路线图）

- **待确认/待执行**：
  - 确认新小游戏 AppID 已在后台 **开发管理 → 开发设置 → 服务器域名** 配置腾讯云 COS `downloadFile` 合法域名；（已经确认）
  - 确认新游戏主标题界面视觉风格（雾夜街景底图 vs 极简暗夜黑金风）；（不确定 新主标题界面后续讨论）
  - **Phase 1**：在 `character-minigame/` 搭建 Vite + TS + `@minisheep/three-platform-adapter/wechat-game` + `three@0.172.0` 构建链路，实测透明 WebGL2 画布基础渲染；
  - **Phase 2**：迁移 3D 漫步核心场景、碰撞、雾效、雨夜灯光、COS 缓存与音频系统；
  - **Phase 3**：实现小游戏 `wx.createVideo`（`underGameView: true`）OP / Ending 过场与静默预热；
  - **Phase 4**：实现全新游戏主标题界面、游戏内 HUD、圣坛交互与终章定格界面，并完成真机全闭环验收。


---

## 2026-12-02T18:52:30+08:00 · 生成纯中文「文」头像与配套「文珏游戏」透明 Logo，并完成小游戏备案纯中文图文整理

### 1. 用户目标与完成的改动

- **背景**：纯中文备案名已改为《文珏的独立游戏展示》，英文 `R` 头像未通过；需统一为规范简体中文视觉标识：小游戏头像采用单字「文」，游戏内所有原 `Return to 1349` Logo 位置后续统一替换为配套横版「文珏游戏」Logo。
- **新品牌资产产出（`art-source/return-to-1349/`）**：
  1. **单字「文」小游戏头像**（图像生成模型生成，暗夜墨绿微雾底 + 复古宋体香槟金「文」字 + 暗铜描边与柔光，居中留足圆角方形与正圆形安全边距）：
     - `art-source/return-to-1349/avatar-wen-1024.png`（`1024×1024`，760.7 KB，高清母版）
     - `art-source/return-to-1349/avatar-wen-512.png`（`512×512`，217.0 KB，推荐上传微信后台）
     - `art-source/return-to-1349/avatar-wen-144.png`（`144×144`，17.8 KB，精确建议尺寸）
  2. **配套横版「文珏游戏」透明底 Logo**（针对首轮 AI 生成稿中第 3 字「游」中间笔画粘连问题，采用与「文」头像完全同系列的 `Songti SC Bold` 规范简体 + 采样自 AI 原图的香槟金金属渐变与 `#291E15` 深铜描边渲染，确保四字笔画 100% 规范且字重完全统一）：
     - `art-source/return-to-1349/logo-wenjue-game.png`（`1456×345` RGBA 透明母版，244.2 KB）
     - `art-source/return-to-1349/logo-wenjue-game-hud.png`（`480×114` RGBA 游戏 HUD 轻量版，56.1 KB）
- **代码未改动**：本次仅产出候选品牌素材与效果预览，**未改动 `character-minigame/` 任何源码、静态资源或构建产物**（也未触碰已封存的 `character-miniprogram/` 与 `DEVELOPMENT_LOG.md`）。
- **临时备案包（`tmp/minigame-filing/`，非源码产物）**：整理纯简体中文备案文案 `备案文案汇总.txt` 与 24 张去重、去英文招牌/茶馆、无痕抹除旧 `Return to 1349` 角标的 PNG 截图（全部 `60 KB – 5 MB`）。

### 2. 依赖版本与可复现命令

- 未变更 npm 依赖，未修改小游戏源码与构建产物。

### 3. 实际检查结果

- 人工读图逐字核验「文」头像与「文珏游戏」四字笔画（含 `珏 = 王+玉`、`游 = 氵+方+𠂉子`、`戏 = 又+戈`），在浅色/深色背景及三维街景左上角 HUD 模拟图中均清晰锐利无白边。
- 24 张备案 PNG 已通过 SHA-256 去重与 `60 KB – 5 MB` 体积校验。

### 4. 未验证边界与下一步

- **未验证**：新「文」头像与「文珏游戏」Logo 均处于设计预览/待定阶段，尚未上传微信后台，也未替换进 `character-minigame/` 代码中。
- **下一步**：待用户审阅预览图并决定是否采用，确认后再决定是否上传头像或替换小游戏内 Logo。

---

## 2026-12-02 23:05 +08:00 — 小游戏新头像候选（OPCG 雾都穹顶纯画面裁剪）

### 1. 改动摘要

- **背景**：单字头像方案在微信后台审核再次未通过，改用开场 CG（`art-source/opening-cg/`）中无文字、无水印、无人物肖像的纯场景画面作为小游戏头像。
- **产出 3 套 `512×512`（及 `144×144`）正方形头像 PNG**（同时归档至 `art-source/return-to-1349/` 并拷贝 `512×512` 至 `tmp/minigame-filing/00-头像-贝克兰德OPCG/` 方便直接上传）：
  1. **推荐 · 中景对称煤气灯与双尖顶教堂**（取自 `raw-clips/shot04_take2.mp4` `t=2.5s` 无字幕源画面，居中裁剪 + 轻微锐化与对比度优化）：`avatar-backlund-opcg-1-midrise-512.png`（`240.6 KB`）；
  2. **备选 · 街景近景高灯柱**（取自 `return-to-1349-opening-master.mp4` `t=15.5s` 字幕淡入前 `1080p` 母版）：`avatar-backlund-opcg-2-street-512.png`（`276.4 KB`）；
  3. **备选 · 高对比浓雾剪影**（取自未压缩关键帧 `keyframes/kf04-backlund-smog.jpg`）：`avatar-backlund-opcg-3-smog-512.png`（`269.2 KB`）。
- **代码未改动**：未修改 `character-minigame/` 任何代码或构建产物。

### 2. 检查结果

- 人工读图核验全部 3 张 `512×512` 成品及圆形 / `64px` 缩略图预览：无字幕、无英文、无旧 Logo、无人物肖像，双尖顶哥特教堂轮廓与对称煤气灯在圆形裁剪与小尺寸下均清晰可辨。
- 尚未上传微信后台；待用户选定一张提交审核。

---

## 2026-12-02T23:32:51+08:00 · Phase 0：微信开发者工具 CLI 与小游戏空壳实屏基线验收通过

### 1. 用户目标与完成的改动

- **任务边界**：仅执行 **Phase 0**（核验微信开发者工具 CLI 可用性与小游戏空壳实屏渲染基线），按用户指令暂不进入 Phase 1–4；未触碰已封存的 `character-miniprogram/` 与 `DEVELOPMENT_LOG.md`，未安装/变更 npm 依赖，未执行上传/发布或 `git push`。
- **配置与 AppID 核对**：核对 `character-minigame/project.config.json` 与本机 `config.txt` 中的 `AppID(小游戏版本)` 完全一致（`wxfa59359e721da21f`），且 `compileType: "game"`、`setting.urlCheck: true`、`game.json` 为横屏 `deviceOrientation: "landscape"` + `showStatusBar: false`。
- **空壳渲染测试图案（`character-minigame/game.js`）**：将纯深色背景替换为高辨识度 2D 测试画布（深蓝夜色底 `#14213d`、金线边界框 `#fca311`、顶部四色校准块、居中橙圆与青菱形及 `Return to 1349 · Phase 0 OK` + 画布尺寸文字），以便通过真实模拟器截图肉眼确认非黑屏渲染。

### 2. 依赖版本、包体与可复现命令

- 依赖与包体：`character-minigame/` 仍为无依赖空壳（仅 `game.js` / `game.json` / `project.config.json`），尚未引入 `package.json` 或 `node_modules`。
- 工具链实测：`/Applications/wechatwebdevtools.app/Contents/MacOS/wechatide`（`wechatide-skill v0.3.11`，已授权客户端 `Codex`，登录态有效，基础库 `3.18.1`）。
- 可复现校验命令：
  ```bash
  node --check character-minigame/game.js
  wechatide -c Codex check_wechatide_status
  wechatide -c Codex open_project_window --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame
  wechatide -c Codex simulator_refresh --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame
  wechatide -c Codex simulator_screenshot --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame --wait 3 --path <output.jpg>
  wechatide -c Codex get_simulator_console --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame --command "grep -iE 'error|exception|fail|uncaught'"
  ```

### 3. 实际检查结果

- **语法与配置校验**：`node --check character-minigame/game.js` 与 `project.config.json`/`game.json` JSON 解析均通过；`git diff --check` 通过。
- **CLI 打开、刷新与运行时探针**：
  - `check_wechatide_status`：`loginExpired: false`，登录态正常；
  - `open_project_window`：成功打开小游戏窗口（`type: "newopen"`, `winId: "s0"`）；
  - `simulator_refresh`：`success: true`；
  - `automation_evaluate`：正常返回小游戏运行时信息（`platform: "devtools"`, `windowWidth: 923`, `windowHeight: 412`, `pixelRatio: 2.625`）；
  - `get_simulator_console`：控制台 0 未捕获红错（`grep -iE 'error|exception|fail|uncaught'` 返回空；仅含 `Wechat Lib:3.18.1` 信息与标准 HarmonyOS 兼容提示）。
- **真实模拟器截图人工读图验收**：截取横屏 `1280×571` 实屏图并人工读图确认——深蓝底色、完整四边金色边框、顶部红/绿/黄/蓝四色块、居中橙圆与青菱形、`Return to 1349 · Phase 0 OK` 与 `Canvas 923x412` 文字及右上角微信胶囊均清晰锐利可见，非黑屏、无裁剪异常。

### 4. 未验证边界与下一步

- **当前仅完成 Phase 0**，尚未验证 Vite + TypeScript + Three.js WebGL2 渲染链路、COS 远程资源下载、视频过场与真机表现。
- **下一步**：待用户确认后启动 **Phase 1**（搭建 `character-minigame/` 的 Vite + TS + `@minisheep/three-platform-adapter/wechat-game` + `three@0.172.0` 透明 WebGL2 基座并做实屏验收）。

---

## 2026-12-02T23:52:33+08:00 · Phase 1：Vite + TS + 透明 WebGL2 构建链路与粒子 / 光影 / GLB / 骨骼动画全能力实屏验收通过

### 1. 用户目标与完成的改动

- **任务边界**：仅执行 **Phase 1**（搭建 `character-minigame/` 的 Vite + TypeScript + `@minisheep/three-platform-adapter/wechat-game` + `three@0.172.0` 构建链路与透明 WebGL2 渲染基座，并专项实屏验证**粒子、实时光影与阴影、GLB 加载、骨骼动画播放**四项核心能力）；未改动已封存的 `character-miniprogram/` 与 `DEVELOPMENT_LOG.md`，未上传/发布小游戏，未执行 `git push`。
- **新建构建与类型配置（`character-minigame/`）**：
  - `.npmrc`：项目级配置 `@minisheep:registry=https://npm.minisheep.cn`（未修改全局 npm 配置）。
  - `package.json` & `package-lock.json`：初始化 npm 依赖与 `typecheck` / `dev` / `build` 脚本。
  - `tsconfig.json`、`tsconfig.node.json`、`src/vite-env.d.ts`：配置严格 TypeScript 与 GLSL / COS URL 编译常量声明。
  - `vite.config.ts`：接入标准 Vite 6 + `vite-plugin-glsl` + `@minisheep/three-platform-adapter/plugin`，单入口 `src/game.ts` 输出 `dist/game.js`（`format: 'cjs'`、`target: 'es2015'`、`inlineDynamicImports: true`），并自动将 `game.json` 与清理过根路径字段的 `project.config.json` 输出至 `dist/`。
  - 移除根目录临时空壳 `character-minigame/game.js`，保留根目录 `game.json` 与 `project.config.json` 作为源模板。
- **小游戏透明 WebGL2 渲染基座与四项能力验证场景**：
  - `src/helpers/three-setup.ts`：封装 `WebGLRenderer`，保留微信 `setRenderTarget` 后显式清深度缓冲修复。
  - `src/game.ts`：严格按顺序在最顶部导入 `@minisheep/mini-program-polyfill-core/wechat-polyfill` → `@minisheep/three-platform-adapter/wechat-game`，不绕过适配器调用首次 `wx.createCanvas()`。
  - `src/phase1-smoke.ts`：仅通过同步 `wechatGame.useCanvas()` 获取主屏 Canvas、`useFrame`、`recomputeSize`；创建 `alpha: true` WebGL2 渲染器（启动自检 `setClearColor(0x000000, 0)` 清屏无 GL 错后切回深蓝夜色底）；构建：
    1. **粒子系统**：240 个暖金色漂浮雾尘粒子（`THREE.Points` + `AdditiveBlending`）+ 200 个冷蓝色下落雨滴粒子；
    2. **实时光影与阴影**：`PCFSoftShadowMap`（`1024×1024`）+ `HemisphereLight` + 投影 `DirectionalLight` + 冷月背轮廓 `DirectionalLight` + 动态绕行暖色 `PointLight`（含灯珠），投射实时阴影至受影地面与金属参考柱；
    3. **GLB 加载**：通过 `wx.downloadFile` / `USER_DATA_PATH/assets/` 读取 19.3 MB `audrey-walk-variants.glb` 并交由 `three@0.172.0` 原生 `GLTFLoader.parseAsync` 解析，完整应用 29 `SkinnedMesh` `frustumCulled=false`、`Audrey_Golden_Hair_Cards` `MASK` 还原、眉睫单通道与 `Box3` 接地；
    4. **骨骼动画播放**：使用 `THREE.AnimationMixer` 循环播放 `Walk_Swing` 骨骼动画，逐帧更新并追踪骨骼世界坐标位移；同步记录 `useFrame` 前 10 帧入参以实证回调语义。

### 2. 依赖版本、安装理由与包体审计

- **精确安装结果（`npm ls --depth=0`）**：
  - 锁定运行依赖：
    - `three@0.172.0`（项目锁定 3D 引擎版本）
    - `@minisheep/three-platform-adapter@2.0.4`（项目锁定微信小游戏适配层与 Vite 插件）
    - `@minisheep/mini-program-polyfill-core@1.1.4`（项目锁定 Web API 兼容层）
  - 开发与构建依赖：
    - `@types/three@0.172.0`（匹配 `three@0.172.0` 类型定义）
    - `vite@6.4.6`（与既有工程实测一致的标准 Vite 构建器）
    - `typescript@5.7.3`（与既有工程一致的 TypeScript 编译器）
    - `vite-plugin-glsl@1.3.1`（后续 Phase 2 体积雾 / 天空盒 GLSL 着色器导入必需）
    - `minigame-api-typings@3.8.23`（微信小游戏 `wx.*` 官方 API 类型定义）
    - `@types/node@22.20.7`（`vite.config.ts` 中 `node:fs` / `node:path` / `process` 类型定义）
    - `@rollup/pluginutils@5.5.1`、`debug@4.4.3`（`@minisheep/three-platform-adapter@2.0.4/dist/plugin/plugin.mjs` 运行时直接 `import` 但上游包未写入 `dependencies` 的必需依赖）
- **单主包产物审计（`character-minigame/dist/`）**：
  - `dist/game.js`：`738,474 B`（`721.17 KB`）
  - `dist/game.json`：`65 B`
  - `dist/project.config.json`：`986 B`
  - **合计**：`739,525 B`（**`722.19 KB` ≤ `4096 KB` 主包上限**）；`dist/` 内 `.glb`/`.mp4`/`.mp3` 数量为 **`0`**。
- **可复现命令（`character-minigame/`）**：
  ```bash
  npm ci
  npm run typecheck
  npm run build
  wechatide -c Codex open_project_window --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist
  wechatide -c Codex simulator_refresh --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist
  wechatide -c Codex get_simulator_console --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist --command "grep -iE 'error|exception|fail|uncaught'"
  ```

### 3. 微信开发者工具宿主目录实测结论（重要基线）

在微信开发者工具 `2.02.2609240`（`compileType: "game"`，基础库 `3.18.1`）下对三种目录方案执行对照实测：
1. 根目录 `project.config.json` 配置 `minigameRoot: "dist/"` → 控制台报错：`game.js 未找到`；
2. 根目录 `project.config.json` 配置 `miniprogramRoot: "dist/"` → 控制台报错：`Error: module 'game.js' is not defined, require args is 'game.js'`；
3. **确立唯一无报错方案**：由 `vite build` 将 `game.js`、`game.json` 与清理根路径字段后的 `project.config.json` 一并输出至 `character-minigame/dist/`，**微信开发者工具直接打开 `character-minigame/dist/`** → **0 宿主报错、0 控制台红错**。

### 4. 实际检查结果

- **类型检查与构建**：`npm run typecheck`（`tsc --noEmit`）0 错误；`npm run build` 退出码 0（耗时 `672 ms`）；`git diff --check` 通过。
- **运行时指标（`phase1-report.json` 实测）**：
  - **WebGL2 与透明画布**：`isWebGL2: true`、`alpha: true`、`transparentClearCheckedOk: true`、`glError: 0`、`shaderErrors: []`、`programs: 23`、`calls: 39`、`triangles: 139,758`、`points: 440`；
  - **`useFrame` 入参语义实证**：前 6 帧采样 `[746.8, 1000, 1000, 999.9, 1000.2, 13000.5]`（后台未聚焦窗口触发 Chromium 1Hz 节流），明确证实传入为帧间隔 **`deltaMs`** 而非单调时间戳；
  - **粒子**：440 个粒子（240 金尘 + 200 雨滴）正常渲染，样本粒子位移 `0.2097 m → 0.2271 m` 持续运动；
  - **光影**：`shadowMapEnabled: true`，`shadowCastingLights: 1`，`shadowCastingMeshes: 34`，`shadowReceivingMeshes: 36`；
  - **GLB 加载**：`audrey-walk-variants.glb`（`19,308,396 B`）解析耗时 `744 ms`，完整还原 `totalMeshes: 33`、`skinnedMeshes: 29`、`materials: 26`、`bones: 200`、`hasUmbrella: true`、`groundOffsetY: -0.00085`；
  - **骨骼动画**：全部 4 条剪辑 `["Idle", "Walk_Lift", "Walk_Outward", "Walk_Swing"]` 加载成功，活跃剪辑 `Walk_Swing` 的 `mixerTime` 持续推进（`0.4000 → 0.4333`），追踪骨骼 `upperleg01L` 产生实测位移（`0.0195 → 0.0196 m`）；
  - **控制台**：错误过滤检索返回空，**0 未捕获红错**。
- **真实模拟器截图人工读图核验（多帧对比）**：
  - 逐张核验 `phase1-dist-1.jpg`、`phase1-dist-2.jpg` 与 `phase1-final.jpg`（均为 `1280×571` 实屏图）：奥黛丽持伞完整接地立于金环中央、金发与绿白蕾丝礼服材质无透穿闪烁、地面清晰呈现奥黛丽与金属柱的实时软阴影、绕行暖光源引起柱体明暗面与高光实时变化、金/蓝粒子在三维空间清晰分布并跨帧移动、姿态跨帧变化自然，无黑屏。

### 5. 未验证边界与下一步

- **未验证**：实体手机（iOS / Android）真机 WebGL2 阴影与蒙皮帧率、首次清空缓存后的冷下载速率、以及 Phase 2 完整街景/教堂/体积雾/音频与 Phase 3 `wx.createVideo` 透出表现。
- **下一步**：待用户确认后进入 **Phase 2**（3D 漫步核心、COS 缓存与完整音频系统迁移）。

---

## 2026-12-03T10:07:00+08:00 · 更新 `AGENTS.md` 构建与微信开发者工具打开规范

- **改动**：按 Phase 1 实测结果更新 `AGENTS.md` 的「依赖与来源」与「常用命令与构建打开方式」章节：
  1. 补充 `npm run typecheck` 及 `vite build` 产出说明（单入口 CommonJS `dist/game.js` + 自动拷贝 `dist/game.json` 与清理根路径字段的 `dist/project.config.json`）；
  2. 移除过时的 `minigameRoot: "dist/"` 描述，明确规定**直接导入/打开 `character-minigame/dist/`**，禁止配置 `minigameRoot` / `miniprogramRoot` 打开外层目录，并附上 `wechatide` CLI 打开/刷新命令；
  3. 补充 `@minisheep/three-platform-adapter/plugin` 运行所需的 `@rollup/pluginutils`、`debug` 依赖说明。
- **校验**：`git diff --check` 通过；未改动代码、依赖或构建产物。




---

## 2026-12-03T10:43:07+08:00 · Phase 2：3D 漫步核心、通用 COS 沙箱缓存与完整音频系统迁移实屏验收通过（停点 1 待人工审核）

### 1. 用户目标与完成的改动

- **任务边界**：严格仅执行 **Phase 2**（3D 漫步核心、COS 沙箱缓存与完整音频系统迁移），完成后在停点 1 暂停等待用户人工审核；未进入 Phase 3 / Phase 4；未触碰已封存的 `character-miniprogram/` 与 `DEVELOPMENT_LOG.md`；未变更任何锁定 npm 依赖；未执行上传/发布或 `git push`。
- **COS 资源清单与通用沙箱缓存层（`character-minigame/src/assets/`、`src/helpers/local-file-cache.ts`）**：
  - 迁移并完整保留最新 COS 清单与校验值：`src/assets/model-assets.ts`（`backlund-street` `9b94e16bbd18587a` / `44,793,504 B`、`saint-samuel-cathedral` `e8b2a8647d644a2e` / `6,536,088 B`、重制版奥黛丽 `audrey-walk-variants` `b5257d1230c6f25a` / `19,308,396 B`）、`src/assets/video-assets.ts`（OP/Ending 720p MP4）与 `src/assets/scene-audio-assets.ts`（全部 28 条音频含升级版 `D02` `9a86041b6310353a` / `cooldownSec: 11.0`）；
  - 实现统一通用 COS 沙箱缓存层 `src/helpers/local-file-cache.ts`（统一支持 `USER_DATA_PATH/{assets,audio,video}`，供 Phase 2 与 Phase 3 直接复用）：`wx.downloadFile` 直连 COS → 字节数与 MD5 校验（GLB 额外校验文件头与跨 realm `ArrayBuffer` 转换）→ `.part` 原子落盘 → 清理同 ID 旧版本 → `dispose()` 中止全部进行中下载任务并清理残留 `.part`。
- **静态资源与构建管线（`character-minigame/static/`、`vite.config.ts`）**：
  - 拷贝 6 个本地短 WAV（`static/audio/`）、阴夜全景 `static/sky/backlund-overcast-night.jpg` 与终章总结视觉 `static/return-to-1349-logo.png`（未拷贝旧模板 `logo.png`）；
  - 更新 `vite.config.ts` 递归输出 `static/` 至 `dist/static/`，并加入构建期红线校验（禁止 `.glb`/`.mp4`/`.mp3` 打入代码包）；
  - 全部静态加载路径改为不带前导 `/` 的小游戏相对路径（`static/sky/backlund-overcast-night.jpg`、`static/audio/...`）。
- **无 `Page` 依赖的 3D 漫步核心、音频系统与入口适配（`character-minigame/src/roam/`、`src/game.ts`）**：
  - 完整迁移 17 个核心 3D 逻辑模块（`roam-scene`、`roam-world`、`roam-controller`、`roam-input`、`walk-cycle`、`footstep-phase`、`overcast-sky`、`ground-fog`、`fog-noise`、`fog-shaders`、`rainy-night`、`rainy-night-settings`、`street-atmosphere-settings`、`residential-lighting`、`storm-cutscene`、`cathedral-controller`、`cathedral-cutscene`）及 `backlund-collision.json`（148 solids / 1390 floor triangles）、`residential-windows.json`；完整保留重制版奥黛丽 29 `SkinnedMesh` / `frustumCulled=false` / 发片 `MASK` 还原 / 眉睫眼湿线 `forceSinglePass` / 近距 `<0.72m`（退出 `>=0.78m`）淡出迟滞、22 栋排屋与教堂外扶壁碰撞、`nearAltar` `3.2m / 3.8m` 迟滞、`pushZ < -0.05` 锁门撞击触发 `D02` 以及风暴/教堂七星过场；
  - 完整迁移 3 个音频模块（`rain-audio`、`roam-audio`、`scene-audio`），适配 `WechatMinigame` 类型与小游戏相对路径，并由 `SceneAudio` 直接复用通用 `LocalFileCache`；
  - 新建无 `Page` 依赖的 `src/roam/roam-stage.ts`：进入 ROAM 显式恢复不透明清屏 `setClearColor(0x000000, 1)`，彻底移除左上角 Logo，对外暴露 `onProgress({ stage, detail, percent })`、`onZoneChange({ insideCathedral, nearAltar })`、`handleTouch()`、`resize()`、`pause()`、`resume()`、`beginEndingTransition()`、`cancelEndingTransition()` 与 `dispose()`；对 `useFrame` 传入的 `deltaMs` 做 `<= 100ms` 钳制；
  - 更新 `src/game.ts`（移除临时 `src/phase1-smoke.ts`）：保持 `wechat-polyfill` → `wechat-game` 加载顺序与单次同步 `wechatGame.useCanvas()`，保持 `alpha: true` 共享渲染器，Phase 2 阶段暂用轻量 `wx.showLoading` 与控制台日志提示进度，接入全局 `wx.onTouch*`、`wx.onHide`/`wx.onShow` 与 `wx.onWindowResize`。
- **单元测试迁移（`character-minigame/scripts/`、`package.json`）**：
  - 迁移并完善全部 9 套 Node 单元测试（`test:cache`、`test:roam`、`test:sky-fog`、`test:lighting`、`test:night`、`test:rain-audio`、`test:scene-audio`、`test:storm`、`test:cathedral`，并在 `test:cathedral` 补入 `nearAltar` `3.2m / 3.8m` 迟滞断言）。

### 2. 依赖版本、包体体积审计与可复现命令

- **依赖变更**：未新增或修改任何 npm 依赖（继续锁定 `three@0.172.0`、`@types/three@0.172.0`、`@minisheep/three-platform-adapter@2.0.4`、`@minisheep/mini-program-polyfill-core@1.1.4`、`vite@6.4.6`、`typescript@5.7.3`、`vite-plugin-glsl@1.3.1`、`minigame-api-typings@3.8.23`）。
- **单主包产物审计（`character-minigame/dist/`）**：
  - `dist/game.js`：`965,754 B`（`943.12 KB`）
  - `dist/static/audio/*.wav`（6 个）：`762,314 B`（`744.45 KB`）
  - `dist/static/return-to-1349-logo.png`：`51,535 B`（`50.33 KB`）
  - `dist/static/sky/backlund-overcast-night.jpg`：`38,236 B`（`37.34 KB`）
  - `dist/project.config.json` + `dist/game.json`：`1,051 B`（`1.03 KB`）
  - **单主包总计**：`1,818,890 B`（**`1,776.26 KB` ≤ `4096 KB` 主包上限**）；`dist/` 内 `.glb`/`.mp4`/`.mp3` 数量为 **`0`**。
- **可复现校验命令（`character-minigame/`）**：
  ```bash
  npm run typecheck
  npm test
  npm run build
  wechatide -c Codex open_project_window --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist
  wechatide -c Codex simulator_refresh --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist
  wechatide -c Codex get_simulator_console --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist --command "grep -iE 'error|exception|fail|uncaught'"
  ```

### 3. 实际检查结果

- **类型检查与构建**：`npm run typecheck`（`tsc --noEmit`）0 错误；`npm run build` 退出码 0（耗时 `669 ms`）；`git diff --check` 通过。
- **全量 9 套 Node 单元测试（120/120 PASS）**：
  - `test:cache`（7/7）、`test:roam`（11/11）、`test:sky-fog`（10/10）、`test:lighting`（19/19）、`test:night`（16/16）、`test:rain-audio`（9/9）、`test:scene-audio`（14/14）、`test:storm`（19/19）、`test:cathedral`（15/15，含 `nearAltar` `3.2m / 3.8m` 迟滞）全部通过。
- **微信开发者工具模拟器实测（打开 `character-minigame/dist/`）**：
  - **COS 缓存命中与真实冷下载核验**：
    - 全部 3 个 GLB（`backlund-street` `44,793,504 B`、`saint-samuel-cathedral` `6,536,088 B`、`audrey-walk-variants` `19,308,396 B`）与全部 28 条音频加载就绪（`ready: 28, failed: 0`）；
    - 清空 `saint-samuel-cathedral-e8b2a8647d644a2e.glb` 与 `D02-9a86041b6310353a.mp3` 刷新后，实测直连 COS 冷下载 `HTTP 200`、MD5 校验通过并原子落盘（`saint-samuel-cathedral` `6,536,088 B` 耗时 `2,880 ms` ≈ `2.22 MB/s`，`D02` 音频 `downloads: 1, saved: 1, cacheHits: 27`）；
    - 沙箱 `assets/`、`audio/`、`video/` 残留 `.part` 文件为 `0`。
  - **渲染与控制台指标**：`isWebGL2: true`、`glError: 0`、`shaderErrors: []`、`calls: 448`、`triangles: 497,558`、`programs: 28`、`groundFog.format: "RGBA16F"`、`sky.loaded: true`、`characterStats: { meshes: 33, skinnedMeshes: 29, materials: 26, bones: 200, fade: 1 }`、`hasTopLeftLogo: false`；模拟器实测 `42–44 FPS`；控制台错误过滤返回空（**0 未捕获红错**）。
  - **真实模拟器截图人工读图核验**：
    - [phase2-01-spawn.jpg](character-minigame/validation/phase2-01-spawn.jpg)（`1280×571`）：贝克兰德南巷雾夜出生点，奥黛丽持伞完整接地，地面体积雾翻滚、煤气灯与排屋窗灯暖光层次自然、远处教堂轮廓清晰，左上角无 Logo，左下虚拟摇杆可见，`alpha: true` 上下文下零透明穿帮；
    - [phase2-02-walk-look.jpg](character-minigame/validation/phase2-02-walk-look.jpg)（`1280×571`）：通过触摸输入驱动左摇杆前进与右侧转镜（位置 `[-2.9, 0.16, 14]` → `[-3.686, 0.16, 5.156]`、`yaw: 0 → 0.646`、触发 `7` 次脚步音效），到达拐角茶店前，煤气灯伞面高光、十字路口体积雾与教堂视角正常，零透明穿帮。

### 4. 未验证边界与下一步（停点 1）

- **未验证**：实体手机（iOS / Android）真机 3D 帧率、触摸手感与音频实听，以及尚未进入的 Phase 3（`wx.createVideo` `underGameView: true` 视频过场）与 Phase 4（离屏 2D Canvas 正交 HUD、防穿透 `TouchRouter`、`GameApp` 状态机）。
- **停点 1**：已按阶段推进纪律暂停，等待用户人工审核 Phase 2 代码、实测指标与模拟器实屏画面，明确指示“继续 Phase 3”后再启动 Phase 3。

---

## 2026-12-03T11:41:16+08:00 · Phase 2 Android 真机复核阻断定位：上游适配层 `wx.createImage()` `src` 描述符 Bug 致全纹理白模（停点 1 未放行，待新会话改造适配层）

### 1. 真机复核现象与阻断状态

- **停点状态变更**：Phase 2 虽在桌面模拟器实屏通过，但在 **Android 实体真机（`WAGame.js 3.18.1`、`IS_ANDROID: true`）** 实测中暴露严重渲染故障，**停点 1 明确暂停放行，严禁进入 Phase 3**。
- **真机证据**：
  - 实拍图：[on_devices_log/bug1.jpg](on_devices_log/bug1.jpg)、[on_devices_log/bug2.jpg](on_devices_log/bug2.jpg) —— 建筑墙面、地面、教堂与奥黛丽模型全部失去贴图呈现白模（仅纯色/发光材质如黑伞、茶店橱窗与灯牌正常）；3D 几何体、29 骨骼蒙皮、体积雾、实时光照、虚拟摇杆行走转镜与音频初始化均正常。
  - 真机控制台日志：[on_devices_log/console-1796266590112.log](on_devices_log/console-1796266590112.log)：
    - L204：`[Backlund sky] Error: something wrong in get image src descriptor`
    - L267 起全部 GLB 贴图报错：`THREE.GLTFLoader: Couldn't load texture blob:https://mock.by.createObjectURL/...`
    - L2095：`[Phase2 Roam] ready: street=true, cathedral=true, character=true (meshes=33, skinned=29, bones=200), glError=1282`（`GL_INVALID_OPERATION`）。

### 2. 源码级确凿根因定位

- 故障源码位于 `@minisheep/three-platform-adapter@2.0.4/dist/eventManager.mjs`（由小程序入口 `wechat.mjs` 与小游戏入口 `wechatGame.mjs` 共用）：
  - 该文件通过 `const A = "triggerGC" in wx` 分流图片构造器：微信小程序（`A === false`）走 `offscreenCanvas.createImage()`；微信小游戏（`A === true`）走 `wx.createImage()`。
  - 紧接着其 `HTMLImageElement` 包装类（源码 `class V`）硬编码执行：
    ```js
    const o = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(n), "src");
    if (!o) throw Error("something wrong in get image src descriptor");
    ```
  - **为什么微信小程序 Android 真机与 macOS 桌面模拟器均未复现？**
    1. 微信小程序走 `offscreenCanvas.createImage()`，第一层原型上存在 `src` 描述符；
    2. macOS 微信开发者工具模拟器底层为 Chromium/Electron，模拟的 `wx.createImage()` 亦在第一层原型上提供 `src` 描述符；
    3. Android 微信小游戏真机底层为原生 C++ 引擎（MagicBrush/V8），`wx.createImage()` 返回对象的 `src` **不在第一层原型 `Object.getPrototypeOf(n)` 上**，导致每次 `new Image()` / `document.createElement('img')` 直接抛错，天空盒 `TextureLoader` 与 `GLTFLoader` 全部贴图加载中断。
- **上游状态与社区替代库核查**：
  - 直连官方源 `https://npm.minisheep.cn` 确认 `@minisheep/three-platform-adapter` 当前 `latest` 即为 `2.0.4`（上游尚未修复）；`@minisheep/mini-program-polyfill-core` 虽有 `1.1.5`，但故障位于 `three-platform-adapter` 内，升级 polyfill 无效。
  - 查核公开 npm 社区主流替代库：`three-platformize@1.133.3`（2022-05 停更）、`platformize-three@0.133.1`（2022-05 停更）、`threejs-miniprogram@0.0.8`（2022-05 停更）、`weapp-adapter@1.0.0`（2022-06 停更），均不支持 `three@0.172.0` 的现代 WebGL2 / GLSL3 生态。

### 3. 代码保留策略与下一会话交接方案（Phase 2.5 适配层改造）

- **100% 保留当前 `character-minigame/` 全部 Phase 2 业务代码（无需重做）**：
  - `src/assets/`、`src/helpers/local-file-cache.ts`、`src/roam/`（含 `roam-stage.ts` 与全部 20 个场景/光照/雾效/过场/音频模块）、`static/` 及 `scripts/` 120/120 Node 单测完全不耦合适配器内部实现，且已在真机证实几何、蒙皮、体积雾、光照、COS 缓存、摇杆触控与音频基础链路全部正常。
- **下一会话必须按「先真机探针实证 → 再改造适配层 → 实体手机真机复验通过」推进（新增 Phase 2.5 停点）**：
  1. **真机诊断探针（Step 2.5A）**：先在启动时输出 `wx.createImage()` 全原型链 `src` 属性描述符、`data:image/png;base64,...` 解码支持度、包内相对路径与 `USER_DATA_PATH` 临时文件解码支持度、`wx.createOffscreenCanvas({ type: '2d' }).createImage` 可用性，以及分阶段 `gl.getError()` 采样以定位 `glError=1282` 来源；
  2. **适配层改造（Step 2.5B）**：
     - **首选方案 1**：保留 `minisheep` Vite 全局前缀插件与基础画布桥接，在 `src/helpers/` 自研可控的小游戏 `Image` / `HTMLImageElement` 适配补丁接管 `globalThis.__THREEGlobals__` 与 `wechatGame`（不改 `node_modules/`；若探针证实 Android `wx.createImage()` 不支持 `data:` Base64 URL，则将 `blob:` 内存图按需落盘至临时文件或原生解码后加载并及时清理）；
     - **升级预案（方案 2）**：若探针同时暴露出 `minisheep` 在 Canvas/WebGL2/Blob 等核心层存在其他真机硬伤，则经用户确认后彻底移除 `minisheep`，在 `src/platform/` 自研纯微信小游戏薄适配层。
  3. **Phase 2.5 放行硬门槛**：**不仅桌面模拟器通过，更必须经用户在实体手机真机复验** —— 确认全场景纹理（天空盒、街景、教堂、奥黛丽）完整还原、控制台 0 纹理报错、`glError === 0`，经用户明确批准后再推进 Phase 3 与 Phase 4。

### 4. 本次变动检查

- 本轮定位与日志记录未改动任何业务源码、npm 依赖或 `character-miniprogram/` 历史档案；仅更新 `MINIGAME_DEVELOPMENT_LOG.md`。

---

## 2026-12-03T11:53:17+08:00 · Phase 2.5A：真机底层能力诊断探针（`[IMG_PROBE]`）构建与模拟器验收通过（分支 `fix/phase2-5-adapter-probe`，停点 1A 待 Android 真机日志）

### 1. 用户目标与完成的改动

- **任务边界与分支隔离**：严格仅执行 **Phase 2.5A**（不提前实施适配层修复，不进入 Phase 2.5B / Phase 3 / Phase 4），在独立分支 `fix/phase2-5-adapter-probe` 上推进；100% 保留已有 Phase 2 全部业务迁移代码；未触碰已封存的 `character-miniprogram/` 与 `DEVELOPMENT_LOG.md`；未修改 `node_modules/` 或手改 `dist/`；未变更任何锁定 npm 依赖；未执行上传/发布或 `git push`。
- **新增轻量、可一键开关/移除的真机诊断模块（`character-minigame/src/helpers/device-image-probe.ts`）**：
  - 导出 `ENABLE_IMG_PROBE = true`（置 `false` 立即退化为空操作，Phase 2.5B 可整体移除），输出带 `[IMG_PROBE]` 前缀的紧凑单行 JSON（每行 `< 350` 字符，避免微信开发者工具与真机远程调试折叠截断），全流程非阻塞且均带异常与超时兜底：
  1. **环境与运行期信息（`env`）**：输出 `platform` / `system` / `brand` / `model` / `SDKVersion`、`triggerGCInWx`、`isWebGL2`、`glVersion` / `glRenderer`、`EXT_color_buffer_float` / `EXT_color_buffer_half_float`、`hasCreateImageBitmap`、`hasBlob` 与运行期全局槽位 `threeGlobalsKey`（实测插件注入名为 `globalThis.THREEGlobals`）；
  2. **`wx.createImage()` 属性与全原型链探针（`wx_createImage_own` / `wx_createImage_proto` / `wx_createImage_mutability`）**：遍历实例自身及全部原型链（`depth 0..N`），按层输出 `ctor`、`toStringTag`、`ownKeysCount`、关键属性与 `src` 的 `Object.getOwnPropertyDescriptor`（是否存在、`get/set/value`、`configurable/enumerable/writable`）、实例自身 `ownKeys`，并在独立临时实例上检测 `defineProperty(naturalWidth / EventTarget / src)` 与 `setPrototypeOf` 可写性；
  3. **多源解码 + WebGL2 `texImage2D` 上传实测（`image_decode` / `image_upload`）**：
     - **A（包内相对路径）**：`static/sky/backlund-overcast-night.jpg`；
     - **B（Data URL）**：内嵌 84 字节真实 `2×2` RGBA PNG（`data:image/png;base64,...`），验证 `GLTFLoader` 嵌入式贴图走 `data:` URL 的真机可用性；
     - **C（沙箱本地文件）**：将同一 `2×2` PNG 写入 `${wx.env.USER_DATA_PATH}/_probe_img.png` 解码并完成 `texImage2D` 后立即删除清理；
     - 为避免干扰分阶段 GL 采样，`texImage2D` 上传测试延后至首帧与次帧 GL 检查点采样完成后在独立微/宏任务执行，且完整保存并恢复 `ACTIVE_TEXTURE` / `TEXTURE_BINDING_2D` 与 `renderer.resetState()`；
  4. **`wx.createOffscreenCanvas({ type: '2d', width: 1, height: 1 })` 能力探针（`offscreen_canvas` / `offscreen_createImage_*`）**：检测 API 存在性、2D 上下文可用性、`createImage()` 可用性及（若存在）原型链 `src` 描述符与 `data:` URL 解码上传能力；
  5. **`glError=1282` 分阶段精确定位（`gl_checkpoint`）**：在 `src/game.ts`、`src/roam/roam-stage.ts`、`src/roam/roam-scene.ts`、`src/roam/ground-fog.ts` 接入最小可选回调，逐点排空并记录 `gl.getError()`：
     - `after_renderer_init` → `after_load_sky` → `after_street_glb` → `after_cathedral_glb` → `after_character_glb`
     - 首次 `GroundFog.render` 全链路：`before_first_ground_fog_render` → `first_ground_fog_after_ensure_targets`（附带 `fogFormat`/`sceneRes`/`fogRes`）→ `first_ground_fog_after_scene_pass` → `first_ground_fog_after_volume_pass` → `first_ground_fog_after_composite_pass` → `after_first_ground_fog_render`
     - `after_first_hud_render` → `after_second_render`（区分一次性初始化错误与逐帧复现错误）。

### 2. 依赖版本、包体审计与可复现命令

- **依赖变更**：无（完全保持原锁定依赖版本）。
- **单主包产物审计（`character-minigame/dist/`）**：
  - `dist/game.js`：`976,752 B`（`953.86 KB`，较 Phase 2 增加 `10.74 KB` 临时探针代码）
  - 静态音频（6 WAV）、天空全景 JPG、终章 Logo PNG 与 `game.json`/`project.config.json` 不变
  - **单主包总计**：`1,829,888 B`（**`1,787.00 KB` ≤ `4096 KB` 主包上限**）；`dist/` 内 `.glb`/`.mp4`/`.mp3` 数量为 **`0`**。
- **可复现校验命令（`character-minigame/`）**：
  ```bash
  npm run typecheck
  npm test
  npm run build
  wechatide -c Codex open_project_window --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist
  wechatide -c Codex simulator_refresh --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist
  wechatide -c Codex get_simulator_console --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist --command "grep 'IMG_PROBE'"
  wechatide -c Codex get_simulator_console --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist --command "grep -iE 'error|exception|fail|uncaught'"
  ```

### 3. 实际检查结果

- **类型检查与构建**：`npm run typecheck`（`tsc --noEmit`）0 错误；`npm run build` 退出码 0（耗时 `973 ms`）；`git diff --check` 通过。
- **全量 9 套 Node 单元测试（120/120 PASS）**：`test:cache`（7/7）、`test:roam`（11/11）、`test:sky-fog`（10/10）、`test:lighting`（19/19）、`test:night`（16/16）、`test:rain-audio`（9/9）、`test:scene-audio`（14/14）、`test:storm`（19/19）、`test:cathedral`（15/15）全部通过。
- **微信开发者工具模拟器实测（打开 `character-minigame/dist/`，基础库 `3.18.1`）**：
  - 全部 `[IMG_PROBE]` 日志 100% 完整输出、零折行截断：
    - `env`：`platform: "devtools"`、`triggerGCInWx: true`、`isWebGL2: true`、`threeGlobalsKey: "THREEGlobals"`、`threeGlobalsImageType: "function"`；
    - `wx_createImage_proto`（`depth 0..6`）：`depth 1`（`HTMLImageElement`）命中 `srcDesc: { exists: true, hasGet: true, hasSet: true, hasValue: false, configurable: true, enumerable: true }`，`wx_createImage_mutability` 5 项全部 `{ ok: true }`；
    - `offscreen_canvas`：`{ hasApi: false }`；
    - 多源解码与 `texImage2D` 上传：`A_package_relative`（`2048×1024`, `glError: 0`）、`B_data_url_png`（`2×2`, `glError: 0`）、`C_sandbox_file_png`（`2×2`, `glError: 0`, `cleanedUp: true`）全部 `onload` 且上传零 GL 错；
    - 全部 13 个 `gl_checkpoint`（`after_renderer_init` 至 `after_second_render`）均为 `glError: 0`；
    - `summary`：`settledDecodes: 3, expectedDecodes: 3, completedUploads: 3, firstRenderDone: true`；
  - 控制台错误检索返回空（**0 新增报错**）；
  - 真实模拟器截图人工读图核验：[phase2-5a-probe-sim.jpg](character-minigame/validation/phase2-5a-probe-sim.jpg)（`1280×571`），南巷砖墙、雾气、窗灯、远景教堂与奥黛丽模型贴图渲染正常，无左上角 Logo。

### 4. 未验证边界与下一步（停点 1A）

- **未验证**：上述 `[IMG_PROBE]` 数据仅来自 macOS 桌面模拟器，尚未在 Android 实体真机上运行采集。
- **停点 1A**：已按纪律立即暂停，等待用户在微信开发者工具（已打开 `character-minigame/dist/`）点击「预览 / 真机调试」在 Android 实体手机跑出完整 `[IMG_PROBE]` 日志并保存至 `on_devices_log/` 后，再依据真机数据进入 **Phase 2.5B** 适配层改造。

---

## 2026-12-03T12:09:15+08:00 · Phase 2.5B：可控小游戏 `Image` 适配补丁与 `drawBuffers` 默认帧缓冲修复完成（分支 `fix/phase2-5-adapter-probe`，停点 1B 待 Android 真机全纹理复验）

### 1. Phase 2.5A Android 真机探针实证结论（`on_devices_log/console-1796270135209.log`）

- **测试机型与运行时**：小米 `25091RP04C` / Android 17 / `WAGame.js 3.18.1` / WebGL 2.0（OpenGL ES 3.2）。
- **核心底层事实**：
  1. **`wx.createImage()` `src` 属性结构**：`src` 位于 **`depth: 0`（实例自身）**，`depth: 1` 原型 `srcDesc: null`；且 `depth: 0` 描述符为 `{ exists: true, hasGet: false, hasSet: false, hasValue: true, valueType: "string", configurable: true, enumerable: true, writable: true }`（无 JS `get`/`set` 的 V8 C++ 拦截属性），**严禁在 Android 实例上调用 `Object.defineProperty(img, 'src', ...)` 覆写**；
  2. **多源解码与 `texImage2D` 实测**：包内相对路径（`static/sky/backlund-overcast-night.jpg`，`2048×1024`，52ms）、`data:image/png;base64,...`（`2×2`，42ms）、`wxfile://usr/_probe_img.png`（`2×2`，40ms）全部 `onload` 且 `texImage2DGlError: 0`，`_probe_img.png` 清理成功；
  3. **`wx.createOffscreenCanvas`**：返回 `hasApi: false`（与模拟器一致；提前确认 Phase 4 离屏 2D HUD 需走二次 `wx.createCanvas()`）；
  4. **`glError=1282` 精确定位**：仅在首次 `first_ground_fog_after_composite_pass` 触发一次性 `[1282]`，第 2 帧及后续为 `0`。源码级定位为 `three@0.172.0` `WebGLState.drawBuffers` 首次执行 `setRenderTarget(null)` 切回默认帧缓冲时惰性调用 `gl.drawBuffers([gl.BACK])`，而 Android MagicBrush 默认画布底层由 FBO 代理，传入 `GL_BACK` 违反 OpenGL ES 3.2 规范触发一次 `GL_INVALID_OPERATION (1282)`。

### 2. 完成的改动（首选方案 1，不改 `node_modules/`，保留全部 Phase 2 业务代码）

- **新增可控小游戏图片适配层补丁（`character-minigame/src/helpers/minigame-image-patch.ts`）**：
  - `createMinigameImageClasses()`：直接返回原生 `wx.createImage()` 实例（不套 `Proxy`，确保 `gl.texImage2D` 接收真实原生图片对象），建立纯 TS `EventTarget` 桥接（正确绑定 `this === img`，且修复上游 `onerror` 派发空字符串 `""` 的 Bug 为规范 `"error"`）；按原型链 `depth 0..N` 探测 `src` 描述符——仅当存在 JS `set` 且安全可写（桌面模拟器 / iOS）时覆写 `src`，对 Android `depth: 0` 数据形态原生 `src` **绝不覆写**；仅在缺失时才补定义 `naturalWidth`/`naturalHeight`；
  - `patchImageLoaderClass()`：在 `THREE.ImageLoader.prototype.load` 赋值 `image.src` 前统一将 `blob:https://mock.by.createObjectURL/...` 转为 `data:` URL（零落盘快路径）；若超大嵌入式贴图 `data:` URL 触发 `onerror`，自动解码二进制落盘至 `${wx.env.USER_DATA_PATH}/_tex_cache/tex_*.<ext>` 重试并在 `onload`/`onerror` 立即删除临时文件，启动时自动清扫残留 `_tex_cache/`；
  - `installMinigameImagePatch()`：同时接管 `wechatGame.Image / HTMLImageElement`（覆盖 `document.createElement('img')` / `createElementNS`）、`globalThis.THREEGlobals.Image / HTMLImageElement`（覆盖 `new Image()` 与 `instanceof HTMLImageElement`）与 `THREE.ImageLoader.prototype.load`，在 `src/game.ts` 导入 `wechat-game` 后立即安装。
- **根治 Android 默认帧缓冲 `glError=1282`（`character-minigame/src/helpers/three-setup.ts`）**：
  - 导出并在 `WebGLRenderer` 构造器中调用 `patchDefaultFramebufferDrawBuffers()`：当 `getRenderTarget() === null` 且仅传入 `[gl.BACK]` 时跳过冗余调用，所有离屏 FBO 的 `drawBuffers([COLOR_ATTACHMENT0...])` 照常透传。
- **清理临时探针**：移除 `src/helpers/device-image-probe.ts` 及 `src/game.ts`、`src/roam/roam-stage.ts`、`src/roam/roam-scene.ts`、`src/roam/ground-fog.ts` 中的全部临时 Phase 2.5A 探针钩子。
- **新增单元测试（`character-minigame/scripts/test-image-patch.mjs`、`package.json`）**：
  - 新增 7 项单测并接入 `npm test`：覆盖 Android `depth 0` 数据形态 `src` 不被 `defineProperty` 覆写、原型链 `depth 1/2` 访问器拦截 `blob:`、`ImageLoader` `data:` 快路径、大贴图 `onerror` 落盘 `_tex_cache/` 兜底与自动清理、`parseDataUrl`、`installMinigameImagePatch()` 端到端接管与 `patchDefaultFramebufferDrawBuffers()` 幂等保护。

### 3. 依赖版本、包体审计与可复现命令

- **依赖变更**：无（未增删或修改任何 npm 依赖，未改动 `character-miniprogram/` 与 `DEVELOPMENT_LOG.md`）。
- **单主包产物审计（`character-minigame/dist/`）**：
  - `dist/game.js`：`971,868 B`（`949.09 KB`，较 Phase 2 仅增 `5.97 KB`）
  - **单主包总计**：`1,825,004 B`（**`1,782.23 KB` ≤ `4096 KB` 主包上限**）；`dist/` 内 `.glb`/`.mp4`/`.mp3` 数量为 **`0`**。
- **可复现命令（`character-minigame/`）**：
  ```bash
  npm run typecheck
  npm test
  npm run build
  wechatide -c Codex open_project_window --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist
  wechatide -c Codex simulator_refresh --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist
  wechatide -c Codex get_simulator_console --project /Users/jaelowen/Downloads/code/return-to-1349/character-minigame/dist --command "grep -iE 'error|exception|fail|uncaught'"
  ```

### 4. 实际检查结果

- **类型检查与构建**：`npm run typecheck`（`tsc --noEmit`）0 错误；`npm run build` 退出码 0（耗时 `802 ms`）；`git diff --check` 通过。
- **全量 10 套 Node 单元测试（127/127 PASS）**：原有 9 套 120/120 全部通过 + 新增 `test:image-patch` 7/7 全部通过。
- **微信开发者工具模拟器实测（打开 `character-minigame/dist/`，基础库 `3.18.1`）**：
  - 控制台输出 `[Phase2 Roam] ready: street=true, cathedral=true, character=true (meshes=33, skinned=29, bones=200), glError=0`；错误检索返回空（**0 红错**），无任何 `[IMG_PROBE]` 残留；
  - 沙箱 `phase2-report.json` 实测：`ready: true`、`glError: 0`、`skyLoaded: true`、`skyError: ""`、`fogFormat: "RGBA16F"`、`shaderErrors: []`、`calls: 448`、`triangles: 497,558`、`programs: 28`、`hasTopLeftLogo: false`、`fps: 42`；
  - 实屏截图人工读图核验：[phase2-5b-sim.jpg](character-minigame/validation/phase2-5b-sim.jpg)（`1280×571`）——南巷红砖墙、石板路面、体积雾、暖光窗灯、远景教堂玫瑰窗与奥黛丽金发绿裙黑伞贴图全部正常渲染，左下摇杆可见、无左上角 Logo、零透明穿帮。

### 5. 未验证边界与下一步（停点 1B）

- **未验证（真机硬门槛）**：尚未在 Android 实体真机（小米 `25091RP04C`）上完成全纹理实拍与控制台复验（含 3 个 GLB 全部贴图加载、天空盒渲染及首帧/运行态 `glError === 0`）。
- **停点 1B**：已按纪律暂停，请用户在微信开发者工具中对当前 `character-minigame/dist/` 发起 Android 真机预览复验，确认全场景纹理完整显示、控制台 0 纹理报错且 `glError === 0` 并回复“继续 Phase 3”后再推进 Phase 3。

---

## 2026-12-03T13:23:10+08:00 · Phase 2.5B Android 真机验收通过并将分支 `fix/phase2-5-adapter-probe` 合并至 `main`（停点 1B 放行，暂不进入 Phase 3）

### 1. Android 真机实测验收结果（`on_devices_log/console-1796275215591.log`）

- **测试环境**：Android 实体真机（`WAGame.js 3.18.1`、`isGame: true`、`IS_ANDROID: true`）。
- **控制台逐行核验（全量 299 行）**：
  - L199：`[Phase2 Roam] 4% 正在准备雨夜天空与街景 · 加载阴夜全景与体积雾` → **0 天空盒报错**（原 `[Backlund sky] Error: something wrong in get image src descriptor` 已彻底消除）；
  - L208–L267：贝克兰德街景、圣赛缪尔教堂、奥黛丽全部 3 个 GLB 加载与解析完成 → **0 `THREE.GLTFLoader: Couldn't load texture` 报错**（日志体积由故障时的 `68.3 KB / 2107 行` 降至干净态 `14.8 KB / 299 行`）；
  - L284–L286：`[Phase2 Roam] 100%` → `zone: {insideCathedral: false, nearAltar: false}` → **`[Phase2 Roam] ready: street=true, cathedral=true, character=true (meshes=33, skinned=29, bones=200), glError=0`**（`patchDefaultFramebufferDrawBuffers` 修复一次生效，首帧起无 `GL_INVALID_OPERATION 1282`）；
  - 全程 0 脚本错误、0 着色器错误、0 音频错误。
- **用户真机实屏目视验收**：用户确认 Android 真机画面全场景视觉无异常（全纹理正常显示，告别白模）。

### 2. 分支合并与收口

- 在 `fix/phase2-5-adapter-probe` 分支仅提交 `character-minigame/`（不含 `node_modules/` 与 `dist/`）与 `MINIGAME_DEVELOPMENT_LOG.md`，不触碰已封存的 `character-miniprogram/` 及其他未跟踪美术源文件；
- 将 `fix/phase2-5-adapter-probe` 合并至 `main`（不执行 `git push`，不上传/发布小游戏）；
- 按用户指令，**Phase 2.5（含 Phase 0–2.5B）正式收口完成，暂不启动 Phase 3**。

---

## 2026-12-03T13:43:32+08:00 · Phase 3：`wx.createVideo`（`underGameView: true`）与串行静默预热实现完成，桌面模拟器命中 `underGameView` 黑屏遮挡阻断（立即停机如实汇报）

### 1. 完成的改动

- **新建 `VideoCutsceneStage`（`character-minigame/src/video/video-cutscene-stage.ts`）**：
  - 复用 `LocalFileCache` 下载与 MD5 校验 OP / Ending 720p MP4 至 `USER_DATA_PATH/video/`，对外发射 `onProgress({ stage, detail, percent })`；
  - 调用 `wx.createVideo({ src: localPath, x: 0, y: 0, width, height, underGameView: true, controls: false, showCenterPlayBtn: false, showProgress: false, showProgressInControlMode: false, enableProgressGesture: false, enablePlayGesture: false, autoplay: true, objectFit: 'contain', backgroundColor: '#000000' })`；
  - 播放态主屏 WebGL2 Canvas 执行透明清屏 `setClearColor(0x000000, 0)`，切回 `ROAM` 恢复不透明清屏 `setClearColor(0x000000, 1)`；
  - OP 收到 `onPlay` 后使用独立隔离的 `LocalFileCache` 后台严格串行静默预热：`saint-samuel-cathedral` → `ending-cg-1349` → `audrey-walk-variants` → `backlund-street`；
  - 播完、跳过、报错或切离时严格按序释放：① 中止预热并清理 `.part` → ② 注销全部 `offPlay / offPause / offEnded / offError / offTimeUpdate` 监听 → ③ 调用 `video.stop()` + `video.destroy()` → ④ 恢复不透明清屏。
- **Phase 3 极简临时跳过叠加层（`character-minigame/src/video/temp-skip-overlay.ts`）与入口接入（`character-minigame/src/game.ts`）**：
  - 通过二次 `wx.createCanvas()` → `THREE.CanvasTexture` 正交 HUD 绘制极简左上角白字「跳过」按钮（不提前实现 Phase 4 黑金 UI，不调用主屏 WebGL2 Canvas 的 `getContext('2d')`）；
  - 冷启动直进 `OPENING_CG`，播完或跳过切入 `ROAM`，支持 `onHide/onShow/onWindowResize` 托管与 `ENDING_CG` 切换回归 `ROAM`。
- **新增单元测试（`character-minigame/scripts/test-video-cutscene.mjs`、`package.json`）**：
  - 新增 6 项单测并接入 `npm test`（`test:video`），覆盖预热队列顺序、严格串行执行、`skip()` 中止预热与释放顺序、Ending 不触发 OP 预热及自然 `onEnded`、下载中途跳过取消创建、运行期 `onError` 清理。

### 2. 依赖版本、包体审计与可复现命令

- **依赖变更**：无（保持原锁定依赖，未触碰 `character-miniprogram/` 与 `DEVELOPMENT_LOG.md`）。
- **单主包产物审计（`character-minigame/dist/`）**：
  - `dist/game.js`：`985,007 B`（`961.92 KB`）
  - **单主包总计**：`1,838,143 B`（**`1,795.06 KB` ≤ `4096 KB` 主包上限**）；`dist/` 内 `.glb`/`.mp4`/`.mp3` 数量为 **`0`**。
- **本地静态验证结果**：
  - `npm run typecheck`：0 错误；
  - 全量 11 套 Node 单元测试：**133/133 PASS**（含新增 `test:video` 6/6）；
  - `npm run build`：退出码 0（耗时 `853 ms`）；`git diff --check` 通过。

### 3. 桌面微信开发者工具模拟器实测阻断（按红线立即停机汇报）

在 macOS 微信开发者工具（基础库 `3.18.1`，直接打开 `character-minigame/dist/`）中执行全链路实测时，发现严重模拟器黑屏遮挡阻断：

1. **OP 播放阶段（[phase3-01-opening.jpg](character-minigame/validation/phase3-01-opening.jpg)）**：
   - `opening-cg-1349-41537ccf1aa40ca5.mp4`（`10,170,183 B`）命中沙箱缓存（`27 ms`，MD5 校验通过），`wx.createVideo({ underGameView: true, ... })` 创建无控制台报错；
   - **异常 1**：等待 10 秒后既未触发 `onPlay` 也未触发 `onError`（`playStarted: false`，`position: 0`，因此模拟器下 OP 后台预热未触发）；
   - **异常 2**：实屏截图呈 **100% 纯黑**（仅右上角微信胶囊可见），连渲染在主屏 WebGL2 Canvas 上的极简「跳过」按钮也被完全遮挡。
2. **跳过 OP 并调用 `video.stop()` + `video.destroy()` 切入 `ROAM` 后（[phase3-02-after-op-skip-roam.jpg](character-minigame/validation/phase3-02-after-op-skip-roam.jpg)、[phase3-02-now.jpg](character-minigame/validation/phase3-02-now.jpg)）**：
   - 逻辑与 WebGL2 渲染均正常：`mode: "ROAM"`、`hasVideoInstance: false`、`street=true, cathedral=true, character=true`、`skyLoaded: true`、`fogFormat: "RGBA16F"`、`frames: 6`、`calls: 448`、`triangles: 497,558`、`glError: 0`、`partFiles: []`、控制台 0 红错；
   - 对主屏 WebGL2 `<canvas>`（`1384×618`，`hidden: false`，`display: block`）执行 `gl.readPixels` 实测采样到完整不透明 3D 街景像素：`center=[53,35,7,255]`、`fog=[149,138,118,255]`、`leftStick=[176,174,162,255]`、`bottomFloor=[123,119,108,255]`；
   - 游戏内 DOM `document.querySelectorAll('video')` 为空 `[]`；
   - **阻断现象**：尽管 WebGL2 画布正在正常输出 3D 画面，**模拟器整屏仍持续呈 100% 纯黑遮挡**，证明桌面模拟器外层原生视频宿主层在 `underGameView: true` 模式下未置底且在 `video.stop()` + `video.destroy()` 后未清除黑屏遮罩。

### 4. 未验证内容、阻塞与下一步

- **已按纪律立即停机，未静默绕过，未推进 Ending 阶段或 Phase 4**。
- **未验证**：实体手机（Android / iOS）真机下 `wx.createVideo({ underGameView: true })` 的起播、透明透出、「跳过」按钮显示与 `video.destroy()` 后回归 3D 场景的表现（桌面模拟器为 Electron 宿主模拟层，与真机原生视频层行为可能不同）。
- **待用户决策**：
  1. 直接使用当前已构建并刷新好的 `character-minigame/dist/` 在 **Android / iOS 真机**实测一次，核实 `underGameView: true` 起播、透明透出、预热与 `video.destroy()` 后是否完全正常（若真机正常，则确认属 macOS 微信开发者工具桌面模拟器的已知原生视频层缺陷）；
  2. 若真机同样复现起播失败或黑屏遮挡，再根据真机日志定位是否需调整 `await video.stop()` 后再 `video.destroy()`、尺寸置零隐藏或其他原生视频参数。

---

## 2026-12-03T14:29:07+08:00 · 桌面模拟器视频黑屏“幽灵”定性与 `AGENTS.md` 真机视频验证新规范确立

### 1. 实证结论（Android 真机日志 + `exp/video-ghost` 5.4 KB 纯原生对照实验）

- **Android 实体真机初测通过（`on_devices_log/console-1796277162180.log`）**：
  - L238–L240：`CreateVideo 检查通过, 可以播放 wxfile://usr/video/opening-cg-1349-41537ccf1aa40ca5.mp4` → `[Phase3 Video] playing: opening (underGameView=true)`；
  - L280：`[Phase3 Video] complete: kind=opening, reason=skipped`（真机上视频正确置底，左上角「跳过」按钮可见且响应点击）；
  - L305：`[Phase3 Roam] ready: street=true, cathedral=true, character=true (meshes=33, skinned=29, bones=200), glError=0`，全程 0 报错，用户目视真机视觉通过。
- **独立纯原生实验分支 `exp/video-ghost`（提交 `b44a4f0`，零 Three.js / 零 `minisheep` / 零二次 Canvas，仅 5.40 KB `game.js`）对照实证**：
  - 基线绿屏正常（`exp-01-baseline-green.jpg`）；
  - 桌面模拟器下 `underGameView: true` 仍把视频画在不透明 WebGL2 画布上方（`exp-09-after-foreground.jpg`）；
  - `await video.stop()` + `video.destroy()` 后，桌面模拟器外层黑色视频壳不从视口移除（`exp-10-after-case5-destroy-blue.jpg`：外围已变宝蓝，中央 `462×247` 黑框与 `00:00` 控件仍残留）；全屏视频时该黑框将正常渲染的 3D 场景完全遮成纯黑；
  - 仅在销毁前额外移出视口缩零（`x=-9999, width=0`）黑框才在模拟器消失（`exp-11-shrink-destroy-gold.jpg`），证实 100% 为桌面微信开发者工具模拟器原生视频宿主层缺陷，与业务代码、Three.js 及 `minisheep` 无关。

### 2. 规范更新与分支交接状态

- **更新 `AGENTS.md`**：在「游戏 UI 与触摸分发规范」与「视频过场规范（`wx.createVideo`）与模拟器/真机验证分工」明确确立：
  1. 严禁为桌面模拟器缺陷向正式代码添加 `devtools` 绕过或移出视口 hack；
  2. 所有涉及原生 `wx.createVideo({ underGameView: true })` 播放、顶层 UI 叠加与销毁切回 3D 的验收，一律通过独立临时真机验收分支（打点监控日志 + 临时触控触发 + 手机系统截屏 + 真机控制台日志）在手机真机完成，通过后仅将纯净功能分支合并至 `main`；
  3. 不涉及原生 `wx.createVideo` 的全部 UI 与交互（主标题页、加载进度页、ROAM HUD、圣坛按钮、纯黑 `ENDING_STILL`、触摸防穿透路由、视频顶层按钮的无视频静态排版）继续在微信开发者工具模拟器完成实屏截图验收。
- **当前分支状态（已恢复 `wip/phase3-video` 工作区并重构建 `dist/`）**：
  - `main`（`5c5b749`）：Phase 2.5B 真机通过基线；
  - `wip/phase3-video`（当前 HEAD）：纯净 Phase 3 正式代码（待下一会话切出 `verify/phase3-device` 完成真机全链路打点验收后合入 `main`）；
  - `exp/video-ghost`（`b44a4f0`）：归档的 5.4 KB 模拟器实验证据分支（待 Phase 3 合入后可一并删除）。


---

## 2026-12-03T14:48:00+08:00 · Phase 3 Android 真机全链路打点验收通过、纯净合入 `main` 与临时分支清理

### 1. 目标与验收执行
- 遵循 `AGENTS.md` 真机视频验收规范，从纯净 `wip/phase3-video`（`49df071`）切出临时验收分支 `verify/phase3-device`（`28917fa`），加入单行结构化打点 `[PHASE3_VERIFY]` 与 2 个临时真机触控按钮（`ROAM` 右侧「测终章」、`ENDING_CG` 左上角「跳尾声」），在 Android 实体真机（微信基础库 `3.18.1`，`1164×777`，`dpr=1.5`，WebGL2）完成全链路实测。

### 2. Android 真机日志与实屏截屏核验结果（全部通过）
- **真机控制台日志**：`on_devices_log/console-phase3.log`（全程 0 JS 红错、0 WebGL 报错、0 着色器报错）
  1. **OP 缓存命中与起播（L199、L212、L239、L271）**：`opening-cg-1349` 命中沙箱缓存（`37 ms`），`CreateVideo` 校验通过并起播（`underGameView: true`、`hasVideoInstance: true`、`glError: 0`）。
  2. **OP 后台严格串行静默预热（L272–L282）**：精确按 `saint-samuel-cathedral`（`20 ms`）→ `ending-cg-1349`（`25 ms`）→ `audrey-walk-variants`（`39 ms`）→ `backlund-street`（`90 ms`）顺序执行，并发数全程 `active: 1` / `maxConc: 1`，`done: 4`、`failed: 0`。
  3. **OP 跳过销毁与切入 `ROAM`（L291–L293、L318–L319）**：`tap_skip` 后执行纯净 `off*` → `video.stop()` → `video.destroy()`，`video_exit` 确认 `reason: "skipped"`、`hasVideoInstance: false`、`partFiles: []`、`glError: 0`；随后 `roam_ready` 确认 `street=true, cathedral=true, character=true, skyLoaded=true, meshes=33, skinned=29, bones=200, glError=0, partFiles=[]`。
  4. **Ending 起播、快进自然 `onEnded` 销毁与回归 `ROAM`（L323–L345）**：点击「测终章」命中 `ending-cg-1349` 缓存（`31 ms`）起播（`underGameView: true, glError: 0`）；点击「跳尾声」成功 `seekTo: 32`（`ok: true`），约 2 秒后触发自然 `onEnded`，`video_exit` 确认 `reason: "ended"`、`hasVideoInstance: false`、`partFiles: []`、`glError: 0`；`roam_resumed` 与 `roam_post_ending_frame` 确认 `ROAM` 立即恢复活跃渲染（`frames: 466, glError: 0, partFiles: []`），且随后再次触发 Ending 仍正常起播。
- **Android 手机系统截屏目视核验**：
  - `on_devices_log/Phase3_3.jpg`：OP 全屏正常播放，左上角「跳过」清晰透出（无「跳尾声」）；
  - `on_devices_log/Phase3_2.jpg`：OP 跳过切入 `ROAM` 后 3D 雨夜街景、体积雾、持伞奥黛丽与圣赛缪尔教堂正常渲染，无黑屏残留，右侧临时「测终章」按钮清晰可见；
  - `on_devices_log/Phase3_1.jpg`：Ending 教堂穹顶七星与红月画面正常播放，左上角「跳过」与「跳尾声」双顶层按钮清晰透出。

### 3. 纯净合入 `main`、构建校验与分支清理
- 已将**纯净 `wip/phase3-video`（`49df071`，不含任何临时 `[PHASE3_VERIFY]` 打点或临时测试按钮）**合并至 `main`（`0af13eb`）。
- 已删除临时分支 `verify/phase3-device` 与 `exp/video-ghost`。
- 在纯净 `main` 上复验：
  - `npm run typecheck`：PASS；
  - `npm test`：11 套 Node 单测 133/133 PASS；
  - `npm run build`：单主包 `dist/` 总计 `1,795.06 KB`（`dist/game.js` `985.01 KB`，上限 `4,096 KB`），`0` `.glb/.mp4/.mp3` 入包，`urlCheck: true`，无 `minigameRoot`/`miniprogramRoot`。
- 依赖变化：无新增/升级依赖。

### 4. 未验证内容与下一步
- **未验证**：Phase 4 正式 UI（`OverlayHud`、加载进度页、黑金「跳过」/「凝视圣坛」、450ms/350ms 黑场淡入淡出、纯黑 `ENDING_STILL`、`TouchRouter`、`GameApp` 与 `TitleSlot`）尚未开发。
- **下一步（停点 A2）**：等待用户回复“继续 Phase 4”后，切出 `feat/phase4-hud-gameapp` 分支进入阶段 B1。


---

## 2026-12-03T15:24:30+08:00 · Phase 4 正式 UI（`OverlayHud`）、防穿透触摸路由（`TouchRouter`）、`GameApp` 状态机与双轨验收合入 `main`

### 1. 目标与完成的改动
- 在 `feat/phase4-hud-gameapp`（`475e641`）完整实现 Phase 4 正式 UI 与顶层状态机架构，随后合入 `main`（`f1f9bde`）：
  1. **统一离屏 2D 正交 HUD（`src/hud/hud-layout.ts`、`src/hud/overlay-hud.ts`）**：
     - 采用黑金衬线视觉体系（`#000000` / `#D0B378` / `#EFE4CC`，跨端手绘字距），基于二次离屏 2D Canvas（兼容探测 `wx.createOffscreenCanvas` → `wx.createCanvas()`）→ `THREE.CanvasTexture`（`depthTest: false`、`depthWrite: false`、`toneMapped: false`），严格按需重绘并在更新时替换纹理立即释放旧纹理；450ms/350ms 黑场淡入淡出使用独立零重绘正交遮罩；
     - 承接全部正式 UI：去 IP 化仅主标题加载进度页（移除副标题与临时 `wx.showLoading`）、CG 左上角黑金细线「跳过」/ 阻塞兜底「轻触继续」/ 异常「重试 / 跳过」（删除临时 `src/video/temp-skip-overlay.ts`）、`ROAM` 右下角极淡 FPS + 圣坛双金线 `◆ 凝视圣坛 ◆`（确认左上角无 Logo）、纯黑极致留白 `ENDING_STILL`（居中 `static/return-to-1349-logo.png` + 对称「留在梦中」「再入旧梦」，仅注册外部主标题时展示「返回标题」）；
     - 同步将 `RoamStage` 与 `VideoCutsceneStage` 的加载提示文案替换为去商业 IP 专有名词的独立叙事主文案。
  2. **全局防穿透触摸路由（`src/game/touch-router.ts`）**：统一接管 `wx.onTouchStart/Move/End/Cancel`，按逻辑坐标先命中活跃 HUD 按钮并独占消费该 `fingerId` 全周期（支持多指并行隔离与按下态高亮），未命中且处于可操作 `ROAM` 态时透传 `RoamStage`，淡入淡出及加载期自动拦截输入。
  3. **顶层状态机与可插拔主标题插槽（`src/game/game-app.ts`、`src/game/title-slot.ts`、`src/game.ts`）**：
     - 统一编排 `TITLE`（默认未注册直跳）→ `OPENING_CG` → `ROAM` → `ENDING_CG`（保活 `ROAM`）→ `ENDING_STILL`；
     - 「留在梦中」秒回圣坛原位（复用原 `RoamStage` 实例、零重载），「再入旧梦」彻底 `dispose()` 后重开 `OPENING_CG` 命中缓存；统一托管 `wx.onShow` / `wx.onHide` / `wx.onWindowResize`。
  4. **新增 3 套 Node 单测并接入 `npm test`**：`scripts/test-overlay-hud.mjs`（5/5）、`scripts/test-touch-router.mjs`（5/5）、`scripts/test-game-app.mjs`（4/4）。

### 2. 依赖、包体审计与可复现命令
- 依赖变化：无新增/升级依赖。
- 在纯净 `main`（`character-minigame/`）执行 `npm run typecheck && npm test && npm run build`：
  - `tsc --noEmit`：PASS（0 错误）；
  - `npm test`：**14 套单测 147/147 PASS**；
  - `vite build`：单主包 `dist/` 总计 **`1,823.36 KB`**（`1,867,124 B`，`dist/game.js` `1,013.99 KB`，远低于 `4,096 KB` 上限），`0` `.glb/.mp4/.mp3` 入包，`urlCheck: true`，无 `minigameRoot`/`miniprogramRoot`。

### 3. 双轨实测结果
- **桌面微信开发者工具模拟器（全部非视频 UI/交互，未创建原生 `wx.createVideo`）**：
  - 人工逐张核验 7 张实屏截图：`character-minigame/validation/phase4-01-loading.jpg`（仅主标题加载页）、`phase4-02-cg-hud-static.jpg`（黑金「跳过」+「轻触继续」静态排版）、`phase4-03-cg-error-static.jpg`（异常「重试 / 跳过」）、`phase4-04-roam-spawn.jpg`（ROAM 出生点、右下角 `24 FPS`、无左上角 Logo）、`phase4-05-altar-prompt.jpg`（教堂圣坛 `◆ 凝视圣坛 ◆`）、`phase4-06-ending-still.jpg`（纯黑居中 Logo + 对称双按钮无副题无返回标题）、`phase4-07-stay-dream-roam.jpg`（「留在梦中」秒回圣坛原位 `samePose: true`、`45 FPS`）；
  - 圣坛按钮防穿透拖动手势实测：`penetrated: false`（`[0, 1.12, -71.2]`、`yaw=0`、`pitch=0.08` 零偏移）；
  - 控制台 0 红错，全流程 `glError === 0`、`partFiles: []`。
- **Android 实体真机（临时分支 `verify/phase4-device` `e2a0ba6`，日志 `on_devices_log/Phase4.log`，微信基础库 `3.18.1`，`1164×777` WebGL2）**：
  - L199/L238/L243/L282–287：冷启动直进 `OPENING_CG` 播放（`underGameView: true, glError: 0`）→ 点击黑金「跳过」正常销毁并进入 `ROAM`（`hasVideo: false, partFiles: [], glError: 0`）；
  - L286–331：去 IP 化加载进度流转正常，`roam_ready` 确认 `roamSeq: 1, street=true, cathedral=true, character=true, skyLoaded=true, topLeftLogo=false, glError=0, partFiles=[]`；
  - L335–350：进入圣坛触发 `nearAltar: true, altarBtn: true` → 点击「◆ 凝视圣坛 ◆」保活 `ROAM`（`hasRoam: true, roamSeq: 1`）并切入 `ENDING_CG`（`underGameView: true, glError: 0`）→ 自然播完（`reason: "ended"`）进入 `ENDING_STILL`（`logoLoaded: true, showReturnTitle: false, glError: 0, partFiles: []`）；
  - L351–353：点击「留在梦中」秒回圣坛原位（复用 `roamSeq: 1`, `pos: [-0.21, 1.12, -72.12]`, `yaw: 0.04`, `glError: 0`）。
  - 备注观察：OP 跳过销毁瞬间（L289–290）`WAGame.js` 出现 1 次非阻断内部 Promise 警告 `updateVideoPlayer:fail:got 'null' when get view by the given viewId`（不影响渲染与后续流转，`glError` 始终为 `0`，Ending 自然结束时无此警告）；本次真机日志止于「留在梦中」回位，「再入旧梦」彻底 `dispose()` + 重开 OP 链路已由 `scripts/test-game-app.mjs` 单测覆盖。

### 4. 分支收口与下一步
- 已将纯净 `feat/phase4-hud-gameapp` 合入 `main`，已删除临时真机验证分支 `verify/phase4-device`，并刷新微信开发者工具 `character-minigame/dist/`。
- **未验证 / 后续可选**：真机补测一次「再入旧梦」按钮实操、iOS 真机全链路抽检、以及后续正式主标题美术通过 `src/game/title-slot.ts` 接入与微信小游戏提审前性能/合规终检。


---

## 2026-12-03T17:07:30+08:00 · Phase 4 终章收口：实现交互式雾雨主标题系统（三独立页）与 3 槽本地自动存档并完成模拟器实屏验收

### 1. 用户目标与完成的改动

- **主标题视觉与 Logo 合规资产处理**：
  - 按用户要求采用新上传的立体浮雕古铜金「文珏游戏」PNG 原图（`2000×666` RGBA）：执行去绿边溢色（清除全部 `1,289` 像素绿色色键残边至 `0` 残留）、紧裁透明边距并 Lanczos 下采样至 `512×111` 透明 PNG，母版存至 `art-source/return-to-1349/logo-wenjue-game-embossed.png`，小游戏静态资源写入 `character-minigame/static/wenjue-game-logo.png`（`81.76 KB`）；
  - 按用户要求将 `HOME` 页 Logo 展示尺寸调整为原方案的 **1/2**（`maxW: 176, maxH: 44`，横屏 `923×412` 下实绘 `176×38`）；`ENDING_STILL` 终章定格页保持原 `static/return-to-1349-logo.png`（`50.33 KB`）不变。
- **模块 1：交互式 WebGL2 雾雨氛围层（`src/title/title-atmosphere.ts`）**：
  - 实现 0 外部模型/贴图、0 FBO 的底层全屏氛围渲染：`#06080b → #0c1218` 暗夜底幕 + 双层低速流动 FBM 1349 黄黑雾霭 + 远景低透明度煤气灯古铜金 `#d0b378` 呼吸晕光（仅光晕无灯具）+ 电影级暗角与暗部胶片颗粒；叠加 `144` 条分视差半透明斜雨丝（`THREE.LineSegments`）与 `36` 颗慢速飘移雾尘微粒（`THREE.Points`）；
  - 维护 `8` 槽 `vec4(uv.x, uv.y, strength, radius)` 触摸轨迹环，仅响应 `TouchRouter` 透传的空白区触控（命中按钮的手指严格拦截不透传），在触点半径内平滑压低雾密度、施加径向外推扰动并排斥淡化附近雨丝与微粒，松手后在约 `1.8–2.5s` 内指数衰减合拢；切离 `TITLE` 时立即停止渲染并释放 GPU 资源。
- **模块 2：三独立全屏页面（`src/title/title-layout.ts`、`src/title/title-screen.ts`）**：
  - 严格遵守维多利亚暗黑古铜金细线体系（`2px` 微圆角、双层细线框、微菱形 `◆`、宽字距宋体、无毛玻璃/无光球/无扫光/无弹窗抽屉），动态适配横屏 `safeArea` 与右上角微信胶囊避让；
  - `HOME`：仅居中 1/2 尺寸浮雕「文珏游戏」Logo + 左右对称双键（`◆ 步入梦境 ◆` 切 `ARCHIVE`、`关于作品` 切 `ABOUT`），无副标题、无版本号、无健康游戏忠告；
  - `ARCHIVE`：左上安全区 `← 返回` + 居中页眉 `梦境档案` + 横向三列等宽 `档案 Ⅰ / Ⅱ / Ⅲ`（空槽 `◇ 空白梦境 / 轻触开启新程`，已有槽双金框 + 最近槽 `◆` + 阶段自动映射 + `MM-DD HH:mm` + `调查进度 X / 10` 及 `2px` 古铜金进度条）；原地无浮层删档（`抹去` → `确认抹去 #d48c78 / 取消`，点空白/返回自动取消确认态）；
  - `ABOUT`：双栏典籍排版（左栏作品与作者信息 + 中文避头点换行；中线 `1px` 古铜金竖线；右栏技术致谢 + `GitHub` / `Email` 细线可点复制行，调用 `wx.setClipboardData` 与 `wx.showToast`）；
  - 震动边界：仅 `TITLE` 域全部有效按钮调用 `wx.vibrateShort({ type: 'light', fail: () => {} })`（外包 `try/catch`），游戏内（`CG_PLAYING` / `ROAM` / `ENDING_STILL`）0 震动且不新增按钮。
- **模块 3 & 4：3 槽同步自动存档、世界状态完整还原与底层管线扩展**：
  - 新增 `src/game/save-store.ts`（`return_to_1349_saves_v1`，支持注入存储适配器、严格 schema/坐标/`NaN`/未知线索校验与损坏 JSON 安全降级）；
  - 补齐 `StormCutscene.restoreCompleted()`、`CathedralController.restoreUnlockedOpen()`、`CathedralCutscene.restoreCompleted()`、`SceneAudio.onClueConfirmed / exportProgress / restoreProgress` 与 `RoamScene` / `RoamStage` 的 `exportWorldSnapshot` / `applyWorldSnapshot` 及移动/停步/里程碑自动存盘触发；
  - 最小化扩展 `src/game/touch-router.ts`（`onBackgroundTouch`）、`src/game/title-slot.ts`、`src/hud/overlay-hud.ts`（`transparentBackground` 透出与 `invalidateTitle()`）、`src/game/game-app.ts`（激活槽位管理、空槽播 `OPENING_CG` vs 已有槽跳过开场 CG 直入 `ROAM` 还原世界、三重同步落盘、终章三键联动）与 `src/game.ts`（冷启动默认注册 `TitleScreen`）。
- **新增 2 套 Node 单元测试并接入 `npm test`**：`scripts/test-save-store.mjs`（5/5）、`scripts/test-title-screen.mjs`（6/6）。

### 2. 依赖、包体体积审计与可复现命令

- 依赖变化：无新增或升级 npm 依赖。
- 可复现校验命令（`character-minigame/`）：
  ```bash
  npm run typecheck
  npm test
  npm run build
  ```
- 实测结果：
  - `tsc --noEmit`：PASS（0 错误）；
  - `npm test`：**16 套单测 158/158 PASS**；
  - `vite build`：单主包 `dist/` 共 `12` 文件，总计 **`1,954.35 KB`**（`2,001,253 B`，远低于 `4,096 KB` 主包上限）；其中 `dist/game.js` `1,039.45 KB`、`dist/static/wenjue-game-logo.png` `81.76 KB`、`dist/static/return-to-1349-logo.png` `50.33 KB`；`0` 个 `.glb/.mp4/.mp3` 入包；`urlCheck: true`，无 `minigameRoot` / `miniprogramRoot`。

### 3. 微信开发者工具模拟器实屏验收结果（无 `wx.createVideo` 链路）

- 在微信开发者工具（`character-minigame/dist/`，基础库 `3.18.1`，WebGL2，`923×412`）完成全流程实屏截图人工读图与运行时快照核查：
  1. `validation/title-01-home.jpg`：`HOME` 初始页——1/2 尺寸浮雕古铜金「文珏游戏」Logo 清晰无绿边、无副标题无版本号无健康忠告、对称双键与底层雾雨氛围层次自然、右上角完整避让微信胶囊；静态帧 `redrawCount` 保持恒定（0 空转重绘）；
  2. `validation/title-02-home-swipe.jpg`：空白区划动触发雾霭拨散与雨丝局域淡化，无霓虹光圈，不触发任何按钮；
  3. `validation/title-03-archive.jpg`：`ARCHIVE` 3 槽页——`档案 Ⅰ`（`教堂已启`、`调查进度 7 / 10`、进度条、右上 `◆`）、`档案 Ⅱ`（`浓雾街巷`、`调查进度 4 / 10`）与 `档案 Ⅲ`（`◇ 空白梦境`）三列均衡，顶部避让胶囊；
  4. `validation/title-04-archive-delete-confirm.jpg`：点击 `抹去` 后原地切换 `确认抹去`（`#d48c78`）与 `取消`，无弹窗遮罩；
  5. `validation/title-05-about.jpg`：`ABOUT` 双栏独立页——中轴细金竖线、左栏中文标点无行首孤字、右栏 `GitHub` / `Email` 复制行排布整洁；
  6. `validation/title-06-roam-restored.jpg` & `validation/title-06b-ending-still.jpg`：从 `ARCHIVE` 点击已有进度 `档案 Ⅰ` 成功跳过 `OPENING_CG`（`videoState: "idle"`）直入 `ROAM` 并完整还原圣坛坐标 `[0, 1.12, -71.2]`、`weatherMode: "rain-only"`、`fogEnabled: false`、`rainIntensity: 1`、`doorMode: "always-open"`、`litStars: 7`、`heardClueCount: 7` 与 `◆ 凝视圣坛 ◆`（`45 FPS`）；随后进入 `ENDING_STILL` 确认仍使用原 `static/return-to-1349-logo.png`，且左上角 `返回标题` 正常返回 `HOME` 并将 `档案 Ⅰ` 更新为 `终章余响`；
  - 控制台错误检索结果为空（0 红错），全流程 `glError === 0`、`partFiles: []`。

### 4. 未验证边界与下一步

- **留待手机真机手测的边界**：
  1. 实体 Android / iOS 手机上 `wx.vibrateShort({ type: 'light' })` 在主标题域内的实际触感强度与静音/系统震动开关表现；
  2. 实体手机上通过微信小游戏隐私协议配置后的 `wx.setClipboardData` / `wx.showToast` 实际弹出体验；
  3. 实体手机真机完整闭环：空槽开新档播放真实 `OPENING_CG`（`wx.createVideo` + `underGameView: true`）→ 漫步自动存盘 → 切后台/强杀重进后从 `ARCHIVE` 读档跳过 OP 直入 `ROAM` → 圣坛触发 `ENDING_CG` → `ENDING_STILL` 三键联动（含「返回标题」与「再入旧梦」重置当前槽位）。


---

## 2026-12-04T10:29:42+08:00 · 修复华为 Maleoon 910（FP16 `mediump`）主标题页左下角高频闪烁框 Bug

### 1. 故障定位与真机实证

- **现象**：仅在华为手机（Mate 60 `BRA-AL00` / HarmonyOS 4.x 微信，GPU `Maleoon 910`）主标题页左下角出现高频闪烁矩形框，且框外整屏背景呈纯黑 `[0, 0, 0]`；小米 Android（Adreno）与微信开发者工具模拟器（即使选华为机型，底层仍为桌面 GPU FP32）均不复现。
- **源码级根因**：`character-minigame/src/title/title-atmosphere.ts` 是全工程唯一手动声明 `precision mediump float;` 的着色器（覆盖了 Three.js 默认注入的 `highp`）；在 `FOG_FRAGMENT_SHADER` 第 171 行将大像素坐标传入 `hash21(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0)` 后，内部 `p * vec2(123.34, 456.21)` 在 `Maleoon 910` 实际 FP16 管线（上限 `65504.0`）下溢出为 `+Inf → fract(+Inf) = NaN → clamp(col + NaN) = 0`，仅左下角 `x < 531.08 - c`、`y < 143.58 - c` 存活渲染出原雾底，并随 `c = fract(uTime * 17.3) * 100.0` 以 `17.3 Hz` 高频伸缩闪烁。
- **临时分支 `exp/harmony-title-probe` 真机实验实证（已删除临时分支）**：
  - 保留 `precision mediump float;` 不动，仅将 L171 `grain = 0.0` 后，华为真机实拍 [on_devices_log/huawei.jpg](on_devices_log/huawei.jpg) 左下角闪烁框完全消失、全屏纯黑占比由 `91.5%–98.5%` 归零至 `0.0%`、完整雾底恢复；
  - [on_devices_log/console-huawei.log](on_devices_log/console-huawei.log)（L199、L213）实测 `glRenderer: "Maleoon 910"`、`buf: "1242x562"`（与用 FP16 上限 `65504.0` 反推的 `1244×562` 仅差 2 像素 / `0.16%`）、首帧 `glError: 0`；同时实证该机驱动虚报 `medF: ["127","127","23"]` 且微信上报 `platform: "android", system: "Android 12"`，确认必须走全平台通用着色器修复，而非平台/精度探测特判。

### 2. 完成的改动（直接修复于 `main`）

- **`character-minigame/src/title/title-atmosphere.ts`**：
  1. 移除 `FOG_FRAGMENT_SHADER`、`RAIN_FRAGMENT_SHADER`、`MOTE_FRAGMENT_SHADER` 三处多余的 `precision mediump float;` 覆盖声明，恢复与全项目一致的 Three.js 默认 `highp`；
  2. 将 `hash21` 替换为小乘数、有界中间值的 FP16 安全哈希（`vec3(0.1031, 0.1030, 0.0973)` + `19.19`）；
  3. 将胶片颗粒改为与 `src/roam/fog-shaders.ts` 同源的 **Interleaved Gradient Noise (IGN)** 并先用 `mod(gl_FragCoord.xy, 256.0)` 折叠像素坐标，使全部中间值 `< 275.0`（即使在纯 FP16 硬件上亦距 `65504` 有 >200 倍安全裕量）。
- **`character-minigame/scripts/test-title-screen.mjs`**：
  - 新增第 7 项回归单测，锁定 `title-atmosphere.ts` 不得重新引入 `precision mediump float` 或未折叠的 `hash21(gl_FragCoord...)`。

### 3. 依赖、包体审计与可复现命令

- **依赖变化**：无新增或修改 npm 依赖。
- **可复现校验命令（`character-minigame/`）**：
  ```bash
  npm run typecheck
  npm test
  npm run build
  ```
- **产物审计（`character-minigame/dist/`）**：
  - 共 `12` 个文件，单主包合计 **`1,954.75 KB`**（`2,001,668 B` ≤ `4,096 KB` 主包上限），其中 `dist/game.js` `1,039.86 KB`（`1,064,813 B`）；`.glb`/`.mp4`/`.mp3` 入包数量为 **`0`**。

### 4. 实际检查结果

- **类型检查与构建**：`npm run typecheck` 0 错误；`npm run build` 退出码 0（耗时 `744 ms`）；`git diff --check` 通过。
- **全量 16 套 Node 单元测试（159/159 PASS）**：含新增的 `test:title-screen` 第 7 项 FP16 防溢出回归测试（`7/7 PASS`）。
- **微信开发者工具模拟器实测（打开 `character-minigame/dist/`）**：
  - 实屏截图人工读图核验：全屏 1349 黄黑雾霭、煤气灯微晕、斜雨丝、浮雕「文珏游戏」Logo 与双按钮完整清晰，无黑块无色带；
  - 控制台错误检索返回空（0 红错）；沙箱 `phase4-report.json` 实测 `mode: "TITLE"`, `isWebGL2: true`, `glError: 0`, `redrawCount: 1`。

### 5. 未验证边界与下一步

- **待真机终验**：请在华为 Mate 60（`BRA-AL00` / `Maleoon 910`）真机上使用当前刷新好的 `character-minigame/dist/` 扫码预览一次，确认保留新胶片颗粒与新哈希后的正式修复版在真机上无左下角闪烁框、全屏雾气正常显示且划动拨雾顺畅。

---

## 2026-12-04 15:36 (+08:00)｜修复小米真机雨夜无雾场景 16-bit 默认帧缓冲 Z-fighting（复用 24-bit 离屏 FBO）

### 1. 用户目标与根因定位实证

- **现象**：小米真机（`Xiaomi 25091RP04C` / Android 17 / `Adreno (TM) 830` / 微信基础库 `3.18.1`）在暴雨散雾后的雨夜无雾场景中，亮灯暖色窗户、暗窗横档与远处墙脚出现近细远粗的斜向黑白光栅条纹（[on_devices_log/render/render1.jpg](on_devices_log/render/render1.jpg) ~ `render4.jpg`），桌面微信开发者工具模拟器未复现。
- **临时实验分支实证（`exp/xiaomi-zfighting`，已清理）**：
  - **实验 1（基线诊断）**：[on_devices_log/render/console-1.log](on_devices_log/render/console-1.log) 实测小米真机主屏默认帧缓冲 `depthBits: 16`、`stencilBits: 0`、`contextAttrs: { depth: true, stencil: false, antialias: false, alpha: true }`、`glError: 0`；桌面模拟器为 `depthBits: 24`。有雾阶段 `GroundFog` 渲染到带 24-bit `THREE.DepthTexture(..., THREE.UnsignedIntType)` 的离屏 FBO 故正常；暴雨散雾后切回 16-bit 默认帧缓冲即暴露 Z-fighting。
  - **实验 2（A/B 单一变量实测）**：同机位、同 `camera.near = 0.06`、无 `polygonOffset` 下实时切换默认 16-bit 帧缓冲（[on_devices_log/render/renderA.jpg](on_devices_log/render/renderA.jpg)，`59 FPS`，亮窗与暗窗横档布满条纹）与自建 24-bit FBO + 轻量全屏 blit（[on_devices_log/render/renderB.jpg](on_devices_log/render/renderB.jpg)，`62 FPS`，条纹与噪点 100% 消失），[on_devices_log/render/console-2.log](on_devices_log/render/console-2.log) 全程 `glError: 0`。

### 2. 完成的改动（仅实施主修复于 `main`）

- **`character-minigame/src/roam/fog-shaders.ts`**：新增极简 `blitFragment`（采样 `sceneColor` 并执行 `#include <tonemapping_fragment>` 与 `#include <colorspace_fragment>`）。
- **`character-minigame/src/roam/ground-fog.ts`**：
  - 将 `targets` 拆分为独立的 `sceneTarget`（含 24-bit `DepthTexture`）与 `fogTarget`；
  - 暴雨散雾后（`cleared === true` 或 `density <= 0`）释放不再使用的低分辨率 `fogTarget` 与 3D `noiseField` 纹理，跳过体积雾光线步进与双边上采样，仅保留 `sceneTarget` + 轻量 `blitFragment` 输出至屏幕，确保 16-bit 默认帧缓冲机型全场景保持 24-bit 深度精度；
  - `dispose()` 同步释放 `blit` 材质与两个目标。
- **`character-minigame/scripts/test-storm-cutscene.mjs`**：更新第 10 项断言，校验散雾后跳过体积雾 Pass、释放 `fogTarget`（`resolution === undefined`），同时保留 24-bit `DepthTexture` 场景 FBO + blit 2-pass 输出。

### 3. 依赖、包体审计与可复现命令

- **依赖变化**：无新增或修改 npm 依赖。
- **可复现校验命令（`character-minigame/`）**：
  ```bash
  npm run typecheck
  npm test
  npm run build
  ```
- **产物审计（`character-minigame/dist/`）**：
  - 共 `12` 个文件，单主包合计 **`1,956.37 KB`**（`2,003,323 B` ≤ `4,096 KB` 主包上限），其中 `dist/game.js` `1,041.47 KB`（`1,066,468 B`）；`.glb`/`.mp4`/`.mp3` 入包数量为 **`0`**。

### 4. 实际检查结果

- **类型检查与构建**：`npm run typecheck` 0 错误；`npm run build` 退出码 0（耗时 `812 ms`）。
- **全量 16 套 Node 单元测试**：全部 PASS（含 `test:sky-fog` 10/10 PASS 与更新后的 `test:storm` 19/19 PASS）。
- **微信开发者工具导入**：已通过 CLI 打开 `character-minigame/dist/`，便于直接预览与上传。

### 5. 未验证边界与下一步

- 正式纯净构建 `character-minigame/dist/` 与实验 2 的 FBO 路径渲染核心一致，可直接由开发者在小米真机做快速复核或提审上传；暂未单独测试渲染器 `stencil: true` 是否可使宿主主屏升级为 `DEPTH24_STENCIL8`（当前 24-bit 离屏 FBO 方案不依赖宿主默认帧缓冲行为，已覆盖全机型）。
