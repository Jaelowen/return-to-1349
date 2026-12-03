# Return to 1349（微信小游戏）

运行于移动端 WebGL2 的第三人称雨夜探索**微信小游戏**（横屏单入口，原生 Canvas + Three.js）。个人非商业独立作品，无登录、无广告、无内购。

玩家在 1349 年末被黄黑色浓雾吞没的维多利亚风格雨夜街巷中执伞漫步，循着空间中的线索声场穿过街区、见证风暴驱雾与教堂开启，最终步入教堂圣坛完成探索。

## 核心特性

- **交互式雾雨主标题系统**：底层采用 0 外部贴图 / 0 FBO 的 WebGL2 FBM 浓雾、远景暖晕、斜雨丝与雾尘粒子实时渲染，空白区支持指尖划动拨雾散雨（~2 秒平滑合拢）；提供**主标题 / 梦境档案 / 关于作品**三大独立全屏页，遵循暗黑古铜金细线排版并适配横屏安全区与胶囊避让。
- **3 槽本地自动存档与世界还原**：基于 `wx.setStorageSync` / `wx.getStorageSync` 同步落盘，支持空槽开启新程、已有槽跳过开场过场直入 3D 场景并完整还原角色位姿、已听线索进度（`X / 10`）、风暴后雨夜天气、教堂常开大门与七星状态；支持原地无浮层删档。
- **第三人称 3D 漫步与实时光影**：左摇杆按镜头朝向移动、右侧滑动环绕视角；连续凸体碰撞与贴墙滑动、镜头避障；200 根骨骼持伞待机与三段行走动画平滑切换；深度感知体积雾、煤气灯雨夜灯光、雷雨驱雾过场与教堂七星点亮过场。
- **空间声场与线索叙事**：28 路腾讯云 COS 空间音频（街巷环境、10 条叙事线索、风暴与教堂过场、祈祷厅室内底噪）+ 6 路包内雨声与脚步短 WAV，触发第 5 线索风暴驱雾与第 7 线索教堂开启事件。
- **过场影像与统一离屏 2D HUD**：使用 `wx.createVideo({ underGameView: true })` 承载开场/终章过场与后台串行静默预热；全游戏 UI 通过离屏 2D Canvas → `THREE.CanvasTexture` 正交叠加层按需重绘，配合全局防穿透触摸路由。
- **轻量单主包 + COS 持久化缓存**：打包产物约 `1.95 MB`（远低于微信小游戏 `4 MB` 主包上限）；GLB 3D 模型、MP4 过场视频与空间音频全部经腾讯云 COS 分发并缓存至 `wx.env.USER_DATA_PATH`（带版本、字节数与 MD5 校验及 `.part` 清理）。

## 目录结构

- `character-minigame/`：当前唯一活跃的微信小游戏工程（源码、构建配置、静态资源、16 套 Node 自动化单测与验证报告）。
- `art-source/`：角色建模、街景、教堂、过场影像与音频制作源工程（大型未提交中间素材保留在本地）。
- `threejs-miniprogram/`：早期历史适配库源码参考（保留原始 LICENSE，不参与当前构建）。
- `MINIGAME_DEVELOPMENT_LOG.md`：小游戏阶段完整开发日志、包体审计与真机/模拟器验收记录。

> 注：早期微信小程序历史工程（`character-miniprogram/`）已归档并移出远端仓库主线，项目全面以 `character-minigame/` 微信小游戏形态维护。

## 快速开始

### 1. 安装依赖、测试与构建

```bash
cd character-minigame
npm ci
npm run typecheck
npm test
npm run build
# 开发监听模式：npm run dev
```

### 2. 在微信开发者工具中运行

1. 先执行 `npm run build` 生成 `character-minigame/dist/`。
2. 在微信开发者工具中选择**小游戏**模式，**直接导入构建产物目录 `character-minigame/dist/`**（不要导入外层目录）。
3. 在微信公众平台小游戏后台 **开发管理 → 开发设置 → 服务器域名** 中，将远程资源域名加入 `downloadFile` 合法域名：
   - `https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com`

### 3. 模拟器与真机验证说明

- 非视频页面与交互（主标题三页、交互式雾雨、3 槽存档读写与还原、3D 街景/教堂漫步、HUD、终章定格页）可在桌面微信开发者工具模拟器中直接验收。
- 涉及原生 `wx.createVideo({ underGameView: true })` 的开场/终章过场播放、顶层「跳过」按钮透出与销毁切回 3D 场景，需使用手机真机预览实测（桌面模拟器原生视频层存在宿主置顶与销毁残留黑屏限制）。

## 固定依赖与验收基线

- **核心依赖**（以 [character-minigame/package-lock.json](character-minigame/package-lock.json) 为准）：
  - `three@0.172.0` / `@types/three@0.172.0`
  - `@minisheep/three-platform-adapter@2.0.4`（小游戏入口 `@minisheep/three-platform-adapter/wechat-game`）
  - `@minisheep/mini-program-polyfill-core@1.1.4`
  - `vite@6.4.6`、`typescript@5.7.3`、`vite-plugin-glsl@1.3.1`
- **验收状态**：
  - `npm run typecheck`：0 报错
  - `npm test`：16 套自动化单测 **158 / 158 PASS**
  - `npm run build`：单主包 `dist/` 共 12 个文件，总计 **`1,954.35 KB`**（`dist/game.js` `1,039.45 KB`、`0` 个 `.glb/.mp4/.mp3` 入包、`urlCheck: true`）
  - 已完成微信开发者工具模拟器非视频全流程实屏验收，以及 Android 真机 WebGL2 漫步、空间音频、视频过场与 HUD 状态机核心链路实测（详见 [MINIGAME_DEVELOPMENT_LOG.md](MINIGAME_DEVELOPMENT_LOG.md)）。

## 致谢与许可

- 特别致谢微羊（[@minisheep](https://three.minisheep.cn/)）提供的 Three.js 微信小游戏适配层与构建插件支持（参考模板：[threejs-miniprogram-template / wechat-game-ts](https://github.com/minisheeep/threejs-miniprogram-template/tree/wechat-game-ts)）。
- 早期历史参考适配库源自 [wechat-miniprogram/threejs-miniprogram](https://github.com/wechat-miniprogram/threejs-miniprogram)，保留其原有许可协议。
- 角色与场景美术素材来源及署可见 [art-source/adurey-hall/SOURCES.md](art-source/adurey-hall/SOURCES.md)。
- 本项目源码基于 [MIT License](LICENSE) 开源。
