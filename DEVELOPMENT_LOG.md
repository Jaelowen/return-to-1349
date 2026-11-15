# 开发日志

## 2026-11-15 · 初始化 Three.js 微信小程序项目

### 目标

下载高版本 Three.js 微信小程序适配依赖，建立后续 GLB 角色、骨骼、蒙皮验证的基础项目。

### 已完成

- 确认项目父目录为 `/Users/jaelowen/Downloads/code/wechat`，保留已有 `threejs-miniprogram/`。
- 从 `minisheeep/threejs-miniprogram-template` 的 `weapp-vite` 分支克隆至 `character-miniprogram/`。
- 上游提交：`169b4e5247df8144dec205f548fbe9c8315f8aac`。
- 项目名设为 `wechat-character-miniprogram`；替换作者 AppID 为 `touristappid`。
- 指定 `three` / `@types/three` 0.172.0，适配器 2.0.4，保留 weapp-vite 2.1.4；直接依赖使用精确版本。
- 保留模板的微信 polyfill、构建插件、GLTFLoader 与粒子示例。
- 修正 `dev:open` 命令，避免引用模板未声明的 cross-env。
- 创建 `AGENTS.md`，写入依赖来源、使用流程、验证边界与日志要求。

### 环境与检查

- Node.js：v26.13.1；npm：11.20.0。
- 作者私有源适配器元数据请求返回 HTTP 200，latest 标签为 2.0.4。
- `npm install --registry=https://registry.npmjs.org --no-audit --no-fund`：成功，新增 309 个包并生成 `package-lock.json`。
- `npm ls --depth=0`：成功；核心兼容层 1.1.4、适配器 2.0.4、分包插件 1.0.2、Three.js 0.172.0、weapp-vite 2.1.4 均安装到指定版本。
- `npm run build`：成功（退出码 0），生成 `dist/` 页面、公共依赖、Worker 和 WASM 资源；Vite 实际版本 5.4.21。
- 构建存在单个分包 vendor chunk 超过 500 kB 的体积提示，未阻止构建；手机启动和运行性能尚需测量。
- 安装提示 tsconfck 3.1.6 已停止维护，并提示 4 个原生依赖的安装脚本未列入 allowScripts；当前构建已成功，未扩大脚本授权。
- 微信开发者工具、真机、GLB 实际加载、骨骼蒙皮和性能均尚未验证。

### 下一步

1. 用户在微信开发者工具中导入 `character-miniprogram/`，先检查模板基础渲染。
2. 按需配置自己的 AppID、远程资源合法域名与真机预览权限。
3. 增加简单本地 GLB 和骨骼蒙皮用例，补充生命周期清理并测量真机性能。

记录更新时间：2026-11-15 18:10:18 CST。


## 2026-11-15 · Ubuntu Blender 建模服务器初始化

### 目标与完成改动

- 按用户明确授权，使用 `ssh.txt` 中的 SSH 信息对服务器执行 `server_setup.yaml`；未在日志写入密码或私钥。
- 服务器实测为 Ubuntu 22.04.4 LTS、x86_64、root、Python 3.10.12，初始化前根分区可用约 34 GB。
- 安装基础工具、Blender 图形运行库、Python 虚拟环境工具和 FFmpeg。
- 从官方源下载 Blender 4.5.16 LTS Linux x64（377,826,288 字节），校验 SHA-256 后解压至 `/opt/wechat-modeling/blender/blender-4.5.16-linux-x64`。
- 创建 `/usr/local/bin/wechat-blender` 符号链接和 `/root/wechat-modeling/{scripts,models,renders,logs}`，目录权限均为 0755，所有者 root:root。
- 复用原 YAML，未修改平台驱动、系统 SSH 设置，未重启服务器。

### 执行方式与日志

- 本机控制端：Homebrew Ansible；使用短期 0600 inventory 读取认证信息，任务完成后已删除该临时 inventory。
- 初次执行因 SFTP 模块传输缓慢，在只读检查阶段主动中断（退出码 99）；启用 `ANSIBLE_PIPELINING=1` 后重跑。一次会话中断后确认原控制器已退出，再以独立会话恢复；已安装包被正确跳过。
- 可复现命令（在项目根目录执行，交互输入 SSH 密码）：
  `ANSIBLE_PIPELINING=1 ansible-playbook -i '42.81.81.125,' -u root --ask-pass -e ansible_python_interpreter=/usr/bin/python3 server_setup.yaml`
