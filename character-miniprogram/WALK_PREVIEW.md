# 奥黛丽 · 第三人称街景漫游

默认入口仍为 `pages/index/index`，原生横屏小程序 WebGL2 Canvas。奥黛丽从贝克兰德南巷出生，左侧摇杆移动，右侧拖动环绕镜头。角色走动与转身时，镜头只跟随位置，保留玩家选定的水平角与俯仰角。

当前 Canvas 铺满横屏，不再保留上下介绍栏。左上角为透明暖象牙色 `Return to 1349` Logo，宽 120 逻辑像素；右下角为约 12px 的实时 FPS，每半秒更新。两者与摇杆一起绘制在 WebGL HUD 中，不增加可拦截触摸的覆盖元素；按 `wx.getWindowInfo().safeArea` 留边距。源 Logo 保留于 `../art-source/return-to-1349/logo-return-to-1349.png`，裁边和透明背景清理后的全尺寸图保留于 `assets/return-to-1349-logo.full.png`，480 像素宽的打包副本位于 `src/sub-pack-2/roam/static/return-to-1349-logo.png`。

本轮全屏布局的构建、模拟器画面和页面触控入口样本检查已通过，证据见 [全屏验收报告](validation/fullscreen-validation.json) 与 [模拟器预览](validation/fullscreen-preview.jpg)。触点样本通过既有 `Page.forwardCanvasEvent` 输入实际运行场景；不将其等同于手机物理触摸。本轮全屏 UI 的真机安全区和实际双指操作待验证，此前 COS 跨网验收成功记录保持独立。

## 小程序运行（默认 COS）

在本目录执行 `npm run build`，然后在微信开发者工具编译首页。角色与街景首次从腾讯云 COS 下载并保存本地文件，后续冷启动优先复用，无需本机模型服务。微信 downloadFile 合法域名、实际 URL、缓存流程和跨网验收见 [COS 接入说明](COS_DEPLOYMENT.md)。

## 本机浏览器预览与局域网资源联调

在 `character-miniprogram/` 中，分别在两个终端运行：

```bash
npm run model:serve
```

```bash
npm run build
# 或 npm run dev 持续监听
npm run open
```

开发者工具导入本目录；`project.config.json` 指向 `dist/`。已打开项目可直接重新编译。模型服务默认只监听 `127.0.0.1:8766`，须保持运行。

- 小程序：首页即为可操控漫游。
- 浏览器共用运行逻辑检查：<http://127.0.0.1:8766/roam>。
- 原动作资产验收：<http://127.0.0.1:8766/review>。
- 原街景六机位验收：<http://127.0.0.1:8766/backlund>。

## 操作与参数

左侧 45% 区域按下后出现浮动摇杆，半径 52 px，死区 12%，按推杆幅度改变速度。每帧用镜头当前水平角将摇杆方向投影到地面；上下左右和斜向均可移动。左右触点按 identifier 独立追踪，跨过屏幕中线不会换手；抬指、取消、隐藏页面与尺寸改变会正确清除对应输入。

右侧拖动水平环绕 360°，俯仰限于 **-8°～65°**，默认 18°，松手后不复位。镜头正常距离 4.2 m、目标高度 1.45 m；遇障碍立即缩短距离，离开后平滑恢复。过近时淡化角色以减轻遮挡。速度 1.25 m/s、转向平滑系数 10；参数集中于 `src/sub-pack-2/roam/helpers/roam-controller.ts` 的 `ROAM_SETTINGS`。

角色按碰撞后实际水平位移平滑转向并决定动画：移动时沿用 `Walk_Swing → Walk_Lift → Walk_Outward`，每完整 2 秒步态换段；停下或完全被墙挡住时混合回 `Idle`。贴墙滑动时继续行走。行走动画时间随实际速度缩放；不会通过修改持伞挂点制造动作。

## 资产与碰撞

- 角色：`../art-source/audrey-walk-variants/audrey-walk-variants.glb`，18,073,824 字节；200 根骨骼、4 个 clip。模型默认正前方 +Z，保留米制比例与水平原点，仅将 Idle 鞋底对齐地面。
- 街景：`../art-source/Backlund/backlund-street.glb`，61,850,244 字节；静态街景不含角色、灯光、相机或动画。原 GLB / Blender 文件均未修改。
- 出生点：Three.js `(-2.9, 0.16, 14)`，朝北（-Z）；开场镜头在角色背后。
- 碰撞：`src/sub-pack-2/roam/assets/backlund-collision.json`，68 个凸多边形实体，包括店铺斜角、22 号两翼和退入门、排屋及围栏、5 根路灯、3 个木桶与街道端部。代理按制作脚本和布局设置；属于主要沿线的简化碰撞，不逐面覆盖所有装饰、屋顶、教堂或伞面。
- 地面：实际最终街景 GLB 中道路、路缘、人行道与基金会低台阶的 1,542 个朝上水平三角面，空间网格查询；允许单步上升不超过 0.24 m，缺少地面时阻止越界。
- 角色半径 0.27 m。水平位移在落位前连续扫掠，最早接触后投影到墙面切向，支持斜向滑动。地面检查按不超过 0.08 m 分步；长帧最多推进 0.1 s。

