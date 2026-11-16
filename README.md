# 微信小程序 3D 

原生微信小程序项目：使用 Three.js 加载撑伞的奥黛丽 GLB，通过 `AnimationMixer` 按 `Walk_Swing → Walk_Lift → Walk_Outward` 轮播三段原地行走。每段完成一个完整步态周期后在同一落脚相位混合；停止回到 Idle，再次起步从 Swing 开始。页面支持横屏、正面、侧面和四分之三视角。

后续场景方向：奥黛丽·霍尔在贝克兰德风格的傍晚雨城漫步。当前交付包括角色、独立手骨雨伞、三段持伞行走和验证页；完整雨城与真机性能仍待后续验证。

## 目录

- `character-miniprogram/`：当前小程序源码、锁文件、构建配置、Walk 资产和验证报告。
- `art-source/adurey-hall/`：原始静态角色、Blender 源文件、参考图和素材署名。
- `art-source/audrey-umbrella/`：独立雨伞及基础 Idle / Walk 持伞工程。
- `art-source/audrey-walk-variants/`：当前三段持伞行走成品、制作脚本和验收报告。
- `threejs-miniprogram/`：保留作参考的旧版适配库源码，与当前项目依赖分开使用。
- `server_setup.yaml`：Ubuntu Blender 建模服务器初始化配置，不含连接密码。

## 运行

```bash
cd character-miniprogram
npm ci
npm run model:serve
```

另开终端，在 `character-miniprogram/` 执行：

```bash
npm run build
# 或 npm run dev，持续监听修改
```

在微信开发者工具中导入 `character-miniprogram/` 根目录，默认打开 `pages/index/index`。`project.config.json` 已设置 `miniprogramRoot: "dist/"`。

模型服务仅监听本机 `127.0.0.1:8766`，需要保持运行；GLB 从资源服务加载，不打入小程序代码包。完整操作和真机资源配置见 [行走验证说明](character-miniprogram/WALK_PREVIEW.md)。

## 固定依赖与验证状态

Three.js / 类型 0.172.0、`@minisheep/three-platform-adapter` 2.0.4、polyfill 1.1.4、分包插件 1.0.2、weapp-vite 2.1.4；精确安装结果以 `character-miniprogram/package-lock.json` 为准。

生产构建通过；当前 GLB 有 200 根骨骼、原 Idle 和三段 2 秒行走，glTF Validator 为 0 错误、0 警告。Blender 回导、Three.js 轮播及微信模拟器已验证；约 60 FPS 为 Mac 模拟器结果，真机性能未测。当前制作流程、动画调整、哈希与验证边界见 [三段持伞行走说明](art-source/audrey-walk-variants/README.md)。

角色为同人制作；模型、贴图和参考图来源及许可见 [素材署名](art-source/adurey-hall/SOURCES.md)。当前小程序基于 [微羊 weapp-vite 模板](https://github.com/minisheeep/threejs-miniprogram-template/tree/weapp-vite)，上游提交 `169b4e5247df8144dec205f548fbe9c8315f8aac`；旧适配库源自 [wechat-miniprogram/threejs-miniprogram](https://github.com/wechat-miniprogram/threejs-miniprogram)，保留其 LICENSE。