- 最终执行日志：`logs/server-init-20261115-194050.log`。
- Blender 验证日志：`logs/server-verification-20261115.log`。

### 实际检查结果与版本

- 最终 Ansible：`ok=17 changed=5 unreachable=0 failed=0 skipped=0 rescued=0 ignored=0`，退出码 0。
- Blender：4.5.16 LTS，build hash `3f6797307da5`；`--version` 与 `--background --factory-startup --python-expr` 均成功；内置 `bpy` 读取默认场景对象数量为 3，验证退出码 0。
- 安装包 SHA-256：`23432b064977908beb1ab4b7f32f024e7331105c875c187dce002aff84b10c11`，与 YAML 和官方校验文件一致。
- FFmpeg Ubuntu 包版本：`7:4.4.2-0ubuntu0.22.04.1`；python3-venv：`3.10.6-1~22.04.1`；libgl1/libegl1：`1.4.0-1`；系统 Python：3.10.12。
- 最后实测专用命令链接目标正确、可执行，四个工作目录存在，下载缓存大小正确。

### 进度查看与后续边界

- 本机执行 `tail -f logs/server-init-20261115-194050.log` 可查看安装任务阶段；此次下载、校验、解压均已完成。
- 下载期间 `get_url` 会写 `/root/.ansible/tmp/` 内的临时文件，成功后移至 `/var/cache/wechat-modeling/blender-4.5.16-linux-x64.tar.xz`。仅观察最终文件无法看到下载中的大小。
- 尚未验证 GPU 渲染、角色建模、骨骼动画、蒙皮、GLB 导出、小程序加载或真机性能；本次结果只证明服务器初始化及 Blender 后台启动通过。
- 下一步可在服务器编写 Blender 脚本，导出简单无压缩 GLB，再分阶段验证小程序渲染与动画。

记录更新时间：2026-11-15 19:51:17 CST。


## 2026-11-15 · SSH 绕过 Mullvad 与上行测速

### 用户目标与实际改动

- 按用户明确授权执行 `mullvad split-tunnel app add /usr/bin/ssh`，读回配置确认该路径已加入排除列表，分流保持开启，其他已有排除项保留。
- 本机 Mullvad 版本 2026.5；测试实际调用系统 `/usr/bin/ssh`，未使用 Paramiko 作为数据传输通道。
- 通过 `ssh.txt` 读取登录信息，SSH_ASKPASS 只在认证时提供密码，密码未放入命令行或测速日志。
- 每次测试均建立新的 SSH 连接，禁用连接复用和压缩，用已有主机密钥校验；仅向远端 `/dev/null` 发送随机数据，不保存测速文件。

### 测量方法与结果

- 登录后由服务器输出 READY，再开始计时；上传固定大小的不可压缩随机数据，远端 `dd iflag=fullblock` 完整读入后返回 DONE，收到确认时停止计时。
- 吞吐量 = 字节数 / 耗时；MiB/s 使用 1024²，Mbps 使用十进制。登录认证、随机数据生成时间均不计入传输时间。
- 分流前服务器观察到客户端来源 `23.234.76.185`（与本机 Mullvad Raleigh 出口一致）；8 MiB 测试 90 秒未完成，缩小到 512 KiB 后也因 SSH 连接无响应超时，均未得到有效完整吞吐量。
- 分流后来源变为 `101.5.181.154`；两次 512 KiB 上传成功，耗时 0.0714/0.0647 秒，但包较小，不作为主要带宽估计。
- 分流后两次 8 MiB 上传均成功：3.5795 秒 / 2.2349 MiB/s / 18.7480 Mbps；2.7842 秒 / 2.8733 MiB/s / 24.1032 Mbps。
- 合并 16 MiB、总耗时 6.3637 秒，约 2.514 MiB/s、21.091 Mbps。
- 相比 VPN 路径无法完成测试，直连路径明显改善；因分流前无完整样本，不报告精确提升倍数。结果是此次到该服务器的 SSH 实测，不能等同于宽带标称速率或长期性能保证。
- 原始记录：`logs/ssh-upload-comparison-20261115.json`。

### 使用边界与撤销

- 设置覆盖 `/usr/bin/ssh` 发起的连接；Python Paramiko 自建连接不受该路径排除项覆盖。
- 撤销命令：`mullvad split-tunnel app remove /usr/bin/ssh`。
- 本次未改服务器 SSH 设置、驱动或 Blender 配置。

记录更新时间：2026-11-15 20:04:49 CST。


## 2026-11-15 · 固化 SSH 必须分流准则

