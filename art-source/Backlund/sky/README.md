# 贝克兰德阴云夜空与贴地雾来源

选材：搜索 `overcast night sky 360 panorama`、`dark blue low clouds equirectangular`、纯阴天天空环境贴图。成品夜景常有月亮/星星；对比 Poly Haven Kloofendal Overcast (Pure Sky) 后选择云层更厚的 Overcast Soil (Pure Sky)，调暗白天素材。

- 原图：`overcast_soil_puresky.jpg`，Poly Haven 的 8K tonemapped equirectangular JPG；未覆盖原图。
- 来源：https://polyhaven.com/a/overcast_soil_puresky
- 作者：Sergej Majboroda（原始摄影）、Jarod Guest（纯天空编辑）。
- 下载：https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/overcast_soil_puresky.jpg
- 许可：CC0，https://polyhaven.com/license ，https://creativecommons.org/publicdomain/zero/1.0/
- 原图 MD5：`6e690e8cd4e7aef6f5c04cca62619331`（官方 files API）。SHA-256 及成品指标见 processing.json。

`character-miniprogram/scripts/prepare-overcast-sky.py` 使用 Pillow/numpy，缩小至 2048×1024，去暖色、压缩亮区、冷灰蓝调色、暗地平线、首尾窄带融合和天顶收敛。输出 `src/static/sky/backlund-overcast-night.jpg`，随现有图片打包机制进入 `/static/sky/`，无需新增网络域名/云上传。它仅为可见背景，不用于环境照明，现有灯光保持。

雾参考：https://codepen.io/the-red-reddington/pen/wBGQQwO ，标题 High-Performance Ground Fog for Games (Three.js)，作者 the-red-reddington。按 CodePen 公开 Pen 的 MIT 许可改编，许可正文见 FOG-LICENSE.txt。实际复用：材质遍历去重、链式 onBeforeCompile、向顶点/片元传递世界位置、世界高度衰减和时间/风向 uniform 的组织方法。未复制演示地形、GUI、三维 simplex/FBM；使用本项目的两层二维 value noise、固定世界矩形覆盖、近镜头淡出和米制距离浓度。

参考使用 Three.js 0.181；本实现适配本仓库 0.172：用 transformed 保留骨骼/形变并处理实例和 batching，雾在 opaque_fragment 后、tonemapping/colorspace 前在线性光混合，避免参考在 fog_fragment 后混合造成色域不一致。相邻材质共用 uniform 对象；不改透明度、材质纹理、光照或阴影通道。
