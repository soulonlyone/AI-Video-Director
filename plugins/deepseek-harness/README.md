# AI Video Director × DeepSeek Harness — V1.1 Alpha 4.2

实验性 DSH 原生导演辅助层。Alpha 4.2 默认对话式人工确认与局部反馈闭环；继承 Alpha 4.1 的通用创意辅助：原创技法卡、按媒介/表达目的/可选题材线索/工具检索、代表段落的创意验证与证据审阅。保留 Alpha 3 版实际生产闭环（版本化固定渲染配置、终端签名、真实静帧、诊断）。保留 Alpha 2.1 的低开销上下文、简明审批、原有门禁和人类终验。复用 V1.0 的 189 条导演规则，不新增艺术流派、固定风格或模板。Skill 仍是知识来源，插件负责将部分流程转为可验证状态、工具门禁和人类决策。

## 已验证环境

- 唯一声明兼容的 DSH 版本：**0.4.0-rc.1**；Node 24+。原 Alpha 1.1 已在 Windows Desktop 独立测试环境完成受管理安装和真实机械契约；Alpha 2 / 2.1 / 3 / 4 / 4.1 在 Linux 的真实 DSH CLI 完成标准 managed bundle 测试。
- Alpha 2 新增真实独立子 Agent 审阅调用、实际 FFmpeg 渲染、文件验真、停止持久化、原生人类决策接口。确定性本地测试模型不代表真实导演能力。
- 正向人类决策使用模拟问答服务做单元验证；真实 headless 契约验证无法得到人类回复时不会通过。Desktop 实际正向交互、真实视频项目和艺术质量提升仍须验证。

## Alpha 4.2 交互（默认 conversation）

- 常规预演/终验仅在既有门禁要求时发起一个 DSH 原生阻塞式单选问题；三个短选项（继续/验收、想调整、先暂停），支持宿主原生「其他」自由文本。真实作品优先，一句自然问话，重要未验/已知问题不省略义务，完整报告留存。
- 例如先看样片，再问「可以按这个方向继续吗？」用户回答「太暗了」，原生反馈记入项目状态，保留受影响范围、版本和稳定问题 ID；明确意见直接局部返工，无需再次批准续作。使用 `director_record_fix`、真实新证据及原有审查；不明确时先用普通聊天只问一个问题，纯提问先回答。反馈不等于批准，正式渲染门禁保持锁定；原样确认必须再由实际用户原生确认，不重复询问已经批准的同一版本。
- 只有原生明确按钮或无条件的确切肯定用语（例如「可以」「确认验收」）能够授予当前请求；「可以，但是……」、问题、普通聊天、模型伪造参数、取消/缺失答复皆不构成原生授权。明确暂停与超预算仍要求人类原生续作；涉及锁定内容、授权边界、续作、重开继续用原有固定确认卡。
- 不允许靠重命名问题或再次提审重置预算；实际局部变更后必须登记受影响的新证据，终验反馈返工还需提交内容已变化的成片。反馈状态跨会话恢复，不影响旧项目的已有效授权。
- 可选 `approvalStyle: compact` 恢复旧式两选项卡片；默认 `conversation`。普通聊天的简短程度仍由模型遵守提示；具体自由文本入口和媒体展示取决于实际 DSH 客户端。最终验收永远由人类操作。

## Alpha 4.1 创意辅助（默认 adaptive）

**本次不增加审查门禁、人工确认次数、返工预算或通用创作风格规则。** 针对“现有3D模型只平移/特写、明明允许添加元素却没有使用”的反馈，构建的是辅助选择与实现知识，不强制使用某技法或承诺审美。原 V1.0 规则保留，知识库示例均为原创抽象示例，不复制现有广告、音乐或美术资产。

