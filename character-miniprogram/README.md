# 微信小程序 Three.js 角色验证项目

基于微羊 Three.js Platform Adapter 的 `weapp-vite` 模板。当前默认页为原生横屏第三人称街景漫游，加载贝克兰德街景与带 200 根骨骼的奥黛丽。左摇杆移动、右侧拖动镜头，接入主要沿线碰撞与滑动，按实际位移切换 Idle / 三段行走。模型、动画来源、运行步骤及验证边界见 [行走验证说明](WALK_PREVIEW.md)。

## 使用

```bash
cd /Users/jaelowen/Downloads/code/wechat/character-miniprogram
npm ci
npm run model:serve
```

另开终端，在本目录运行：

```bash
npm run dev
```

在微信开发者工具中导入本目录，`project.config.json` 已将小程序目录指向 `dist/`。首次需要先构建生成该目录。

```bash
npm run build
npm run open
```

当前已配置用户提供的 AppID。`model:serve` 必须保持运行，它默认只监听本机，提供街景与角色 GLB 及白名单预览页面；同网手机开发联调可用 `npm run roam:lan` 自动编译电脑网卡资源地址；正式资源需同时配置 `WALK_MODEL_URL` 和 `STREET_MODEL_URL` 两个 HTTPS 地址。保留了上游粒子与 GLTFLoader 示例。

## 文档

- 项目工作指南：`../AGENTS.md`
- 开发记录：`../DEVELOPMENT_LOG.md`
- 接入说明：https://three.minisheep.cn/guide/quick-start.html
- 上游模板：https://github.com/minisheeep/threejs-miniprogram-template/tree/weapp-vite
- 上游提交：`169b4e5247df8144dec205f548fbe9c8315f8aac`

`.npmrc` 只为 `@minisheep` 指定作者私有源；安装结果以 `package-lock.json` 为准。构建通过不代表微信真机运行已通过。

## 当前验证状态

街景漫游生产构建、8 组输入/碰撞逻辑检查和真实 GLB 的浏览器完整路线检查通过。微信模拟器已实际加载角色与街景，并检查摇杆、提示和帧率；详细边界和报告见 [漫游说明](WALK_PREVIEW.md)。用户已确认局域网验证成功；真机双指操作、南巷到 22 号路线各项操作与设备性能数据尚未单独反馈。
