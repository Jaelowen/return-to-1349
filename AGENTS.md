# 微信小程序 3D 项目工作指南

## 制作的小程序主题
- 框架：人物在下雨的城市中漫步
- 环境：参考《诡秘之主》的贝克兰德的傍晚，下着雨
- 人物：《诡秘之主》中的角色：奥黛丽.霍尔

## 范围与目标

- 本文件作用于 `/Users/jaelowen/Downloads/code/wechat` 及其子目录；更深层同名文件可补充局部规则。
- 当前目标：验证 Blender 制作的 GLB 角色能否在微信小程序中使用 Three.js 加载、播放骨骼动画、进行蒙皮变形和交互。
- 按阶段推进：依赖与构建 → 基础渲染 → GLB → 骨骼蒙皮 → 真机性能。完成某阶段不代表其他阶段已验证。
- 在本机执行命令时，若会话权限允许，优先使用不受 Codex 执行沙箱限制的环境；此偏好不扩大任务授权范围。

## SSH 远程连接准则

- 之后使用 SSH 远程连接时，必须通过 Mullvad 分流绕过 VPN，使用本机直连出口。连接前用 `mullvad split-tunnel get` 确认分流开启，且实际使用的 SSH 客户端已在排除列表中；本机优先使用 `/usr/bin/ssh`，缺失时先执行 `mullvad split-tunnel app add /usr/bin/ssh` 再连接。Ansible、SCP/SFTP 等远程操作同样遵循此准则；Paramiko 等自行建立 SSH 连接的程序不能因 `/usr/bin/ssh` 已被排除就视为满足要求，必须单独确认其分流生效，否则改用系统 SSH。首次验证或网络、客户端发生变化后，应建立新连接，通过服务器的 `SSH_CONNECTION` 核对出口，不能用旧连接认定分流已生效。

## 目录

- `character-miniprogram/`：当前开发项目，基于微羊的 `weapp-vite` 原生微信小程序模板。
- `threejs-miniprogram/`：用户已有的旧适配库。保留作参考，不将其内置的旧 THREE 与新项目混用。
- `DEVELOPMENT_LOG.md`：开发日志，记录改动、命令、实际结果、限制和下一步。

## 依赖与来源

- 适配方案：`@minisheep/three-platform-adapter`，当前指定 `2.0.4`。
- Web API 兼容层：`@minisheep/mini-program-polyfill-core`，当前指定 `1.1.4`。
- 分包插件：`@minisheep/vite-plugin-mp-chunk-splitter`，当前指定 `1.0.2`。
- Three.js / 类型：`three` 与 `@types/three` 均指定 `0.172.0`（r172）。
- 构建工具：`weapp-vite` 指定 `2.1.4`。模板文档提醒其存在破坏性升级，升级前需单独验证。
- 精确安装结果以 `character-miniprogram/package-lock.json` 和 `npm ls --depth=0` 为准，勿仅依据作者的版本支持声明。
- 核心适配包使用项目级 `.npmrc`：`@minisheep:registry=https://npm.minisheep.cn`。
- 普通包使用 npm 公共源；不得为此修改用户的全局 npm 配置，也不得写入或提交凭据。
- 作者声明兼容 Three.js >= r151，但每个版本、扩展、设备都需要实际验证。当前首先固定 r172，与公开模板保持一致。

资料：

- 官网：https://three.minisheep.cn/
- 接入：https://three.minisheep.cn/guide/quick-start.html
- 支持列表：https://three.minisheep.cn/guide/compatibility.html
- 已知问题：https://three.minisheep.cn/community/faq.html
- 模板：https://github.com/minisheeep/threejs-miniprogram-template/tree/weapp-vite
- 上游模板提交：`169b4e5247df8144dec205f548fbe9c8315f8aac`
- 示例：https://github.com/minisheeep/mp-three-examples

## 常用命令

所有命令均在 `character-miniprogram/` 下执行：

```bash
npm ci
npm run dev
npm run build
npm run open
```

- `npm ci`：根据锁文件恢复依赖；初始化或确需更新依赖时才用 `npm install`。
- `npm run dev`：开发构建并监听变更。进程会持续运行。
- `npm run build`：生成 `dist/`，用于构建验证。
- `npm run open`：在已安装并配置 CLI 的微信开发者工具中打开项目，也可手动导入项目根目录。
- `project.config.json` 设置 `miniprogramRoot: "dist/"`。首次导入前先完成构建。
- 使用 npm 一种包管理器，保留 `package-lock.json`，避免新增其他包管理器的锁文件。

## 适配器使用方法

1. `src/app.ts` 先加载微信兼容入口：

```ts
import '@minisheep/mini-program-polyfill-core/wechat-polyfill';
import '@minisheep/three-platform-adapter/wechat';
```

2. `vite.config.ts` 注册 `@minisheep/three-platform-adapter/plugin`，保留上游针对多入口的 `prefixGlobal.manualInject` 配置；已有分包插件也应一并保留。
3. 页面使用 `adapter.useCanvas(selector, this)` 获取兼容画布，参考 `src/sub-pack-2/gltf-loader/index.js` 和其 WXML 事件绑定。
4. 用匹配当前 `three` 版本的 `GLTFLoader`、`OrbitControls`、解码器；不要从旧项目复制不同版本的 addons。
5. 渲染器优先使用 `src/helpers/three-setup.ts` 导出的封装，它保留上游针对微信深度缓冲问题的处理。该处理仍需在目标设备验证。
6. 动画使用 `AnimationMixer`；页面隐藏时暂停，卸载时停止循环并释放模型、材质、纹理、控制器和渲染器。现有上游示例不等于已满足完整生命周期要求。
7. 模型首先使用不依赖复杂压缩的简单 GLB，成功后再引入 Meshopt、Draco、KTX2。Worker/WASM 的本地打包按适配器文档处理。

## 配置与验证边界

- 目标是微信小程序，不是小游戏，也不是 WebView 网页。
- 当前项目已配置用户提供的小程序 AppID（来自本机 `config.txt`，原名 `ssh.txt`）；不要把其中的 SSH 密码或其他凭据写入源码、命令行或日志。真机预览仍需开发者工具登录及相应权限。
- 模板保留的远程模型与解码器地址仅供开发示例；使用时需确认网络、合法域名和资源打包。不要把关闭域名校验视为正式配置。
- 优先修改 `src/` 与配置文件，不手改构建产物 `dist/` 或 `node_modules/`。
- `npm run build` 通过只证明构建链路通过，不证明微信模拟器、真机、骨骼、蒙皮或性能通过。
- 不将作者支持列表或示例存在描述为本项目已实测成功。
- 安装失败时记录依赖名、来源和原始错误；优先定位网络、版本或 peer 依赖，不静默替换适配方案。
- 不主动发布、上传小程序或向上游模板仓库推送代码。

## 开发日志约定

每次完成实际改动后，更新 `DEVELOPMENT_LOG.md`，使用 Asia/Shanghai 时间，写明：

- 用户目标与完成的改动；
- 依赖版本及可复现命令；
- 实际检查结果；
- 未验证内容、阻塞与下一步。

本次初始化摘要（2026-11-15）：下载作者模板；指定 r172 与适配器 2.0.4；建立项目级私有源配置；创建本指南与开发日志。依赖安装与生产构建均已通过；开发者工具及真机尚未验证，详细结果见日志。