- 38 张原创建议卡，覆盖揭示、空间、主体/环境交互、摄影、叙事、设计、声音、剪辑与合成；四种媒介（3D/MG/生成/实拍）× 12 种目的 × 6 个工具族（通用、Blender、Remotion、Web、生成、实拍），可选 16 种题材路由线索（不限于这些题材），内部基于表达目的/实际媒介/题材建议选择不同机制。每卡给出现实人类艺术实践参考（如静物摄影、舞台布光、装置艺术、编辑设计）、原创场景、适用性、反例、最低成本验证和具体工具实现入口。无需使用全部，也不设置技法数量评分。
- `director_creative({"medium":"3d","goal":"product","engine":"blender"})` 默认输出 3 张卡（光影揭示、遮挡揭示、主体/环境协作）。可以指定 `channel:"effect"` 查合成特效，或 `channel:"cinema"` 查摄影；`ids` 支持 1–3 个明确技法 ID，允许跨媒介参考（见 `alpha4-catalog.mjs`）。每次最多4卡、4200 Unicode 字符，同一不确定性只取需要的卡。短提示仅随登记新方案返回，不在每次状态更新重复发送。系统不会自动搜索网页，也不会自动执行 Blender 或调用外部 AI。
- 题材和表达目标分离：产品宣传只在有明确产品任务时作为默认候选；“宣传片、预告、品牌”不等于产品广告。人物纪实、剧情、文化历史、自然、教育科普、资讯、社会、品牌、生活方式、运动与艺术等有各自建议；没有匹配的题材使用 `general`，也允许使用自由题材文本（未知值自动回退至 general）、原创或明确跨题材/媒介借鉴。示例：`director_creative({"medium":"mg","goal":"narrative","topic":"history","engine":"remotion"})`。主题只用于建议检索，不写入锁定授权、不限制风格、不强制分类。
- 工具映射只是条件化实现知识，不会自动发现已安装版本、实际插件、模型结构或支付能力。Agent 必须先核实实际文件、对象、工具和授权；不能把技术说明当能力证据。按用户边界可建辅助模型、独立灯光或环境、合成等，不能虚构产品功能或改变锁定主体。
- `director_begin` 可选 `creativeStudy`（最多3个不同代表段落），每项 `segment, basis, change, implementation, test`：真实观察及未证实项、具体画面变化的动机、实施方式及能力限制、低成本对比验证。它与现有计划一起持久化；`director_status(view:"plan",segment:ID)` 可恢复。它不是事实证明/授权或评分。若既有预演有效，不为补填该字段而重提交计划；新创意有实质修改时沿用原门禁与失效规则。
- 开放式创作的规划响应如果存在未记录的复杂/产品创意、疑似纯相机动作或开放问题，可产生一个短创意提示及 2–3 个具体画面候选（启发式，不是审美判定，不因缺少技法或 study 阻塞）。现有创作者/审查者工作流的 review 提示检查实际作品中的画面变化、主体特征和动机；只有明确缺陷才建议一个局部替代与验证，使用原有预算。无感知能力依然明确未验证，静止和直接图文均可有效。执行模式不主动推翻既定创意，创意辅助不扩大权限。
- 配置 `creativeAssist: adaptive`（默认，按任务复杂度和实际问题给候选；与模型名称无关）、`light`（每次普通检索缩至2卡）、`guided`（最多4卡，遇到未解决的创意不确定性提供较强提示）、`off`（禁用创意卡与辅助提示，保留原有门禁）。手工选择具体 ID 最多3卡。辅助不会自动调用模型、重复生成方案、增加子 Agent 或循环；不能硬控模型遵循建议。

请优先尝试多种开放创作目的明确的任务，例如产品预告、人物纪录、历史文化、科普、剧情、品牌故事等；对比未启用插件/Alpha 3/Alpha 4.1 的实际样片，而非方案文字。测试设计见 [创意 A/B 验证](creative-benchmark.md)。模型不一定采用建议，机械测试不代表质量提升。

## 1. 独立安装

下载 [Alpha 4.2 bundle](../../dist/ai-video-director-dsh-1.1.0-alpha.4.2.tgz)，或从完整仓库离线打包：

```sh
cd plugins/deepseek-harness
npm run pack:bundle
```

打包器原样复制 V1.0 的 SKILL.md 与 references。不要直接对源码子目录普通 npm pack，不要用 overlay 替代标准 bundle 或添加版本豁免。用独立 DSH_HOME 和 profile，避免影响现有桌面任务。PowerShell（请替换路径）：

```powershell
dsh --version
$env:DSH_HOME = "C:/path/to/isolated-avd-home"
dsh --profile avdtrial --from-default-profile headless --dump-config
dsh plugin --profile avdtrial add "C:/path/to/ai-video-director-dsh-1.1.0-alpha.4.2.tgz" --offline
dsh --profile avdtrial --dump-config
```

