# 重返1349 · COS 模型接入与验收

## 当前配置

`vite.config.ts` 中两个构建常量的默认值已改为用户提供的 COS 地址：

- 奥黛丽：<https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audrey-walk-variants.glb>
- 贝克兰德：<https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/backlund-street.glb>

普通 `npm run build` / `npm run dev` 使用上述默认值，仍可通过 `WALK_MODEL_URL`、`STREET_MODEL_URL` 显式覆盖。构建配置不会读取包含私密连接信息的根目录 config.txt；本次仅核对其中公开 URL，未复制其他字段。

小程序不再依赖本机 8766/8767 模型服务。`npm run roam:lan` 保留为显式的局域网联调入口，它会覆盖该次构建的资源 URL；恢复 COS 时，去除 shell 中人为设置的 URL 覆盖并运行普通 `npm run build`。`model:serve` 和本机浏览器 `/roam` 仍使用本机资源，用于资产与运行逻辑开发检查。

## 下载入口与缓存

首页 `pages/index/index` 创建 `WalkPreview`，在 `src/helpers/walk-preview.ts` 中依次执行：

1. `wx.request({ url, responseType: 'arraybuffer', timeout: 90000 })` 获取街景。
2. 检查 HTTP 200 和 ArrayBuffer 后，由原有 `GLTFLoader.parseAsync` 解析并加入 RoamScene。
3. 用相同流程获取角色，建立 AnimationMixer、200 根骨骼和既有动作，再启动渲染。

未新增下载 API、签名服务或缓存层。当前没有模型文件的 `saveFile` / 文件系统持久缓存，也未开启 Three.js 文件缓存；每次新建 WalkPreview 都会重新发出两次请求。页面隐藏保留当前实例、暂停动画；重新显示时恢复运行，不重新下载。卸载时中止请求并释放资源。

`getCurrentPages()[0].preview.report()` 现包含 `modelRequests`：URL、请求状态、HTTP 状态码、字节数和耗时。控制台同步输出 `[Backlund model request]` 的开始与成功记录。该记录保留于当前页面内存，不保存模型字节。

## 微信合法域名

当前使用 **wx.request**。微信公众平台「开发管理 → 开发设置 → 服务器域名」应配置 **request 合法域名**：

```text
https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com
```

填写桶的 HTTPS 域名，不带两个 GLB 的文件路径。当前首页不使用 wx.downloadFile，因此只配置 downloadFile 合法域名不能满足现有加载入口。浏览器 CORS 也不能代替微信 request 域名配置。

本次未修改微信后台，也未更改开发者工具既有域名/TLS 校验设置。模拟器仍有原有的未校验域名提示；不能仅凭模拟器成功断言后台配置正确。

## 2026-11-17 实际验证

| 验证项 | 结果 | 证据 |
| --- | --- | --- |
| 两个 COS URL 可访问 | 通过 | 各执行一次 Range GET `bytes=0-11`，均 HTTP 206，仅读取 12 字节；文件头为 `glTF`、版本 2 |
| 编译 | 通过 | `npm run build`、首页严格 TypeScript 检查；实际 dist 首页包含两条 COS URL，无旧本机和局域网模型地址 |
| 实际请求、下载和渲染 | 通过（Mac 微信模拟器） | 清空项目文件与网络缓存后重开/重启；两个实际 GET 均收到 tencent-cos HTTP 200，ArrayBuffer 大小正确；截图可见街景与持伞奥黛丽 |
| 角色动画 | 通过（实际小程序运行时） | 200 根骨骼；Walk_Lift 采样时间从 0.207036 秒推进至 0.561036 秒，Mixer 从 112.648812 秒推进至 113.002812 秒；动作历史包含三段 Walk |
| 4G/5G 跨网扫码验收 | 用户确认成功 | 用户在本次跨网验收步骤反馈「验收成功」；未提供手机型号、具体使用 4G 或 5G、设备性能数据 |

Range 响应的文件声明大小：奥黛丽 18,073,824 字节，街景 61,850,244 字节，均与本机原件大小一致。没有额外反复完整下载模型来做预检，也未将文件头/大小一致写成云端整文件 SHA-256 已比对。

开发者工具 2.02.2609240 Stable / 基础库 2.32.3。运行时报告 `ready=true`、街景和角色已加载、无加载错误，渲染持续执行；截图状态栏约 60 FPS，仅代表 Mac 模拟器。既有大包构建提示保留。

可复核文件：

- [Range 检查](validation/cos-range.json)
- [真实 COS 网络请求与响应](validation/cos-network.json)：包含实际请求对、字节数及 COS 响应标识。
- [间隔采样运行时报告](validation/cos-runtime.json)
- [实际模拟器截图](validation/cos-render.jpg)
- [汇总与用户验收记录](validation/cos-validation.json)

本次另成功生成微信官方预览二维码，代码包 1,371,491 字节；GLB 继续由 COS 提供，未打入代码包。该操作为开发预览，没有发布小程序。

## 后续复验

跨网验收应在手机关闭 Wi-Fi、使用 4G/5G 时扫码，从冷启动等待两个模型加载，确认街景、角色和行走动画均正常。若加载失败，先根据 modelRequests 和控制台判断域名错误、HTTP 403/404、超时或 GLB 解析错误，再定位权限、路径或网络。

本次用户已确认验收成功。后续更换模型 URL、对象权限、微信合法域名或网络条件后，应重新完成该项检查；手机性能仍需另行采集。