- 用户要求：将后续 SSH 远程连接必须分流的规则写入项目 `AGENTS.md`。
- 已新增“SSH 远程连接准则”：要求 SSH 绕过 Mullvad VPN 走本机直连；连接前检查分流状态和实际客户端排除项，明确系统 SSH、Ansible、SCP/SFTP 与 Paramiko 的适用边界，并在首次或网络/客户端变化后用新连接核对出口。
- 涉及命令：`mullvad split-tunnel get`、`mullvad split-tunnel app add /usr/bin/ssh`；本次仅修改文档，未新增依赖，未执行服务器连接或修改 VPN 配置。
- 检查：已回读新增章节，确认原有项目主题和开发规则保留；文档改动无需运行构建或服务器测速。
- 未验证内容与下一步：后续远程操作按该准则执行，本次无新增运行时验证。

记录更新时间：2026-11-15 20:07:05 CST。


## 2026-11-15 · 任务梳理与分流 SSH 复核

### 用户目标与项目任务

- 已读取 `AGENTS.md`、本日志和当前小程序入口、GLTF 示例，项目主题为奥黛丽·霍尔在贝克兰德风格的傍晚雨城漫步。
- 当前优先目标仍是验证链路：基础渲染 → 简单无压缩 GLB → 骨骼动画与蒙皮 → 交互和生命周期 → 真机性能；通过后再逐步制作角色、雨城环境和整合效果。
- 本次 `npm ls --depth=0` 成功：Three.js / 类型 0.172.0、适配器 2.0.4、兼容层 1.1.4、分包插件 1.0.2、weapp-vite 2.1.4 均与指南一致；未新增或更新依赖，未重跑构建。
- 当前页面仍为模板入口、粒子和远程压缩 GLTF 示例；尚未实现项目角色和城市场景，现有 GLTF 示例也不代表骨骼蒙皮或生命周期已验证。

### SSH 实际检查结果

- `mullvad split-tunnel get`：分流开启，`/usr/bin/ssh` 已在排除列表；未修改 VPN 配置。
- 使用 `/usr/bin/ssh` 建立新连接，关闭连接复用；认证信息仅通过临时 SSH_ASKPASS 读取，临时脚本已清理。
- 默认 `~/.ssh/known_hosts` 缺少该服务器记录，首次连接被严格主机密钥检查拒绝；随后复用 `/private/tmp/wechat-server-init/session-*/known_hosts` 中此前保留的相同 ED25519 密钥，在 `StrictHostKeyChecking=yes` 下连接成功，未关闭主机密钥检查。
- 服务器 `42.81.81.125:22` 返回 `SSH_CONNECTION=101.5.181.154 54349 10.209.18.157 22`，本次客户端来源与此前直连记录一致。
- 登录身份为 root，Linux 5.15.0-191-generic x86_64；`wechat-blender --version` 返回 Blender 4.5.16 LTS；根分区可用约 32 GB。
- `/root/wechat-modeling/{scripts,models,renders,logs}` 均存在，本次深度 2 文件检查没有发现文件。远端仅执行只读检查，检查完成后连接正常退出。
- 本地 `logs/` 在会话期间消失，独立验证日志写入失败；未恢复该目录或覆盖用户文件，本次检查结果记录于此。

### 未验证与下一步

- 依赖安装和历史构建已通过；本次只复核依赖和服务器连接，不代表微信模拟器、真机或 GLB 骨骼蒙皮通过。
- 下一步先在微信开发者工具验证基础渲染，并准备简单无压缩、带骨骼与动画的 GLB，分项检查加载、动画、蒙皮、交互及隐藏/卸载资源清理；之后使用用户 AppID 验证真机并测量性能。
- 奥黛丽正式角色、雨城美术、GPU 渲染和完整场景尚未制作或验证。本次未上传、发布小程序，也未修改服务器配置。

记录更新时间：2026-11-15 20:12:21 CST。


## 2026-11-15 · 恢复被旧文件覆盖的 SSH 分流准则

- 用户要求：恢复因旧文件覆盖而丢失的 SSH 必须分流规则。
- 已在 `AGENTS.md` 的“目录”章节前恢复原“SSH 远程连接准则”，涵盖连接前分流检查、系统 SSH、Ansible、SCP/SFTP、Paramiko 边界和新连接出口验证。
- 检查：回读文件，确认恢复章节外的内容逐字保持不变；保留现有开发日志，仅追加本条记录。
- 本次仅恢复文档，无依赖变更、服务器连接或 VPN 配置变更；无需构建或测速，未新增运行时验证。

