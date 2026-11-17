# Return to 1349 · 微信小程序

以《诡秘之主》为背景的第三人称探索小程序。奥黛丽·霍尔进入一位贝克兰德大雾霾事件幸存者的梦境，回到第五纪 1349 年末、大雾霾降临的那个下午。玩家将操控她循着哭声穿过黄黑浓雾笼罩的街巷，调查那一天究竟发生了什么。完整项目介绍见 [根目录 README](../README.md)。

当前实现为原生横屏第三人称街景漫游，基于微羊 Three.js Platform Adapter 的 `weapp-vite` 模板，加载贝克兰德街景与带 200 根骨骼的持伞奥黛丽。左摇杆移动、右侧拖动镜头，接入主要沿线碰撞与滑动，按实际位移切换 Idle / 三段行走。梦境叙事、循声调查、黄黑浓雾、雨景与声音尚待实现。模型、动画来源、运行步骤及验证边界见 [行走验证说明](WALK_PREVIEW.md)。

## 使用

```bash
cd character-miniprogram
npm ci
npm run build
npm run open
```

持续开发时，在本目录运行：

```bash
npm run dev
```

在微信开发者工具中导入本目录，`project.config.json` 已将小程序目录指向 `dist/`。首次需要先构建生成该目录。

当前已配置用户提供的 AppID。默认模型地址为腾讯云 COS，首次下载校验后保存版本化本地文件，后续冷启动优先复用，普通构建不需要运行 `model:serve`。微信后台须将 `https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com` 加入 **downloadFile 合法域名**。配置、下载记录、缓存与跨网验收见 [COS 接入说明](COS_DEPLOYMENT.md)。仍可通过 `WALK_MODEL_URL` / `STREET_MODEL_URL` 显式覆盖同版本资源的地址；`roam:lan` 会构建为局域网地址，`model:serve` 保留给本机浏览器预览。保留了上游粒子与 GLTFLoader 示例。

## 文档

- 项目工作指南：`../AGENTS.md`
- 开发记录：`../DEVELOPMENT_LOG.md`
- 接入说明：https://three.minisheep.cn/guide/quick-start.html
- 上游模板：https://github.com/minisheeep/threejs-miniprogram-template/tree/weapp-vite
- 上游提交：`169b4e5247df8144dec205f548fbe9c8315f8aac`

`.npmrc` 只为 `@minisheep` 指定作者私有源；安装结果以 `package-lock.json` 为准。构建通过不代表微信真机运行已通过。

## 当前验证状态

街景漫游生产构建、8 组输入/碰撞逻辑检查和真实 GLB 的浏览器完整路线检查通过。COS 接入后，两个 URL 的 Range 预检、空缓存模拟器请求、实际渲染及动画推进均已验证，用户已确认本次跨网验收成功；证据见 [COS 接入说明](COS_DEPLOYMENT.md)。此前局域网成功记录保留；真机双指操作、南巷到 22 号路线各项操作与设备性能数据尚未单独反馈。
