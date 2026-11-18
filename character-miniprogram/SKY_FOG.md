# 阴云夜空与世界空间贴地雾

当前原生入口 `pages/index/index → WalkPreview → RoamScene`，使用 Three.js 0.172.0 与已有 WebGL2/three-setup 渲染器。保留雨丝、路灯、居民窗光、音效、角色骨骼动画、碰撞及 COS 模型缓存。没有新增项目依赖、模型版本或云资源。

天空复用 Poly Haven 的 [Overcast Soil (Pure Sky)](https://polyhaven.com/a/overcast_soil_puresky)，作者 Sergej Majboroda / Jarod Guest，[CC0](https://polyhaven.com/license)。原始 8192×4096 JPG 与来源、哈希、雾参考许可位于 `../art-source/Backlund/sky/`。调色脚本 `scripts/prepare-overcast-sky.py` 产生 2048×1024、38,236 字节冷灰蓝夜间 JPG；保留云层、压低亮区、去暖色、暗地平线，处理首尾和天顶。Pillow/numpy 仅为离线工具，不进入小程序。

运行纹理使用既有 `/static/` 图片机制打包，`TextureLoader` 加载 `/static/sky/backlund-overcast-night.jpg`；无新下载域名。`OvercastSky` 用方向采样等距柱状全景，只使用 viewMatrix 旋转，位移不造成视差；一份球体背景、一次绘制，不写深度、不参与雾或照明。加载失败保留暗蓝背景并记录 sky.error。镜头向上俯仰扩展至 -65°，其余操控/碰撞沿用。

`GroundFog` 参考 [the-red-reddington 的 HeightFog](https://codepen.io/the-red-reddington/pen/wBGQQwO) 的材质注入和高度/时间组织方法，按公开 Pen 的 MIT 许可改编；具体复用范围与许可正文见素材目录。参考版使用 r181，本项目适配 r172 的实际 ShaderChunk，不升级 Three.js。

雾对街景、角色和新增亮窗原材质使用链式 `onBeforeCompile`，共用 uniforms；雨 Shader 与 HUD 不加入雾。顶点位置使用蒙皮/形变后的 `transformed`，再应用 batching、instancing 和 modelMatrix。片元按世界 Y 衰减，以世界 XZ 两层低频噪声采样，用时间、风向和速度平移噪声。世界覆盖固定，近镜头与覆盖边界 smoothstep 淡出；原地转镜头不会移动噪声或覆盖中心。r172 的标准 fog_fragment 位于颜色转换之后，因此在 opaque_fragment 后、tone mapping/sRGB 前混合线性雾色，原贴图、灯光、阴影和透明度流程保留。没有平面雾卡、全屏白层或新增距离 Fog 对象。

集中调参：`src/sub-pack-2/roam/helpers/street-atmosphere-settings.ts`。

| 参数 | 当前值 / 含义 |
| --- | --- |
| sky.brightness / tint / rotation | 1 / 白色乘色 / .35 弧度；支持运行时调整 |
| sky.horizon | `#283440`，低处平滑接地平线 |
| fog.color | `#5d5e55`，淡黄灰；与夜色一起经 ACES 输出 |
| fog.ground / height / heightExponent | .08m / 2.1m / 1.45，墙脚浓、向上淡出 |
| fog.density / maxOpacity | .085 / .72，浓雾团与薄雾间隙各自保留浓度上限，避免远处全部饱和 |
| fog.start / nearFade | 1.4m / 2.2m，3.6m 完成淡入，近处也能辨认浓淡；镜头紧前方仍柔和淡出 |
| fog.noiseScale / noiseStrength | .20 / 1，两层噪声经 .25–.75 平滑重映射，强化雾团/间隙 |
| fog.wind / speed | XZ=(-1,-.18)，归一化后 .9m/s；主层漂移速度为上一版的 5.625 倍，副层较慢并偏转 |
| fog.coveragePadding / edgeFade | 12m / 10m；覆盖自动拟合真实 GLB 世界包围盒，当前中心(0,0)、半宽(92,92)m，整片140×140m城市与四角都在完整雾区内，边缘淡出位于城市外 |
| fog.hazeDensity / hazeHeight / hazeMax | .008 / 13m / .22，较弱的高处远景过渡，保留钟楼轮廓 |

`tick` 只更新共享 uniform，不逐帧编译材质；隐藏暂停时雾与动画共同停时，卸载恢复材质钩子并释放天空贴图/几何/材质，迟到的天空加载会释放。

复现检查（在 character-miniprogram）：

```bash
node scripts/test-sky-fog.mjs
npm run test:night
npm run test:lighting
npm run test:rain-audio
node scripts/test-roam.mjs
npm run build
python3 scripts/validate-sky-fog.py
python3 scripts/validate-city-fog.py
```

原生路线验收使用官方 wechatide-skill 0.3.11：合成触点进入实际 Page.forwardCanvasEvent，由真实帧循环行走，经过南巷、街角、22 号，再原地环绕、抬头、观察教堂方向并读取 GPU program 链接日志。证据为 `validation/sky-fog-wechat.json` 和 `sky-fog-*.jpg`。`zenith-inspection` 为暂停后独立检查镜头，专门检查全景极点；单独标注，不算生产跟随镜头的运动范围。逻辑检查与纹理首尾/极点指标为 `validation/sky-fog-logic.json`。这些是开发者工具证据，真机性能/触控仍需设备验收。

后续用户验收：天空通过；首版雾覆盖和动态未通过，因此天空文件/参数保持。雾修订验证见 `validation/city-fog-wechat.json`、`city-fog-whole-city.jpg`、`city-fog-drift-{0,3,6}s.jpg`。使用原生 GPU 对四角分别开/关雾读像素，确认整个地面而非十字街被覆盖；冻结雨、角色、镜头，只改变雾时间，比较0/3/6秒，隔离出雾自身的空间浓淡和漂移变化。四角和俯视使用检查镜头，不冒充角色可行走位置。最终视觉效果仍由用户复验。
