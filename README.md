# Return to 1349

以《诡秘之主》为背景的第三人称探索微信小程序。玩家将操控奥黛丽·霍尔，进入一位贝克兰德大雾霾事件幸存者的梦境，重返第五纪 1349 年末。

## 故事背景

奥黛丽寻找到一位贝克兰德大雾霾事件的幸存者。她进入幸存者的梦境，回到第五纪 1349 年末，大雾霾降临的那个下午。

黄黑色的浓雾吞没了街道。玩家将操控奥黛丽循着哭声穿过街巷，调查那一天究竟发生了什么。

## 当前进度

项目使用原生微信小程序 Canvas 与 Three.js。当前可运行内容是持伞奥黛丽在贝克兰德街景中的第三人称漫游：

- 左摇杆按镜头朝向移动，右侧拖动环绕镜头。
- 主要沿线障碍碰撞、贴墙滑动与镜头避障。
- 根据碰撞后的实际位移，切换站立与三段持伞行走动画。

角色与街景资产、操控和主要沿线碰撞已接入；生产构建、浏览器检查及微信模拟器加载已通过。模型已切换到腾讯云 COS，实际请求、渲染和动画验证通过，用户已确认本次跨网验收成功。手机型号、逐项操控验收和性能数据尚未记录。

故事设定已确定，梦境叙事、循声调查、黄黑浓雾、雨景与声音尚待实现；当前画面中的灯光和薄雾用于漫游验证。

## 目录

- `character-miniprogram/`：当前小程序源码、锁文件、构建配置、Walk 资产和验证报告。
- `art-source/adurey-hall/`：原始静态角色、Blender 源文件、参考图和素材署名。
- `art-source/audrey-umbrella/`：独立雨伞及基础 Idle / Walk 持伞工程。
- `art-source/audrey-walk-variants/`：当前三段持伞行走成品、制作脚本和验收报告。
- `art-source/Backlund/`：贝克兰德街景、六机位预览、来源与验证报告。
- `threejs-miniprogram/`：保留作参考的旧版适配库源码，与当前项目依赖分开使用。
- `server_setup.yaml`：Ubuntu Blender 建模服务器初始化配置，不含连接密码。

## 运行

```bash
cd character-miniprogram
npm ci
npm run build
# 或 npm run dev，持续监听修改
```

在微信开发者工具中导入 `character-miniprogram/` 根目录，默认打开 `pages/index/index`。`project.config.json` 已设置 `miniprogramRoot: "dist/"`。

默认构建首次从腾讯云 COS 下载角色与街景，校验后保存版本化本地文件，后续冷启动优先复用；不依赖本机模型服务，GLB 不打入小程序代码包。微信后台须将 `https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com` 加入 **downloadFile 合法域名**。下载流程、缓存与历史 4G/5G 验收见 [COS 接入说明](character-miniprogram/COS_DEPLOYMENT.md)。

需要临时切回同 Wi-Fi 局域网模型联调时，在 `character-miniprogram/` 运行：

```bash
npm run roam:lan
```

该命令会覆盖本次构建的模型地址为局域网 URL；之后重新执行普通 `npm run build` 可恢复 COS 默认地址。本机浏览器资产预览仍可通过 `npm run model:serve` 启动，详见 [行走验证说明](character-miniprogram/WALK_PREVIEW.md)。

## 固定依赖与验证状态

Three.js / 类型 0.172.0、`@minisheep/three-platform-adapter` 2.0.4、polyfill 1.1.4、分包插件 1.0.2、weapp-vite 2.1.4；精确安装结果以 `character-miniprogram/package-lock.json` 为准。

生产构建通过；当前 GLB 有 200 根骨骼、原 Idle 和三段 2 秒行走，glTF Validator 为 0 错误、0 警告。Blender 回导、Three.js 轮播及微信模拟器已验证；约 60 FPS 为 Mac 模拟器结果，真机性能未测。当前制作流程、动画调整、哈希与验证边界见 [三段持伞行走说明](art-source/audrey-walk-variants/README.md)。

角色为同人制作；模型、贴图和参考图来源及许可见 [素材署名](art-source/adurey-hall/SOURCES.md)。当前小程序基于 [微羊 weapp-vite 模板](https://github.com/minisheeep/threejs-miniprogram-template/tree/weapp-vite)，上游提交 `169b4e5247df8144dec205f548fbe9c8315f8aac`；旧适配库源自 [wechat-miniprogram/threejs-miniprogram](https://github.com/wechat-miniprogram/threejs-miniprogram)，保留其 LICENSE。
