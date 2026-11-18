# 重返1349 · COS 模型接入与验收

## 当前配置

`vite.config.ts` 保留两个构建常量的 COS 默认地址；`src/sub-pack-2/roam/assets/model-assets.ts` 统一配置资源标识、当前版本、URL、字节数与 MD5：

- 奥黛丽：<https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audrey-walk-variants.glb>
- 贝克兰德：<https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/backlund-street.glb>

普通 `npm run build` / `npm run dev` 使用上述默认值，仍可通过 `WALK_MODEL_URL`、`STREET_MODEL_URL` 显式覆盖。构建配置不会读取包含私密连接信息的根目录 config.txt；本次仅核对其中公开 URL，未复制其他字段。

小程序不再依赖本机 8766/8767 模型服务。`npm run roam:lan` 保留为显式的局域网联调入口，它会覆盖该次构建的资源 URL；恢复 COS 时，去除 shell 中人为设置的 URL 覆盖并运行普通 `npm run build`。`model:serve` 和本机浏览器 `/roam` 仍使用本机资源，用于资产与运行逻辑开发检查。

## 下载入口与缓存

启动页 `pages/index/index` 自动进入 `sub-pack-2/roam/index`，由街景页创建 `WalkPreview`，在 `src/sub-pack-2/roam/helpers/walk-preview.ts` 中依次执行：

1. 街景、角色依次调用同一个 `loadGLB(asset)`，经 `ModelFileCache.load(asset)` 获取 ArrayBuffer。
2. 优先 `FileSystemManager.readFile` 当前版本路径，检查字节数、GLB v2 文件头和文件 MD5；命中后直接交给既有 `GLTFLoader.parseAsync`，不发 GLB 网络请求。开发者工具跨 JS 上下文返回的 ArrayBuffer 会转成当前上下文的缓冲，避免 Three.js 的 `instanceof` 判断失败。
3. 缺失、不可读或校验失败时，以 `wx.downloadFile({url, timeout:90000})` 下载临时文件。仅接受 HTTP 200，读回并进行同样完整性校验。
4. 将验证过的临时文件复制到正式路径旁的 `.part`，再次检查大小和 MD5，再 `rename` 为正式文件；未完成的 `.part` 不参与命中。写入失败时仍把已下载、已校验的 ArrayBuffer 交给原解析流程，本次继续加载。下载或校验失败沿用页面原有失败提示，下次重新打开/编译可重试。
5. 街景加入 RoamScene，角色建立 AnimationMixer、200 根骨骼和既有动作，再启动渲染。

正式路径以 `wx.env.USER_DATA_PATH` 为根：

```text
assets/backlund-street-4327384ec2b6cd4b.glb
assets/audrey-walk-variants-6153975afb69f4da.glb
```

版本取当前交付文件 SHA-256 前 16 位。替换 GLB 时同步更新资源配置中的 `version`、`byteLength`、`md5` 与 URL（若更换），不能仅覆盖 COS 同名文件。URL 覆盖用于同一版本资源的 COS/局域网切换；缓存命中时不会为了 URL 改变而请求网络。GLB 仍不打入代码包。旧版本文件不会作为新版本命中；当前不自动删除旧版本缓存。

页面隐藏保留场景并暂停动画；卸载中止 DownloadTask、阻止后续解析并释放场景。下载临时文件在取出字节及缓存处理后清理，正式缓存保留供冷启动复用。

`getCurrentPages()[0].preview.report().modelRequests` 记录每次模型加载：`source=cache/download`、`cacheStatus=hit/saved/write-failed`、正式路径、版本、字节数和耗时；下载分支另有 HTTP 状态，失败时包含原因。控制台输出 `[Backlund model download]` 和 `[Backlund model load]`。这些诊断仅保留于页面内存，模型文件保存于用户文件目录。

## 微信合法域名

当前首页 GLB 使用 **wx.downloadFile**。微信公众平台「开发管理 → 开发设置 → 服务器域名」应将下列域名加入 **downloadFile 合法域名**：

```text
https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com
```

填写桶的 HTTPS 域名，不带两个 GLB 的文件路径。此前为 `wx.request` 配置的 request 合法域名不能替代 downloadFile 配置；其他功能若仍需要 request 可保留其配置。浏览器 CORS 不能代替微信服务器域名配置。

本次未修改微信后台，也未更改开发者工具既有域名/TLS 校验设置。模拟器仍有原有的未校验域名提示；不能仅凭模拟器成功断言后台配置正确。

## 2026-11-17 COS 接入历史验证（加入持久缓存前）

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

## 本地缓存验收方法

逻辑回归：`npm run test:model-cache`，覆盖两资源首次保存/新实例零下载、文件不可读/截断/同长损坏、非 200/下载失败、目录已存在、写入失败/中间文件损坏、版本隔离及卸载中止；同时核对资源配置与实际交付 GLB 的大小、MD5、版本。

真实验收先只移除上述两个正式缓存，编译后确认两个记录均为 `source=download, cacheStatus=saved, statusCode=200`，且画面有街景和奥黛丽。保留文件，关闭项目窗口并重新打开，使小程序运行时重新创建；确认两条记录均为 `source=cache, cacheStatus=hit`，画面正常且新窗口 network 没有 GLB 下载。截图、运行时和网络证据见 `validation/model-cache-*`。真机需另外重复本流程，并确认后台已配置 downloadFile 合法域名。

本次 Mac 模拟器已通过：首次两份 GLB 均 HTTP 200 并保存（61,850,244 / 18,073,824 字节）；关闭项目并确认运行时消失后重新打开，两份文件都命中，200 根骨骼、街景/角色加载成功、`ready=true`、无错误，两阶段截图均已查看。另以临时计数器阻断 GLB 的 downloadFile/request 调用，再 `wx.reLaunch` 创建真实页面，仍正常加载，两个 API 的 GLB 调用数均为 0，随后已恢复原生 API。

当前官方 `get_simulator_network` 在首次成功的原生 downloadFile 阶段也返回空，因此不单独用空 network 作为零下载证明。证据结合运行时的加载来源、冷启动控制台和独立 API 计数/阻断验收：[运行报告](validation/model-cache-runtime.json)、[网络与取证限制](validation/model-cache-network.json)、[逻辑回归](validation/model-cache-logic.json)、[首次画面](validation/model-cache-first.jpg)、[冷启动画面](validation/model-cache-cold.jpg)。此次没有进行手机缓存冷启动验收，也未修改微信后台域名。