Desktop 无独立 dsh 命令时，从本机实际 CLI 入口运行，勿猜路径。headless 适于机械测试；真实制作须使用支持 DSH 原生人类问答和（可用时）子 Agent 的交互环境。若版本不符，停止安装，不绕过版本门。仅在独立 home 内卸载：`dsh plugin --profile avdtrial remove ai-video-director-dsh`。

### 从 Alpha 2 / 2.1 / 3 / 4 / 4.1 升级（保留正在制作的项目）

停止或保存当前任务，确认没有正在运行的正式渲染；备份测试 profile 配置和项目的 `.director/`，特别是 `state-v2.json`。在同一专用 DSH_HOME/profile 内通过原生管理器安装新 tarball；如管理器要求先卸载旧 bundle，先备份并仅卸载该 bundle，再安装，恢复原有 `ai-video-director-alpha` 行的项目配置并显式启用。无需删除、手改或重建项目状态，也不应重复登记已有效的预演。重新启动带新 bundle 的 DSH 会话，检查包版本为 `1.1.0-alpha.4.2`，用 `director_status` 验证同一项目的阶段、授权和阻塞，确认新版工具存在。安装本身不等于启用，也不等于门禁纳管通用 shell。不要在仍运行的会话中覆盖其代码。

### 配置

安装默认为禁用。参照 [profile.patch.example.yml](profile.patch.example.yml) 覆盖目标 profile 的现有 `ai-video-director-alpha` 行，不重复 insert；配置覆盖会替换整项。真实生产不启用 `probe`，设置已存在的项目根目录以及本机 ffprobe（PATH 或绝对路径）。以下两种纳管方式可以组合：

- `renderTools`：列出已注册的正式渲染工具的**准确名称**，预演工具不应列入。插件不会自动识别随意命名的工具、通用 shell 命令或所有媒介引擎。
- `renderJobs`：操作员在可信本地配置中指定固定可执行文件、参数和实际输出，Agent 只能通过 `avd_render` 选择已配置的 job ID，不能提交任意命令。例（需替换为实际 Blender 安装及项目文件；实际脚本必须将成片写到配置的输出路径）：

```yaml
- id: ai-video-director-alpha
  disabled: false
  config:
    projectRoot: 'C:/path/to/video-project'
    ffprobePath: 'C:/path/to/ffprobe.exe'
    renderTools: []
    renderJobs:
      - id: formal-v1
        executable: 'C:/path/to/blender.exe'
        args: ['-b', 'project.blend', '-P', 'render.py']
        output: 'renders/final-v1.mp4'
        kind: delivery
        timeoutMs: 600000
```

只配置你信任的程序与参数，先创建输出目录。渲染器由 Node 以固定 argv、项目工作目录直接启动，不经 shell；不要把它视为通用终端沙箱或允许模型修改配置。预演可使用已有低成本工具，最终正式制作走受控工具。输出不能覆盖旧文件；新版本使用新的路径/job。启用后调用 `director_status`，核对当前阶段、阻塞原因及准确工具名，实际探针/拒绝记录才是门禁生效的证据。

## 2. 执行流程（原有规则的运行时映射）

| 阶段 | 运行时工具 | 门禁或记录 |
| --- | --- | --- |
| 开工、继续项目 | director_status、director_begin | 保存内容边界、实际脚本/源文件哈希、美术/声音方向、段落连续性、路径决策与风险；简单低风险一个方案即可，复杂项目至少两个实质不同的方案。开放创作可先按需调用 director_creative，记录代表段落 creativeStudy，无额外门禁。 |
| 低成本预演 | director_submit_previs | 代表关键帧必需；登记风险、段落、覆盖范围、真实观察与未验证项；动态/声音风险须对应视频/音频证据；文件哈希、格式、ffprobe 元数据检查 |
| 导演审查 | director_review | 真实子 Agent 返回审阅结果，复杂任务无法独立审查时必须有原生人类确认；简单任务可自审；同证据同角色禁止重复审查 |
| 特定决策 | director_request_plan_change、director_human_decision(previs) | 锁定脚本、内容、源文件、权限升级等变更，以及确需人类决定的预演，走 DSH 原生问答；普通模型文字不能代替批准 |
| 正式制作 | avd_render 或已纳管的原生工具 | 使用当前计划、真实预演与审查；状态或证据过期、未解决问题、已停止/已验收均阻断 |
| 局部返工 | director_record_fix | 按问题 ID 累计，保留不受影响段落的证据；现有 WF06：同问题局部修正最多 3 次，连续 2 次无改善停止，同阶段核心重构最多 2 次；达到边界请人类处理 |
| 实际交付 | director_submit_delivery | 实际成片文件、工程已验证项、感知未验证项和已知问题；并非质量通过 |
| 最终验收 | director_human_decision(final) | 仅真实 DSH 人类答复可验收具体文件版本，修改后旧验收失效；重新开启须人类确认 |

