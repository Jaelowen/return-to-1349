# 奥黛丽 · 微信小程序 3D 验证

原生微信小程序项目：使用 Three.js 加载带骨骼的奥黛丽 GLB，通过 `AnimationMixer` 自动循环播放原地行走，验证骨骼动画与蒙皮。默认页为横屏、固定四分之三视角、简单地面和灯光。

后续场景方向：奥黛丽·霍尔在贝克兰德风格的傍晚雨城漫步。当前交付是角色及最小验证页，尚未包含完整雨城和正式行走动画。

## 目录

- `character-miniprogram/`：当前小程序源码、锁文件、构建配置、Walk 资产和验证报告。
- `art-source/`：最终静态角色 GLB、Blender 可编辑源文件、参考图和素材署名。
- `threejs-miniprogram/`：保留作参考的旧版适配库源码，与当前项目依赖分开使用。
- `server_setup.yaml`：Ubuntu Blender 建模服务器初始化配置，不含连接密码。
- `AGENTS.md`：项目工作指南。
- `DEVELOPMENT_LOG.md`：开发记录和验证边界。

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

生产构建通过；测试 GLB 有 200 根骨骼和 2 秒 `Walk` 循环，glTF Validator 为 0 错误、0 警告。用户已确认模拟器测试通过；自动取证限制及尚未验证的真机加载、性能、前后台行为见验证说明和开发日志。

## 本地文件与来源

`config.txt`（包含本机连接信息）、旧名 `ssh.txt`、开发者工具私有配置、依赖、构建产物和缓存均不提交。首次克隆后按自己的环境配置 AppID 和资源地址。

角色为同人制作；模型、贴图和参考图来源及许可见 [素材署名](art-source/SOURCES.md)。当前小程序基于 [微羊 weapp-vite 模板](https://github.com/minisheeep/threejs-miniprogram-template/tree/weapp-vite)，上游提交 `169b4e5247df8144dec205f548fbe9c8315f8aac`；旧适配库源自 [wechat-miniprogram/threejs-miniprogram](https://github.com/wechat-miniprogram/threejs-miniprogram)，保留其 LICENSE。