记录更新时间：2026-11-15 20:14:57 CST。


## 2026-11-15 · 奥黛丽角色建模、骨骼蒙皮与 Mac 交付

### 用户目标与实际改动

- 按用户要求，先检索官方角色发布、公开人设和可复用人体／服装／头发；实际采用 Innerscene 基于 MakeHuman 的 CC0 女性基体和 163 骨骼蒙皮。来源、作者、许可、页面描述与实际 GLB 的差异、候选取舍完整记录于 `art-source/audrey-work/SOURCES.md`。
- 在服务器 Blender 4.5.16 LTS 制作绿白层叠裙装、肩部褶边、泡袖、手套材质、鞋、金色滚边、背部蝴蝶结及垂带、金色卷发和编发、白玫瑰、珍珠与祖母绿饰品；生成并内嵌三张 512×512 PNG。
- 沿用人体躯干、四肢与手指骨骼和蒙皮，调整衣服、肩袖、裙摆权重；新增 36 根裙摆骨骼及 `UmbrellaSocket_R`（父骨骼 `wrist.R`），总计 200 根；所有权重归一化并限制最多四影响。
- 根据实际三视图迭代修复皮肤穿衣、领口开口、裙层穿插、发色和背部垂带；交付保持基础 A 姿态，不包含动画。
- 最终本机文件：`art-source/audrey-hall.glb`；4,936,364 字节（4.708 MiB），1 个蒙皮网格、109,404 三角面、10 材质、3 内嵌图片。
- 可编辑源文件、全新重导入文件、9 张基础／持伞／迈步视图、制作脚本和完整报告位于 `art-source/audrey-work/`。

### 命令、依赖与实际检查

- `mullvad split-tunnel get` 确认分流开启且 `/usr/bin/ssh` 被排除；通过系统 SSH 建立新连接，`SSH_CONNECTION` 来源 `101.5.181.154`，严格核对此前服务器主机密钥。SCP 通过 `-S /usr/bin/ssh` 使用同一客户端；未使用 Paramiko。
- 制作：`wechat-blender -b --factory-startup --python-exit-code 1 --python /root/wechat-modeling/audrey/scripts/build_audrey.py`。
- 验收：`wechat-blender -b --factory-startup --python-exit-code 1 --python /root/wechat-modeling/audrey/scripts/validate_audrey.py`。
- 本机 `python3 -m py_compile` 检查脚本；Khronos glTF Validator 仅装于 `/private/tmp/audrey-gltf-validator`（2.0.0-dev.3.10），未修改小程序依赖或全局 npm 配置。
- 最终 GLB 全新导入 Blender，200 根骨骼、挂点、3 张贴图及蒙皮完整；未绑定顶点 0，最大影响 4，权重和 0.9999998603～1.0000001341；肩、肘、腕、指、髋、膝及裙摆转骨测试全部实际带动顶点。
- 已实际查看最终持伞、屈膝迈步姿势的正背侧渲染。迈步时 4,810 个腿部顶点到实际变形裙网格的射线检查全部命中，最小余量约 7.436 cm，超过 2 mm 的穿出点为 0；仅覆盖该测试姿势及检测范围。
- 本机 Khronos 验收：0 错误、0 警告、7 条未使用 UV 信息。Mac GLB 与服务器及重导入报告 SHA-256 一致：`712d5a97206fc668bd823f2c6d402c579272a8e7d6d750806424fef0023ed793`。
- 制作中修复过发束数值类型／端点计算、穿衣和领口问题；验收排除 Blender 导入器自行生成的骨骼显示用 Icosphere，交付 GLB 本身只有 1 个实际蒙皮网格。最终完整脚本通过并完成验证。

### 边界与下一步

- 本次仅交付角色与蒙皮，不含完整伞、行走动画、雨景和城市；测试图直杆仅为持伞挂点示意，没有导入交付 GLB。
- 微信模拟器、Three.js 页面实际加载、真机帧率和任意大幅动作仍未验证；裙摆为可动画骨骼，无实时布料模拟。下一步再接入小程序，制作行走动画并按目标设备测量与优化面数／骨骼。
- 未发布或上传小程序，未修改服务器安全设置、驱动、VPN 配置或小程序源码依赖。

记录更新时间：2026-11-15 20:59:26 CST。


## 2026-11-15 · 奥黛丽 v2 衣装／淡笑与 v3 头型发型同步修整

### 目标与完成改动