状态文件为项目内 `.director/state-v2.json`，原子写入和跨进程写锁。Alpha 1 的 `.director/state.json` 保留，但不直接继承旧证据和审批，需要重新登记。状态锁或渲染中断时关闭正式门禁，人工检查是否仍有进程运行并恢复，不要让 Agent 随意删除锁。项目间使用独立 profile/目录。

## 3. 低开销上下文与审批

- 常驻阶段提示包含压缩的导演红线、判断标准和相关模块路由，不再在每轮请求中重复注入整套 Markdown；所有 V1.0 原文件仍原样打包。摘要不是所有详细规则。第一次涉及相关专业决策且上下文缺少原文时，使用 `director_knowledge({"module":"camera"})` 等按需读取，已经在当前上下文的资料不重复读取；上下文丢失后恢复相关模块。
- `director_knowledge` 的模块 ID 为 `skill/core/story/art/camera/motion/editing/sound/antiAI/tech/quality/workflow/cases/mg/generated/3d/live/state`。例如 `{"module":"workflow","ruleIds":["WF06.03"]}` 只读取原子规则行。不会返回任意文件路径，未找到的规则会明确报错。
- 不带参数的 `director_status` 与普通状态修改工具只返回阶段、版本、阻塞、计数和少量问题摘要；没有丢弃本地完整状态。可按需选择 `view:"plan" / "evidence" / "issues" / "delivery"`；前三种可加 `segment:"段落ID"` 局部读取。`view:"full"` 仅用于手动诊断，非默认恢复路径。摘要中截短会标注；精确锁定范围和脚本须从完整计划恢复。
- 子 Agent 收到与当前审阅有关的选定方案、范围、真实证据与开放问题，而非重复传入完整历史及无关字段。仍由真实 DSH 子 Agent 作出审阅、当前证据绑定不变。必要时可继续读权威知识或项目局部状态。
- 人类审批先呈现实际关键帧、样片或成片，再以简短文字说明需要决策的事项、方向、未验证/缺陷和文件位置。预演、终验及重开卡的标题、问题、正文合计硬限制 100 个 Unicode 字符；重大变更及续作 160 字，常规对话式卡片采用三个短选项及原生自由文本，重大变更、重开与续作保留固定确认。聊天只需展示实际作品，附言最多一句（30 字），不重复长报告；自由聊天仍是提示约束，并非硬截断。完整报告持久化到本地，按需使用 `director_status(view:"approval",reportId:ID)` 或打开对应 `.director/approval-*.json`，出现「先看详情」时须先查完整范围，不能隐去风险。没有任何待人工预演门禁时拒绝重复例行审批。最终验收始终需要原生人类操作。
- 详细审批请求与完整证据绑定保存为项目内 `.director/approval-<uuid>.json`，批准收据附报告路径；人类可以让 Agent 打开报告，无需在确认界面阅读整篇 JSON。若摘要标注有省略或多文件，须核对完整清单后确认。该机制不宣称 Native UI 自带视频播放/图片嵌入；Agent 需以实际宿主能力呈现作品或提供可访问文件。
- `director_status({"view":"metrics"})` 显示当前进程各阶段插件生成提示、工具返回和审批摘要的 UTF-8 字节与次数，重启清零；不等于真正计费 Token，也不包含宿主历史、模型生成和服务端缓存。

## 4. Alpha 3 实际生产配置（可选启用）

原有 renderTools / renderJobs 配置仍有效。正在测试 Alpha 2.1 的项目可继续使用旧版 tarball，不自动升级。以下适配能力均由操作员信任的配置决定，而不是模型自己修改配置或扩大权限。

### 4.1 版本化渲染配置

[production.patch.example.yml](production.patch.example.yml) 提供可替换模板。每个 `renderProfiles` 项声明固定绝对可执行文件、固定 argv（必须恰好出现一个独立 `{output}` 参数）、项目内已存在的输出目录、格式、超时和 `role`。Agent 只能选择配置 ID 与安全版本 ID。

