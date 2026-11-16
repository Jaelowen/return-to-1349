# 奥黛丽持伞成品

从项目已有 `character-miniprogram/assets/audrey-walk.blend` 的工程副本制作，沿用角色网格、200 根骨骼、原 Walk 腿部／裙摆步态。原 Walk 与角色源文件未覆盖。原角色当前目录为 `art-source/adurey-hall/`（沿用仓库现状）。

## 交付

- `audrey-umbrella.blend`：集成可编辑工程；默认 Idle，动作选择器含 Idle / Walk。
- `audrey-umbrella.glb`：角色、雨伞、骨骼、蒙皮、材质和两段动画；17,941,096 字节（17.11 MiB）。
- `reference/`：先搜索后实际下载的两款 CC0 可编辑 GLB；作者、许可、链接和取舍见 [SOURCES.md](SOURCES.md)。
- `scripts/`：制作、回导验证、掌心检查、多视角渲染与浏览器验收脚本。
- `validation/`：与最终 GLB 哈希对应的报告及最终正侧面、握柄特写、混合中间态和 Three.js 预览截图。

雨伞是独立物体 `Umbrella_Open`，通过 Blender 骨骼父级绑定 `UmbrellaSocket_R` → `wrist.R`，没有合并进角色蒙皮。原点位于掌心握住直木柄的位置；本地 +Z 沿伞杆向上。骨骼父级逆矩阵消除 Blender 的骨尾偏移。掌心相对变换在两段动作及混合过程中固定，运行时无需移动伞或额外插值挂点。

采用下载素材的八片拱面、伞骨、撑骨、细杆、木质弯柄，改为墨绿伞面／旧黄铜／深胡桃木／深色配件。按角色缩放 1.08 倍，收细握持段及黄铜圈；新增 9,608 三角面、4 材质、0 张图片。角色原有 133,223 三角面、17 材质、9 张内嵌图片保留；最终合计 142,831 三角面、21 材质、9 图片，无 Draco / Meshopt / KTX2 和外部资源依赖。

## 动作

24 FPS，帧 0–48，每段 2 秒。`Idle` 站立撑伞，伞杆接近竖直（Three.js 实测 0–0.30°）；`Walk` 保留原地循环，右肩、前臂、手腕、拇指和四指重新握持，伞向角色前方约 10° 倾斜（实测 9.20–10.80°）。角色前方是 Blender -Y / glTF +Z。保留原 Walk 的竖直鞋底修正，没有水平根位移。

两段 clip 都包含手臂／手指／挂点姿态，Three.js 只需 `AnimationMixer` 播放和 `crossFadeTo(next, .4, false)` 混合。两个 clip 均导出 600 个采样通道，包含烘焙的常量通道。

## 预览

在 `character-miniprogram/` 运行：

```sh
npm run model:serve
npm run build
```

微信开发者工具中编译现有项目即可，默认读取 `http://127.0.0.1:8766/audrey-umbrella.glb`。页面提供站立撑伞、持伞行走、正面、侧面与四分之三按钮；控件在 Canvas 外，避免模拟器原生画布遮挡。按实际 Idle 变形后的包围盒取景，完整伞面可见。保留原有隐藏暂停、显示恢复、卸载释放与异步加载保护。

浏览器验收地址：`http://127.0.0.1:8766/review`，使用项目已安装的 Three.js r172、GLTFLoader 和相同灯光；只用于本地验证。模型服务限定到两个已知 GLB、该验收页和 Three.js 模块，不提供项目目录或连接配置。

## 复现

需 Blender 4.5.16 LTS，以下在仓库根目录运行；将 `wechat-blender` 换成实际 Blender 可执行路径。本次实际在服务器 `/root/wechat-modeling/audrey-umbrella/` 的独立工程副本执行，再经使用系统 SSH 的 SCP 取回成品。

```sh
wechat-blender -b --factory-startup --python-exit-code 1 \
  --python art-source/audrey-umbrella/scripts/build_umbrella.py -- \
  character-miniprogram/assets/audrey-walk.blend \
  art-source/audrey-umbrella/reference/open-umbrella-innerscene.glb \
  art-source/audrey-umbrella

wechat-blender -b --factory-startup --python-exit-code 1 \
  --python art-source/audrey-umbrella/scripts/validate_umbrella.py -- \
  art-source/audrey-umbrella/audrey-umbrella.glb \
  art-source/audrey-umbrella/validation

wechat-blender -b art-source/audrey-umbrella/audrey-umbrella.blend \
  --python-exit-code 1 --python art-source/audrey-umbrella/scripts/check_grip.py -- \
  art-source/audrey-umbrella/validation/grip-validation.json

wechat-blender -b art-source/audrey-umbrella/audrey-umbrella.blend \
  --python-exit-code 1 --python art-source/audrey-umbrella/scripts/review_umbrella.py -- \
  art-source/audrey-umbrella/validation
```

Three.js 脚本 `scripts/validate_three.js` 是函数；在打开 `/review` 后，用浏览器调试器运行该函数。它取实际 GLB 的 SHA-256，对两个 clip 各采样 97 个时刻、推进至少两轮循环，并在三种相位分别测试双向 0.4 秒混合。保存结果为 `validation/three-validation.json`。

## 验收与边界

- 最终 GLB 全新导入 Blender：200 骨骼、挂伞父级和两段动作保留。每段采样 49 帧，循环首尾角色顶点与雨伞矩阵误差均为 0；根的水平误差小于 0.00000001 m。
- 两段动作全部采样下，头／颈／肩／上臂权重区域抽样顶点到伞面最小距离 31.69 cm。握柄处 68 个实际木柄表面采样点均在手套外，最小有符号间隙约 0.84 mm；该检查覆盖 Idle 第 0 帧、Walk 第 12 帧。固定掌心相对变换保证抓握随腕保持。
- 已目视查看站立、行走的正侧面、握柄特写和 50% 姿态混合图；不是任意新动作的全连续碰撞保证。
- Three.js r172 实际加载、两轮循环和双向混合检查通过；掌心相对矩阵最大漂移 5.55e-07。详见 `three-validation.json`。
- Khronos glTF Validator 2.0.0-dev.3.10：0 错误、0 警告，34 条信息（未使用 UV／切线和原角色非二次幂贴图等）；未修改角色材质或贴图以消除信息提示。
- 微信开发者工具 2.02.2609240 / 基础库 2.32.3 最终模型已由代理实际观察：Idle 至少 17 轮，切到 Walk 后累计循环由 21 增至 33，至少 12 轮；侧面前倾与切回 Idle 正面回正可见，页面显示约 60 FPS。该数字属于 Mac 模拟器。详见 `wechat-runtime.json`。
- `npm run build` 通过；依赖沿用 Three.js / types 0.172.0、适配器 2.0.4、polyfill 1.1.4、分包插件 1.0.2、weapp-vite 2.1.4。现有约 806 kB 公共 chunk 提示仍在。
- 真机帧率、显存、温升与长时运行未测；142,831 三角面、200 骨骼和约 17 MiB 资产仍需目标手机性能验证。当前本机 HTTP 地址仅用于开发；没有上传或发布小程序，也没有推送代码。

GLB SHA-256：`41b9b7b3a2b21fee46e3e9888f142338521933dcaf81b2b500278dc904c2f223`。