- 按用户后续要求停止完整动作制作，仅保留静态持伞、迈步和左右转头验收。
- 以 `audrey-crossover.jpg` 为参考，从现有 `audrey-hall.blend` 制作 v2：搜索礼裙、蕾丝、刺绣、织锦和低模头饰；实际复用 Poly Haven Floral Jacquard（CC0）、Katsukagi Fabric Lace 040（CC0）、Poly by Google Rose（CC BY 3.0）。链接、作者、许可和修改说明记录在 `art-source/audrey-v2/SOURCES.md`。
- 对原裙装分区重排 UV，加入前裙花卉纹样、深绿织锦、镂空蕾丝及局部叠层；缩小泡袖和领片、收拢肩臂腰身，组合层叠白花、绿叶、垂带和珍珠。原红色来自唇材质，49 个面改回肤色，保留嘴部几何并制作轻微闭嘴淡笑。
- 用户追加头型与头发同步要求后，从已核对的 v2 GLB／Blender 工作源制作 v3。开始编辑前抽样网格和关节位置差均小于 0.00001 米，源哈希写入报告。
- 检查发现早期对未焊接分裂顶点减面导致脸部碎片边界。最终恢复同一 Innerscene／MakeHuman CC0 基体的未减面连续头部，先精确焊接（完整原基体边界顶点为 0）再提取头颈、重做脸型与淡笑，复用原始同名骨骼权重。裙装、身形和原有 200 根骨骼保留，关节位置和层级未改。
- 拟合头顶内层、前额和太阳穴发根，保留卷发中段与发梢体积，渐细根部并保持编发截面；修整耳周覆盖，闭合头顶小孔，移动白花／垂带并连接珍珠垂饰。已生成正面、四分之三、侧面、俯视的同机位前后截图和无损排版对照。
- 最终 Mac 文件：`art-source/audrey-hall-v3.glb`，17,262,948 字节（16.46 MiB），133,223 三角面、200 骨骼、17 材质、9 内嵌图片。v2 阶段模型 `art-source/audrey-hall-v2.glb` 和两个 Blender 源文件均已传回。原始 `audrey-hall.glb` 哈希复核未变。

### 命令、版本与实测

- 制作／对比／回导命令及可复现脚本记录在 `art-source/audrey-v3/README.md`。服务器使用 Blender 4.5.16 LTS，依次执行 `edit_audrey_v2.py`、`edit_head_v3.py`、`compare_heads.py`、`validate_v3.py`；使用 `--python-exit-code 1` 确保脚本异常中止。
- 连接前复核 Mullvad 分流开启且 `/usr/bin/ssh` 已排除，新 SSH 来源 `101.5.181.154`。SCP 通过同一系统 SSH 传输，严格检查既有主机密钥；临时认证脚本已清理。
- v3 从最终 GLB 回导，骨骼、图片、蒙皮及基础 A 姿态完整；动画 0，无未绑定顶点，最多四影响。骨骼 `UmbrellaSocket_R` 及父骨骼 `wrist.R` 保留。
- 已实际查看中性光三视图、四视角头部同机位对照、嘴部正面／四分之三、左右各 35° 转头，以及持伞／迈步正背侧图片。23,011 个纯头骨权重顶点最大跟随误差低于 0.000001 米；迈步检测 4,826 个裙内高度腿部顶点，最小间距约 7.28 cm，超过 2 mm 的穿出点为 0，仅覆盖测试姿势和检测范围。
- v3 本机 Khronos glTF Validator 2.0.0-dev.3.10：0 错误、0 警告、26 条未使用 UV／切线等信息。已导出法线贴图需要的切线。
- GLB、服务器、回导报告和对照报告哈希一致：`e499fc8a843201e000581ae7b1c5c96f07084884551fe548c2ba394bd344e6c8`。本机文件正式落盘前完成复核。
- Pillow 13.0.0 仅装在 `/private/tmp/audrey-review-py` 用于截图无损排版；未修改小程序依赖、全局 npm、AppID 或项目运行源码。此次资产编辑无需小程序构建，未把离线验收描述为真机通过。
- 制作过程中出现过不合格的自动平滑／逐点投射破面，已回退；最终未采用该结果。最终源文件、检查数据和截图以 v3 README 的哈希为准。

### 限制与下一步

- 完整动画、真实伞、小程序页面加载、真机帧率和任意大幅动作尚未验证；本次按用户要求只完成模型美术及静态蒙皮检查。头部恢复连续网格使面数增加，需后续按目标设备再测性能与优化。
- 未发布、上传小程序或向上游推送；未修改服务器驱动、安全设置或 VPN 配置。