重建碰撞数据（从项目目录运行）：

```bash
node scripts/build-roam-collision.mjs
node scripts/test-roam.mjs
```

生成器记录源街景 SHA-256，回归检查会核对源模型。模型服务仍为明确路径白名单，不提供项目树或私密配置。新增代码使用现有 Three.js r172 与 TypeScript / Vite 依赖，无安装或升级。

## 检查与诊断

- `validation/roam-logic.json`：输入角色分配、分别抬指/取消、镜头角度、帧时间、挡停/滑动/绕角、路线、地面与镜头避障检查。
- `validation/roam-browser.json`：真实两份 GLB + 同一份生产 `RoamScene`，合成触点 ID 驱动的实际 Mixer 和完整路线检查；不等同于手机双指实测。
- `validation/roam-wechat.json`：微信开发者工具编译和实际画面观察；不等同于真机验收。
- 完整 `tsc --noEmit` 仍有上游粒子示例的三处既有导入错误；生产构建通过。详情见开发日志。

开发者工具 AppService Console 可读取：

```js
getCurrentPages()[0].preview.report()
```

报告包含角色位置/朝向、镜头 yaw/pitch、触点 ID、实际速度、碰撞状态、动画片段/周期、加载状态和渲染计数；`viewport` 给出真实 Canvas 矩形和相机宽高比，`hud` 给出安全区排版、FPS 文字及更新次数。触点继续使用 Canvas 实际矩形换算，不依赖原有顶部 44px 栏位。页面隐藏停止循环并清空输入；恢复后等待新触控。卸载中止请求并释放几何、材质、贴图、骨架、Mixer、HUD 和渲染器；迟到的解析结果也会释放。

## 用户真机验收

COS 接入后的本次跨网验收，用户已反馈「验收成功」。这一结果与此前局域网验收分别记录，详见 [COS 接入说明](COS_DEPLOYMENT.md)；手机型号、具体 4G/5G 类型及性能数据尚未提供。

用户此前已反馈“局域网验证成功”。手机型号、双指/碰撞各项操作与性能数据尚未单独提供。当前两份 GLB 已由用户上传 COS，普通构建使用云端地址。若需临时改为手机和电脑同一 Wi-Fi 下的本机资源联调：

```bash
npm run roam:lan
# 多网卡时指定本机物理网卡地址
npm run roam:lan -- --host 你的电脑网卡IP
```

此命令选取物理网卡 IPv4，默认端口 8767，先将两份模型地址编译进产物，再在该网卡启动原白名单资源服务。保持命令运行，在开发者工具重新编译后使用真机调试；手机浏览器可先打开终端输出的 `/roam` 地址检查连通性。该地址也能用于电脑模拟器。

最近重启后的联调地址为 `http://192.168.43.225:8767/roam`（en0 网卡，换网后须重新运行）。这不是云端部署；用户已确认局域网验证成功，具体操作与性能验证仍按下述清单验收。当前既有开发工具域名校验设置未修改，HTTP 联调不作为正式域名配置。防火墙、VPN 局域网限制和校园网客户端隔离可能影响手机访问，本次未修改这些系统设置。

本机 Homebrew Node 26.13.1 当前存在 llhttp 链接与 simdjson 动态库缺失，已使用开发者工具自带 Node 22.16.0 完成最终构建和检查，未修复系统安装。若 `npm` 因相同问题无法启动，在项目目录可使用：

```bash
ELECTRON_RUN_AS_NODE=1 /Applications/wechatwebdevtools.app/Contents/MacOS/Electron scripts/preview-lan.mjs
```

默认 COS 地址配置在 vite.config.ts；需要切换其他资源域名时，可同时覆盖两份模型 URL 后重新构建：

```bash
WALK_MODEL_URL='https://你的资源域名/audrey-walk-variants.glb' \
STREET_MODEL_URL='https://你的资源域名/backlund-street.glb' \
npm run build
```

尚未发布小程序；COS 已由用户上传，接入与验证记录见 COS 接入说明。完整街景仍约 59 MiB、无 LOD；手机下载、显存、温升和帧率须实际测量。

验收路线：南巷北行，绕过店铺斜角及街角路灯，向西到 22 号对面，再穿过道路靠近门牌。重点检查持续推上并同时转镜头、分别松开任一指、触控取消、正面挡停、斜向贴墙、绕角后的行走恢复与镜头遮挡。用户反馈后再追加真实设备、结果与问题记录。


雨丝、灯光和音频记录见 [NIGHT_EFFECTS.md](NIGHT_EFFECTS.md)；后续接入的阴云夜空、贴地雾与原生路线验收见 [SKY_FOG.md](SKY_FOG.md)。
