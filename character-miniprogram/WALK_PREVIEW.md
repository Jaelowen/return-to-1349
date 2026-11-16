> **三段持伞行走更新（2026-11-16）**：当前默认 GLB 为 `art-source/audrey-walk-variants/audrey-walk-variants.glb`，行走按 Swing → Lift → Outward 每完整周期轮换，停止回原 Idle，再起步从 Swing 开始。第一段后摆伸肘，第二段已按反馈放慢并贴身前摆。当前制作、运行和最终报告见 [三段行走说明](../art-source/audrey-walk-variants/README.md)。以下保留前阶段记录。

> **2026-11-16 持伞版更新**：默认预览现在加载 `../art-source/audrey-umbrella/audrey-umbrella.glb`，提供 `Idle` / `Walk` 两段动作及 0.4 秒双向混合按钮；原 `assets/audrey-walk.blend` / `.glb` 保留。运行 `npm run model:serve` 后，可在微信开发者工具查看当前默认页，或打开 `http://127.0.0.1:8766/review` 使用相同 Three.js r172 检查。制作命令、验收报告和最新边界见 [持伞资产说明](../art-source/audrey-umbrella/README.md)。以下是原始 Walk 阶段的历史验证记录。

# 奥黛丽原地行走最小验证页

默认入口 `pages/index/index`，原生微信小程序 WXML + WebGL2 Canvas；固定横屏、四分之三视角，角色居中，只有简单地面和基础灯光。模型载入后自动用 `AnimationMixer` / `LoopRepeat` 播放 `Walk`。

## 运行

在 `character-miniprogram/` 下执行：

```bash
# 终端一：只提供测试 GLB，保持运行
npm run model:serve
```

```bash
# 终端二：生成小程序
npm run build
# 开发时可改用 npm run dev 持续监听
```

在微信开发者工具中导入 **character-miniprogram 根目录**，配置文件的 `miniprogramRoot` 已是 `dist/`。默认打开行走验证页。也可用 `npm run open`；该旧 CLI 命令需要开发者工具已开启服务端口，本次最初调用因服务端口关闭而失败。

GLB 位于 `assets/audrey-walk.glb`，从 `http://127.0.0.1:8766/audrey-walk.glb` 加载，不打进小程序代码包。资源服务器只允许读取这一个文件。沿用模板已有的开发域名校验配置；本机 HTTP 地址仅适用于开发验证。

## 模型与动作来源

- 角色：复用项目最终验收资产 `../art-source/audrey-hall.glb`，原文件未改动。原始模型 SHA-256：`e499fc8a843201e000581ae7b1c5c96f07084884551fe548c2ba394bd344e6c8`。模型及贴图来源、许可与署名见 [art-source/SOURCES.md](../art-source/SOURCES.md)。
- 原 GLB 有 200 根骨骼、完整 JOINTS/WEIGHTS，动画数为 0；本地及建模服务器没有可复用行走动作。
- 动作：本次在 Blender 4.5.16 LTS 中基于同一骨架新建 `Walk`，24 FPS、帧 0–48、时长 2 秒；双腿交替、手臂反向摆动、上身轻微转动、36 根裙摆骨骼小幅摆动。没有水平根运动，仅修正竖直位置使最低鞋底保持接地。这是验证用程序化步态，不是动作捕捉或正式角色动画。
- 测试 GLB：17,437,144 字节；200 骨骼、17 材质、9 张内嵌图片，动画 `Walk`，600 个导出通道（含 Blender 烘焙的常量通道）。SHA-256：`1bbb5dfa7277138ecc14cd14625cda45510dc50d929c48157e3dfe4a2347e414`。
- 可编辑源：`assets/audrey-walk.blend`；可复现脚本：`scripts/build_walk.py`。脚本检查输入哈希，导出后重新导入 GLB 验证蒙皮及接缝。

Blender 运行示例（替换为本机/服务器实际路径）：

```bash
wechat-blender -b --factory-startup --python-exit-code 1 \
  --python scripts/build_walk.py -- ../art-source/audrey-hall.glb assets
```

## 已有证据与边界

- `npm ls --depth=0`：沿用 Three.js / 类型 0.172.0、适配器 2.0.4、polyfill 1.1.4、分包插件 1.0.2、weapp-vite 2.1.4；无依赖安装或升级。
- 最终 `npm run build`：退出码 0。保留适配插件、`prefixGlobal.manualInject` 与分包配置；增加 `build.target: es2015`，使模板关闭 IDE ES6 转换时也不会在产物中留下可选链等语法。仍有约 806 kB 公共 chunk 的体积提示。
- Blender 回导：200 骨骼保留；9 个时刻采样全部有限，左右脚交替，最大顶点位移约 0.597 米，首尾变形顶点最大误差 **0 米**。详见 `validation/walk-report.json`。这项接缝检查证明端点位置一致，不等同于正式动画的步态质量或所有姿势均无穿插。
- Khronos glTF Validator 2.0.0-dev.3.10：**0 错误、0 警告、26 条信息**（未使用 UV/切线、非二次幂图片）。详见 `validation/gltf-validator.json`。
- 用户在本次会话明确反馈“完美！测试通过”。模拟器结果记录为**用户确认通过**。
- 自动取证限制：本轮 Computer Use 观察到项目窗口打开，但额外调试窗口为空白；官方 `wechatide` 的日志/运行时查询返回 `MCP_INIT_ERROR: This operation was aborted`，开窗查询最终为 `MCP_TOOL_ERROR: terminated`。因此没有独立保存“两轮完整播放”的截图序列、循环计数或模拟器 FPS；最终时间起点/层级修正后的资产也未重新取得自动运行记录。不能把离线或构建结果代替这一项证据。
- **真机未验证**：尚无真机 GLB 加载、WebGL2/骨骼蒙皮兼容、帧率、显存、温升及后台切换实测。当前资产约 16.6 MiB、133,223 三角面、200 骨骼，仍需测量再优化。

## 观察与诊断

页面左下角显示加载阶段、`Walk` 时长、循环数、FPS、蒙皮子网格/骨骼数量及实际顶点位移。循环数达到 2 后，仍应目视检查双脚交替、手臂与裙装变形和接缝；长裙会遮挡大部分腿部。

调试器的 AppService 上下文可读取：

```js
getCurrentPages()[0].preview.report()
```

返回阶段、错误、动画时刻、循环数、左右脚位置、腿/手臂/裙摆三个蒙皮顶点的最大位移及绘制面数。控制台以 `[Audrey Walk]` 开头。错误会明确显示在以下阶段：Canvas 初始化、GLB 加载、GLB 解析、骨骼与蒙皮检查、Walk 播放。资源服务未启动时，页面会显示请求失败及实际 URL。

页面隐藏取消帧循环，显示恢复；卸载中止请求，释放动画绑定、几何、材质、纹理、骨架贴图和渲染器。异步加载后隐藏/卸载也有保护。

## 后续真机验证

将测试 GLB 放到用户自己的 HTTPS 资源域名，并配置小程序合法域名；重新构建时指定：

```bash
WALK_MODEL_URL='https://你的资源域名/audrey-walk.glb' npm run build
```

`127.0.0.1` 在手机上指手机自身，不能直接用于真机。正式资源地址与真机预览/上传本次未执行。先检查至少两轮循环及前后台恢复，再测设备 FPS、内存和温升。