记录更新时间：2026-11-15 22:50:33 CST。

## 2026-11-15 23:07:56 CST：最终资产去版本号与过程文件清理

- 用户要求：删除过程文件，将最新成品文件名中的 v3 删除。
- 将已验收最新模型 `art-source/audrey-hall-v3.glb` 改名为 `art-source/audrey-hall.glb`，替换早期同名模型；最终源文件改为 `art-source/audrey-hall.blend`。
- 删除旧版 GLB，以及 `audrey-work/`、`audrey-v2/`、`audrey-v3/` 中的旧源文件、下载副本、过程脚本、日志、回导副本、缓存及过程渲染；先移出并保留最终源文件、参考图和四视角对照图。素材来源与署名整合为 `art-source/SOURCES.md`，当前说明为 `art-source/README.md`。
- 使用本机 Python 3 的 pathlib/shutil/hashlib 执行定向移动和清理，未安装或变更依赖。清理后逐项检查目录，未残留带 v2/v3 文件名。
- 最终 GLB 大小 17,262,948 字节，SHA-256 `e499fc8a843201e000581ae7b1c5c96f07084884551fe548c2ba394bd344e6c8`；改名前后完全一致，GLB 文件头及声明长度通过检查。未重做建模或重新导出。
- 此次只清理本机项目目录，未修改云端文件、小程序源码或依赖；既有离线验收结论保留于资产说明，真机加载与性能仍未验证。历史日志中的旧路径用于追溯，当前文件位置以本条和 art-source/README.md 为准。


## 2026-11-15 23:09:35 CST · 阅读项目资料与分流 SSH 连接复核

- 用户目标：读取 `AGENTS.md` 与开发日志熟悉项目，并完成分流条件下的 SSH 服务器连接；已完整读取两份文档。
- 当前资产以最后清理记录为准：`art-source/audrey-hall.glb` 与 `art-source/audrey-hall.blend`；既有离线验收不代表小程序加载或真机性能已通过。
- 连接前执行 `mullvad split-tunnel get` 和 `mullvad status`：分流开启，`/usr/bin/ssh` 已在排除列表，VPN 仍连接 Raleigh，所示 IPv4 为 `23.234.78.68`；未修改 VPN 配置。
- 使用 `/usr/bin/ssh` 新建连接至 `root@42.81.81.125:22`，设置 `ControlMaster=no`、`ControlPath=none`、`StrictHostKeyChecking=yes`，复用此前保留的已校验 ED25519 主机密钥。密码由临时 SSH_ASKPASS 读取，未进入命令行或日志；临时脚本已自动清理。
- 服务器实测 `SSH_CONNECTION=101.5.181.154 60237 10.209.18.157 22`；来源与历史直连出口一致，且不同于当前 Mullvad 出口，确认本次 SSH 绕过 VPN。
- 登录身份 root，Linux `5.15.0-191-generic x86_64`，Blender `4.5.16 LTS`，根分区可用约 32 GB；只读检查完成，SSH 正常退出，退出码 0。
- 无依赖变更，未修改远端文件或配置，无需运行小程序构建。本次只完成资料阅读与连接复核；小程序加载、完整动画、雨城场景与真机性能仍待后续验证。


## 2026-11-16 00:10:28 CST · 原生横屏奥黛丽 Walk 最小验证页

### 用户目标与改动

- 读取 `AGENTS.md` 和最新日志，复核本地依赖与最新角色资产。最新 GLB 为 200 骨骼、17 材质、9 内嵌图片，包含 JOINTS/WEIGHTS，无动画；本地及服务器无可复用行走动作。
- 默认 `src/pages/index/index` 替换为原生 WXML WebGL2 Canvas 横屏预览：角色居中、固定四分之三视角、简单地面和基础灯光，模型加载后用 `AnimationMixer`、`LoopRepeat` 自动播放 `Walk`。
- 新增 `src/helpers/walk-preview.ts`：沿用 `adapter.useCanvas` / `useFrame`（毫秒转秒）与 `three-setup` 渲染器；显示阶段、循环数、FPS 和蒙皮顶点位移，记录腿／手臂／裙摆探针；隐藏暂停、显示恢复，卸载中止请求并释放模型、纹理、骨架和渲染器，处理异步加载期间隐藏／卸载。
- 使用用户提供的 AppID 更新 `project.config.json`；会话中 `ssh.txt` 被改名为 `config.txt`，后续临时认证脚本使用新路径。未记录密码。同步更新指南和 README 中此前的 touristappid 描述。
- 新增 `scripts/serve-model.mjs`、`model:serve` 命令；只监听 `127.0.0.1:8766`，只提供 `assets/audrey-walk.glb`。模型留在 `src/` 和 `dist/` 外，以 HTTP 开发资源加载，不塞进小程序主包。
- 保留原有适配插件、`prefixGlobal.manualInject`、分包配置和锁定版本；增加可通过 `WALK_MODEL_URL` 配置模型地址的构建常量及 `build.target: es2015`。开发者工具日志曾报告 `common/chunks/vendor.js: SyntaxError: Unexpected token ?`，因此转换页面／公共包语法；未手改 dist 或 node_modules。

