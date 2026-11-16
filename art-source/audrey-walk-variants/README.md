# 奥黛丽三段持伞行走

从已验收 `../audrey-umbrella/audrey-umbrella.blend` 创建工程副本；原角色、原 Walk 及原持伞工程均未覆盖。人物、雨伞几何、材质、贴图和 200 根骨骼沿用原资产，仅改变左侧空手的肩／上臂、肘、腕和手指动画。素材来源继续见 [持伞素材署名](../audrey-umbrella/SOURCES.md)。

## 成品

- `audrey-walk-variants.blend`：可编辑工程副本，默认 Idle；含四段动作。
- `audrey-walk-variants.glb`：18,073,824 字节（17.24 MiB）；四段动作各 2 秒／24 FPS／0–48 帧／600 采样通道。
- `scripts/build_variants.py`：基于源 Walk 复制曲线，编辑左侧动作并导出。
- `scripts/validate_variants.py`：最终 GLB 全新回导，与原持伞 GLB 比较。
- `scripts/validate_three.js`：实际 GLB 和生产轮播器的浏览器测试。
- `validation/`：对应最终哈希的报告与同相位正侧面、后摆终点、空手特写。

## 最终动作

三段行走共用自然松握：掌心略向身体，四指以不同弯曲量轻收，拇指搭在食指侧面，保留指尖空隙。手指局部变换在全部三段和全部帧完全相同。Idle 保留原来的姿态。

| 动作 | 最终行为 |
| --- | --- |
| `Walk_Swing` | 前摆屈肘，回到身后时逐渐伸直；后摆只略过身体后侧。后摆终点屈肘约 0.24°，前摆约 58°；肩到手腕由约 44.60 cm 变为 39.02 cm，不是固定屈肘等半径画弧。 |
| `Walk_Lift` | 上臂收在身侧，前臂向腰前轻提再回落。按用户最后反馈放慢：每一秒的抬手／回落分别用 0.2 秒平缓加速、0.6 秒插值进度匀速、0.2 秒平缓减速；肩、肘、腕均在关节空间插值，不只控制腕部 IK 目标；前方缓停后再返回。仅重排左臂节奏，不降低整个 clip 的 timeScale。 |
| `Walk_Outward` | 保留髋侧向外小弧摆，带轻微前臂／手腕转动后收回，与前两段保持轮廓差异。 |

动作2上臂收拢已单独减速：局部旋转峰值由 137.3°/s 降至 40.1°/s。这样避开近伸直手臂用 IK 末端缓动时，上臂仍快速折向身体的问题。

动作2手腕峰速从初次方案约 1.439 m/s 降到 0.688 m/s，另外两段分别约 0.524 / 0.603 m/s，三段节奏接近。数值由 24 FPS 腕骨位置相邻帧差分计算，用于相同模型内比较。

三段在帧 0 和 48 的全部骨骼姿态相同，步态相位相同。根、双腿、裙摆、躯干、头和右侧持伞手／挂点保留原 Walk。模型前方 Blender -Y / glTF +Z。新工程不是重新绑定骨骼或替换原角色。

## 播放

默认小程序入口已改为这个 GLB，按按钮：

- 持伞行走：从 `Walk_Swing` 的第 0 帧开始。
- 每走完 2 秒完整步态周期，在同一落脚相位按 `Walk_Swing → Walk_Lift → Walk_Outward → Walk_Swing` 轮换；混合 0.18 秒，前后动作同步从相位 0 继续。
- 站立撑伞：0.3 秒过渡到原 Idle；再次行走重新从 Swing 开始。

生产轮播器为 `character-miniprogram/src/helpers/walk-cycle.ts`，以实际传入 Mixer 的动画时间累计，跨边界时拆分 delta，避免帧率造成相位偏移。起步混合 0.25 秒；中断混合时从当前权重继续，权重和始终保持 1，避免快速启停时落回绑定姿势。页面隐藏停止推进，显示恢复；原有卸载释放保持。

在 `character-miniprogram/`：

```sh
npm run model:serve
npm run build
```

微信开发者工具打开已有项目并编译，URL 为 `http://127.0.0.1:8766/audrey-walk-variants.glb`。浏览器验收页 `http://127.0.0.1:8766/review` 通过 TypeScript 5.7.3 临时转译同一份生产轮播器，不维护两份轮播算法。模型服务限定已知模型、预览页和 Three.js 模块，不提供项目树或私密配置。

## 可复现命令

需 Blender 4.5.16 LTS。以下从仓库根目录执行，将 wechat-blender 换成实际可执行路径。本次在服务器 `/root/wechat-modeling/audrey-walk-variants/` 的源副本制作，经系统 SSH / SCP 取回。

```sh
wechat-blender -b --factory-startup --python-exit-code 1 \
 --python art-source/audrey-walk-variants/scripts/build_variants.py -- \
 art-source/audrey-umbrella/audrey-umbrella.blend art-source/audrey-walk-variants

wechat-blender -b --factory-startup --python-exit-code 1 \
 --python art-source/audrey-walk-variants/scripts/validate_variants.py -- \
 art-source/audrey-umbrella/audrey-umbrella.glb \
 art-source/audrey-walk-variants/audrey-walk-variants.glb \
 art-source/audrey-walk-variants/validation

wechat-blender -b art-source/audrey-walk-variants/audrey-walk-variants.blend \
 --python-exit-code 1 --python art-source/audrey-walk-variants/scripts/review_variants.py -- \
 art-source/audrey-walk-variants/validation
```

## 验收范围

- Blender 回导：三段每段 49 帧，变形顶点均有限、首尾接缝误差 0；共同起止全部骨骼误差 0、三段手指局部变换差 0、非左臂骨骼对原 Walk 的矩阵差 0。Idle 对原导出差小于 0.000001。详见 blender-validation.json。
- 已查看同相位三段正侧面、伸直的后摆终点和手部特写。图片帧 0／24 的姿态与最终减速版一致；减速改变抬落过程，不改变这两个关键姿态。
- Three.js r172 加载实际最终 GLB，通过共同姿态／手型／步态比较；1.99 秒时仍为 Swing，满 2 秒才轮换；序列和所有切换相位正确。一个 6.125 秒增量也得到正确片段和相位。不同阶段停止后 Idle 权重为 1，重新开始始终 Swing 第 0 帧；快速启停权重和误差 0。详见 three-validation.json。
- 微信模拟器重新加载最终模型后，代理观察到 Swing → Lift → Outward 的反复轮换，完成 43 个步态周期后停止到 Idle，再启动为 Swing；显示约 60 FPS，见 wechat-runtime.json。该结果不代表手机性能。
- glTF Validator 2.0.0-dev.3.10：0 错误、0 警告、34 条信息（原有 UV／切线、非二次幂贴图等）。
- `npm run build` 与 `git diff --check` 通过；依赖版本沿用项目锁文件，未安装或升级小程序依赖。
- 真机性能、温升、显存与任意新动作的连续碰撞未验证。原模型仍约 14.3 万三角面、200 骨骼和 9 张图片；本机 HTTP 仅适用于开发。未上传或发布小程序，未推送仓库。

源 .blend SHA-256：`4b31c62eb54c4754c9c06173d9daec6822deb45d454c17abdb487a148b2ef91e`。
最终 GLB SHA-256：`6153975afb69f4daee038e6aa0e0880c13efad158c2e4af154e2a078a5931205`。
