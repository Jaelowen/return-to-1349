# 微信小程序 Three.js 角色验证项目

基于微羊 Three.js Platform Adapter 的 `weapp-vite` 模板。当前默认页为原生横屏奥黛丽预览，加载带 200 根骨骼的 GLB，并自动循环播放 `Walk`。模型、动画来源、运行步骤及验证边界见 [行走验证说明](WALK_PREVIEW.md)。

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

当前已配置用户提供的 AppID。`model:serve` 必须保持运行，它只监听本机并提供 `assets/audrey-walk.glb`；真机需要配置自己的 HTTPS 模型资源地址。保留了上游粒子与 GLTFLoader 示例。

## 文档

- 项目工作指南：`../AGENTS.md`
- 开发记录：`../DEVELOPMENT_LOG.md`
- 接入说明：https://three.minisheep.cn/guide/quick-start.html
- 上游模板：https://github.com/minisheeep/threejs-miniprogram-template/tree/weapp-vite
- 上游提交：`169b4e5247df8144dec205f548fbe9c8315f8aac`

`.npmrc` 只为 `@minisheep` 指定作者私有源；安装结果以 `package-lock.json` 为准。构建通过不代表微信真机运行已通过。

## 当前验证状态

行走页构建通过，测试 GLB 验收为 0 错误、0 警告，2 秒循环首尾变形误差为 0。用户已反馈模拟器测试通过；本轮自动日志接口超时，未独立保存两轮播放的定量证据。真机加载和性能未验证，详见 [完整记录](WALK_PREVIEW.md)。