### Blender 动作制作与资产

- 通过 Mullvad 分流检查，确认 `/usr/bin/ssh` 被排除；新连接来源 `101.5.181.154`，使用系统 SSH/SCP 和既有严格主机密钥。自动审批曾拦截脚本上传；用户明确允许将 `scripts/build_walk.py` 上传到 `42.81.81.125:/root/wechat-modeling/walk-test/` 并执行后继续。
- Blender 4.5.16 LTS 从最新 GLB 新建验证用程序化步态：24 FPS、帧 0–48、2 秒，双腿交替、手臂反摆、上身及 36 根裙摆骨骼轻微摆动；无水平根运动，仅鞋底竖直贴地修正。不是正式角色行走或动作捕捉。
- 可复现命令：`wechat-blender -b --factory-startup --python-exit-code 1 --python scripts/build_walk.py -- INPUT.glb OUTPUT_DIR`。
- 交付测试副本：`character-miniprogram/assets/audrey-walk.glb`、`audrey-walk.blend`；GLB 17,437,144 字节，Walk 600 通道、200 骨骼、17 材质、9 内嵌图片。SHA-256：`1bbb5dfa7277138ecc14cd14625cda45510dc50d929c48157e3dfe4a2347e414`。
- 首次导出从 1/24 秒起始并有一个非根蒙皮网格警告，收尾已改为时间范围 0–2 秒、独立网格根节点；重新导出、回导、下载并核对哈希。
- 原 `art-source/audrey-hall.glb` 哈希复核仍为 `e499fc8a843201e000581ae7b1c5c96f07084884551fe548c2ba394bd344e6c8`，未修改原始成品。模型来源／许可继续见 `art-source/SOURCES.md`。

### 实际检查

- `npm ls --depth=0`：Three.js / 类型 0.172.0、适配器 2.0.4、polyfill 1.1.4、分包插件 1.0.2、weapp-vite 2.1.4；无依赖安装或升级。
- 最终 `npm run build` 退出码 0；公共 vendor 约 806 kB，保留大于 500 kB 的提示。最终页面／App／共享 JS 通过 Acorn ES2015 语法解析；模板 Worker 原文件不参与该结论（其中 worker-adapter 含 ES2018 对象 rest，当前无压缩模型不使用 Worker）。
- Blender 新导出 GLB 回导：9 个时刻顶点均有限，左右脚交替，最大位移约 0.597 米，首尾变形顶点最大误差 0 米；实际报告 `validation/walk-report.json`。
- 复用此前 `/private/tmp/audrey-gltf-validator` 中 Validator 2.0.0-dev.3.10，最终 0 错误、0 警告、26 条信息；报告 `validation/gltf-validator.json`。
- 本机 HTTP GET 200，返回 17,437,144 字节，Content-Length、响应哈希与最终文件一致；其他路径返回 404。资源服务已重启并保持运行。
- 全量 `tsc --noEmit` 未通过，错误来自模板粒子示例既有的 2 个 `@/helpers` 别名解析及 1 个扩展名缺失的 OrbitControls 导入；未扩大修改这些示例。

### 模拟器、阻塞与真机边界