- `role: previs`：`avd_render_previs(profileId, version)`，只允许在已建导演方案、权威源未变化且未停止/验收时运行固定低成本配置。类型可为实际 frame/clip/audio。成功产生文件不自动提交或通过预演审查。
- `role: delivery`：`avd_render_version(profileId, version)`，复用既有完整正式渲染门禁；输出为 `输出目录/配置ID-r导演修订号-版本ID.扩展名`，不可覆盖已有文件。预演和正式输出共用活动渲染锁。预演同一配置同修订连续失败两次停止；正式渲染失败仍按既有行为停止。
- 操作员负责配置实际与媒介匹配的引擎、输入、输出脚本及低成本预演参数；程序以固定 argv 直接执行，不经过 shell 或模型拼接命令。不能当作通用安全沙箱。当前用 FFmpeg 实际验证；Blender、MG、AI 生成等实际项目适配仍需当地工具及输出路径支持。

### 4.2 终端正式渲染入口

可选 `shellPolicy` 读取 DSH 原生 `ToolExecution.arguments`；例如已核对的 `bash.command` 和 `terminal_send.text`。配置具体文字 token 序列（包含 Windows 路径中的程序 basename、忽略大小写及 .exe），不能用任意正则或自动把所有终端命令视为渲染。

- `mode: guard`：检测匹配后仅允许根 Agent 在既有正式门禁通过时执行；未匹配的正常工具不受影响。真实 Bash/FFmpeg 前置拒绝和通过后执行已测试。
- `mode: managed-only`：检测匹配后始终拒绝裸终端入口，引导至受管渲染配置。配置项参数无法解析时拒绝该调用；不要使用过宽的签名阻断非渲染用途。
- 显式签名识别是有限的防误用手段，可能有误报，也无法理解任意脚本内部、变量组合、别名、间接/拆分终端输入或外部进程。**不是 shell 沙箱或不可绕过的安全机制**；未配置时不改变原 Alpha 2.1 终端行为。
- `requireManagedDelivery: true` 可选严格来源门禁：交付只接受当前计划及预演绑定下由受管正式渲染生成、实际文件哈希一致的成片。旧产物、预演或裸终端输出不满足严格来源；不要在已有未验收外部成片项目中无准备启用。默认 false，其他合法引擎仍可按现有证据与人工验收流程交付。

### 4.3 实际静帧取证与诊断

配置本机可信 `ffmpegPath` 后，`director_sample_media({"source":"renders/final.mp4","times":[0.5,2.2]})` 从实际本地视频解码 1–8 张静帧（省略时间则取 5 个代表位置）。每张最大约 640 像素边长，不主动放大；文件及 manifest 保存在项目 `director-evidence/`。记录请求寻址时间、源/图像哈希，读取同一源与时间组合时校验并复用；证据损坏时拒绝，绝不静默覆盖。可再通过现有预演证据工具注册适用帧。它只提供实际静帧，**不等于连续观看、精确帧 PTS、听感或审美审查**，不会自动注入图像或调用付费模型。

`director_production_report()` 输出本地持久化的原生工具结果/门禁事件计数、正式/预演来源、返工、审阅、人类决策和插件字节指标。默认仅计数，不显示具体成片路径；`detail:true` 可看当前成片来源。交付文件变化标为 stale；原 Alpha 2 产物没有新增绑定字段，不伪装为 Alpha 3 严格受管输出。事件日志 `.director/production-events.jsonl` 有 2 MiB 上限，不记录脚本、命令参数、素材、模型正文或会话 ID；记录失败不改变门禁。正常生产请仅提供脱敏计数复盘，勿公开整个项目状态或报告。完成某个工具不等于产出质量通过。

## 5. 验证

```sh
cd plugins/deepseek-harness
npm test
npm run test:live -- -- dsh
npm run test:live:alpha1 -- -- dsh
npm run test:live:production -- -- dsh
npm run test:live:creative -- -- dsh
npm run test:live:dialogue -- -- dsh
```

Node 24+。Windows Desktop 实际 CLI 入口可用固定前缀参数，环境变量 `AVD_DSH_ELECTRON=1`；真实契约需要 FFmpeg/ffprobe，Windows 设置 `AVD_FFMPEG` 为实际绝对可执行路径，必要时设置 `AVD_FFPROBE`。测试创建独立 home、profile、工程，使用标准 managed bundle，且拒绝不兼容版本对照。保留 Alpha 1.1 历史契约，以旧发行 tarball 运行而非修改旧核心。

