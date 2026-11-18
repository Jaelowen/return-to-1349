# 阴云夜空与世界空间体积雾

当前原生入口 `pages/index/index → sub-pack-2/roam/index → WalkPreview → RoamScene`，使用 Three.js 0.172.0 与已有 WebGL2/three-setup 渲染器。保留雨丝、路灯、居民窗光、音效、角色骨骼动画、碰撞及 COS 模型缓存。没有新增项目依赖、模型版本或云资源。

天空复用 Poly Haven 的 [Overcast Soil (Pure Sky)](https://polyhaven.com/a/overcast_soil_puresky)，作者 Sergej Majboroda / Jarod Guest，[CC0](https://polyhaven.com/license)。原始 8192×4096 JPG 与来源、哈希、雾参考许可位于 `../art-source/Backlund/sky/`。调色脚本 `scripts/prepare-overcast-sky.py` 产生 2048×1024、38,236 字节冷灰蓝夜间 JPG；保留云层、压低亮区、去暖色、暗地平线，处理首尾和天顶。Pillow/numpy 仅为离线工具，不进入小程序。

运行纹理使用既有 `/static/` 图片机制打包，`TextureLoader` 加载 `/sub-pack-2/roam/static/sky/backlund-overcast-night.jpg`；无新下载域名。`OvercastSky` 用方向采样等距柱状全景，只使用 viewMatrix 旋转，位移不造成视差；一份球体背景、一次绘制，不写深度、不参与雾或照明。加载失败保留暗蓝背景并记录 sky.error。镜头向上俯仰扩展至 -65°，其余操控/碰撞沿用。

## 体积雾

街景分包的 `helpers/fog-noise.ts` 移植自本机 `fog-demo/index.html`（cd92a06）。每个街景实例生成一次 64³ 周期 R8 纹理。四个频段的 fBm 占 72%，反转的 Worley 噪声占 28%。逻辑测试将生成结果与上游完整体素数据的 SHA-256 比对。

`GroundFog` 先将现有场景及人物绘入全分辨率颜色和深度目标。雾着色器用当前透视相机的逆投影和世界矩阵重建视线，只积分城市包围盒与最近可见表面之间的有效线段。雾层 RGB 保存累积散射，A 保存透射率。合成时按全分辨率深度选择低分辨率邻点。细轮廓找不到深度相符的样本时，单独计算该像素。合成使用街景的 ACES、曝光与 sRGB 输出，随后绘制 HUD。透明雨丝保留场景中的深度测试和透明混合。

雾团覆盖真实街景 XZ 包围盒，边缘在城外衰减。四层噪声沿街道主风向以不同速度和角度错开，垂直卷动改变密度场的取样位置。雾顶随局部浓淡起伏。方向光近似自阴影和五盏街灯的暖色散射让迎光、背光区域有区别。

### 画质与调参

集中配置位于 `src/sub-pack-2/roam/helpers/street-atmosphere-settings.ts`。当前以街景能见度为先，密度 0.86、标称高度 1.45 米、散射底色 `#C2B598`。主风速 2.25 米/秒，约为初版的 2.5 倍。

| 参数 | 用途 |
| --- | --- |
| `density`、`color` | 消光强度与雾的散射底色 |
| `ground`、`height` | 世界坐标的雾底与标称高度，以米计 |
| `wind`、`speed` | XZ 行进方向及大尺度雾团速度，单位为米/秒 |
| `roll` | 垂直卷动和噪声变形幅度 |
| `steps`、`resolutionScale` | 每条射线的最大步数与雾层宽高比例，初始为 64 和 0.5 |
| `coveragePadding`、`edgeFade` | 城外扩展距离及渐隐宽度 |

按画布实际像素尺寸分配渲染目标，用 WebGL 帧缓冲完整性检查确认格式。优先 RGBA16F，失败时回退 RGBA8。尺寸变化时重建颜色和深度附件，保留三维噪声和动画时钟。页面隐藏时暂停，卸载时释放全部雾资源。

### 复现

在 `character-miniprogram` 中执行 `npm run build`、`./node_modules/.bin/tsc --noEmit`、`node scripts/test-sky-fog.mjs`。微信开发者工具打开本项目并进入街景后，运行 `python3 scripts/validate-city-fog.py`。脚本先在固定镜头下让正常帧循环运行十秒，再冻结其余场景比较 0、5、10 秒的雾，最后通过页面触控让奥黛丽行走、转动镜头。截图和 GPU 记录保存在 `validation/volume-fog-*`。