- 已通过 Computer Use 手动导入根目录；首次 CLI open 报服务端口关闭；首次导入曾报 `getaddrinfo ENOTFOUND servicewechat.com`，随后系统 DNS 恢复，未修改系统 DNS/VPN 配置。
- 使用工具自带 wechatide 技能；官方接口授权任务最终返回 authorized，版本 equal、loginExpired=false。额外开窗创建了空白调试窗口，自动 console／currentPage 查询返回 `MCP_INIT_ERROR: This operation was aborted`，开窗查询最终为 `MCP_TOOL_ERROR: terminated`。
- 用户本次明确反馈“完美！测试通过”，记录为用户确认模拟器通过。代理未独立保存两轮完整播放、循环计数或 FPS；最终时间起点／层级修正后的模型未再次得到独立模拟器记录。不能将构建、离线验证或用户反馈写成代理已完成两轮实测。
- 真机 GLB 加载、蒙皮、帧率、内存、温升、前后台和长时运行仍未验证。当前本机地址不能用于手机；后续需要 HTTPS 模型地址和合法域名。未主动预览上传、发布小程序或推送仓库。
- 运行命令、来源、调试方法及全部边界见 `character-miniprogram/WALK_PREVIEW.md`，汇总记录见 `validation/runtime-result.json`。


## 2026-11-16 00:27:03 CST · 确认微信开发者工具 CLI 客户端分流

- 用户要求将 CLI 客户端也加入 Mullvad 分流排除列表。
- 读取本机官方 `Contents/MacOS/wechatide` 和 `Contents/MacOS/cli`：二者均为 shell 启动脚本，最终通过 `ELECTRON_RUN_AS_NODE=1` 执行同一个 `/Applications/wechatwebdevtools.app/Contents/MacOS/Electron`。CLI 是独立进程，但实际可执行文件与开发者工具 GUI 相同；不是另一个通用 Node 或 bash 客户端。
- 该 Electron 路径原本已在排除列表。本次仍按用户要求执行 `mullvad split-tunnel app add /Applications/wechatwebdevtools.app/Contents/MacOS/Electron`，退出码 0，返回 `Added path to excluded apps list`。
- 再执行 `mullvad split-tunnel get`：分流开启，Electron 路径存在一次，原有 SSH 及其他应用排除项保留。无需排除整个 shell 或通用 Node。
- 本次只核对／确保分流配置，没有重新运行 CLI/MCP 取证，不能据此认定此前超时已修复；无依赖或小程序源码改动，无需构建。


## 2026-11-16 00:33:54 CST · 初始化 wechat 根 Git 仓库并整理首次推送文件

- 用户明确要求初始化当前 wechat 文件并推送到 `https://github.com/Jaelowen/wechat`，禁止推送 `config.txt`。
- GitHub 插件查询返回 404；改用本机已登录 Jaelowen 的 `gh` 查询，确认目标为该用户的空私有仓库，远端 `git ls-remote --heads` 为空。未新建仓库或更改可见性。
- 在根目录执行 `git init -b main`，设置 origin 为用户指定 HTTPS 地址；提交身份仅写入本仓库，使用 Jaelowen 的 GitHub noreply 邮箱，未修改全局 Git 配置。
- 将两个子目录自带的完整 `.git` 分别保存到根 `.git/local-repository-backups/character-miniprogram.git` 和 `threejs-miniprogram.git`。源码作为普通文件加入根仓库，原上游历史保留于本机备份，不上传这些元数据。
- 新增根 README、`.gitignore` 和 `.gitattributes`；忽略 `config.txt`、旧名 `ssh.txt`、开发者工具私有配置、环境／密钥文件、node_modules、dist、miniprogram_npm、缓存、日志和系统文件。保留项目源码、package-lock、模型与 Blender 源文件、验证报告、素材署名、旧适配库源码及其 LICENSE。
- 首次暂存 97 个文件，约 98.39 MiB；逐项 `git check-ignore -v` 确认 config.txt 等被排除。暂存区无 gitlink，无大于 100 MiB 的文件；在本机以配置中的实际密码检查全部暂存 blob，无密码副本，另未发现私钥／GitHub 令牌模式。检查不输出凭据值。
- 本次仅整理版本控制与文档，没有修改小程序运行源码或依赖，无需重跑此前已通过的构建。远端提交与推送结果在完成后另记。


## 2026-11-16 00:35:29 CST · 首次 GitHub 推送完成

- 初始提交 `96f3d236229233274e057426cb30d204fde46e02`（`Initialize WeChat 3D character validation project`）已通过 `git push -u origin main` 成功推送到用户指定的私有仓库 `Jaelowen/wechat`，退出码 0，新建远端 main 并建立跟踪关系，未使用 force。
- 远端接收完整源码、角色与 Walk GLB、Blender 可编辑源文件、锁文件、文档和验证记录，共 97 个文件；Git 实际传输压缩包约 35.29 MiB。
- 已复核提交树不含 config.txt，配置文件仍保留在本机；两个原子目录 Git 历史备份可读取其原 HEAD。此条成功记录作为后续文档提交同步。