Alpha 4.2 本地 50/50 项测试通过（含 9 项新交互契约）；真实 DSH 0.4.0-rc.1 标准 managed bundle 18/18 场景通过（回归7、生产4、创意3、问答4），共89次真实工具调用，其中16次门禁拒绝。新增原生问答契约由独立测试目录中的确定性模拟答复器驱动，正常 bundle 不含答复器；验证原生自由文本、状态恢复、反馈门禁、局部修改、条件性回复拒绝和最终显式回复，不代表真实人类验收或 Desktop 界面视觉体验。同一36次回归机械请求体约3.56 MB（4.1约3.41 MB，约增4.4%），不等于计费 Token。

Alpha 4.1 本地 41/41 项测试通过；真实 DSH 0.4.0-rc.1 标准 managed bundle 契约 14/14 场景通过（回归7、生产4、创意3）。新增跨题材契约覆盖人物纪实、历史文化、剧情、品牌和自由未知题材；创意契约共16次真实工具调用、2次门禁拒绝、19次确定性模型请求。相同36次回归机械请求体约3.41 MB（Alpha 4 约3.39 MB，增幅约0.5%），仍不是计费 Token。所有原有执行门禁和审批流程保持不变。历史 Alpha 4 本地 37/37 项测试通过；标准 managed bundle 的真实 DSH 契约全数通过（回归7场景、生产4场景、创意2场景）。新增创意契约10次真实工具调用、2次门禁拒绝、12次确定性模型请求，验证创意卡、工具映射、跨进程及项目段落恢复，不证明真实模型选择或画面质量。相同36次历史机械请求的请求体由 Alpha 3 的约3.21 MB 增至 Alpha 4 的约3.39 MB（约5.6%），创意工具定义及短提示增加有界开销；真实 Token 和艺术效果仍需人类 A/B 验证。原 Alpha 3 本地 32 项测试通过；旧标准 managed bundle 契约回归 7 场景、33 次工具调用、8 次拒绝，1 次实际 FFmpeg 渲染与 1 次实际子 Agent 请求。新增生产契约 4 场景（23 次工具调用），验证原生 Bash 渲染签名前置拒绝和通过后执行、无关 Bash、真实预演和两个不同正式输出、拒绝覆盖/外部交付、实际抽帧与复用、短审批报告、跨进程日志恢复及篡改后拒绝验收。前六场景与历史 Alpha 2 的独立测试使用相同 36 次脚本请求；完整 HTTP JSON 请求体合计约 3.21 MB（Alpha 2：21.82 MB；Alpha 2.1：3.08 MB），含宿主历史/工具定义、不含独立子 Agent 的额外请求。这只是同一机械夹具下的请求体积对比，不代表真实付费请求 Token 或艺术质量的改善。用环境变量 `AVD_BASELINE_ALPHA2=1` 执行 `npm run test:live -- -- dsh` 可使用保留的 Alpha 2 tarball 复现旧版（PowerShell：`$env:AVD_BASELINE_ALPHA2="1"`；结束后移除该变量）。测试仅使用合成 64x64 短片，未进行艺术质量或真实视频听感评价。输出本地日志和摘要，公开反馈仅提供脱敏摘要，不上传原始配置、机器路径、会话或素材。

## 6. 能力边界

- 运行时只能强制已纳管工具、状态流转与证据完整性；不能证明画面有创意、模型实际看过视频或听过声音。审查文本仍需模型判断；最终人类实际观看、试听并验收。
- 不强制低风险项目每次等待用户；也不将某一种配色、素材类型、音乐形式、镜头或 PPT 元素变成普遍禁令。项目特定偏好写入项目边界，不写进通用 Skill。
- 通用终端、未注册工具、操作员可写的文件与配置不是对抗性安全边界。真实生产须使用受纳管的正式渲染入口。托管渲染具备单进程活动锁和超时，但不会沙箱化渲染器内部行为。
- 真实 DSH Desktop 的人类批准 UI 和实际商业 MG/3D 视频 A/B 对比仍待验证。不能把机械测试通过当作品质量提升。
- 历史 Alpha 1 overlay 源码留作回归，不是当前 Alpha 4.2 安装路径。
