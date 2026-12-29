# AI Video Director × DeepSeek Harness — V1.1 Alpha 2

实验性 DSH 原生执行层。复用 V1.0 的 189 条导演规则，不新增艺术流派、固定风格或模板。Skill 仍是知识来源，插件负责将部分流程转为可验证状态、工具门禁和人类决策。

## 已验证环境

- 唯一声明兼容的 DSH 版本：**0.4.0-rc.1**；Node 24+。原 Alpha 1.1 已在 Windows Desktop 独立测试环境完成受管理安装和真实机械契约；Alpha 2 在 Linux 的真实 DSH CLI 完成标准 managed bundle 测试。
- Alpha 2 新增真实独立子 Agent 审阅调用、实际 FFmpeg 渲染、文件验真、停止持久化、原生人类决策接口。确定性本地测试模型不代表真实导演能力。
- 正向人类决策使用模拟问答服务做单元验证；真实 headless 契约验证无法得到人类回复时不会通过。Desktop 实际正向交互、真实视频项目和艺术质量提升仍须验证。

## 1. 独立安装

下载 [Alpha 2 bundle](../../dist/ai-video-director-dsh-1.1.0-alpha.2.tgz)，或从完整仓库离线打包：

```sh
cd plugins/deepseek-harness
npm run pack:bundle
```

打包器原样复制 V1.0 的 SKILL.md 与 references。不要直接对源码子目录普通 npm pack，不要用 overlay 替代标准 bundle 或添加版本豁免。用独立 DSH_HOME 和 profile，避免影响现有桌面任务。PowerShell（请替换路径）：

```powershell
dsh --version
$env:DSH_HOME = "C:/path/to/isolated-avd-home"
dsh --profile avdtrial --from-default-profile headless --dump-config
dsh plugin --profile avdtrial add "C:/path/to/ai-video-director-dsh-1.1.0-alpha.2.tgz" --offline
dsh --profile avdtrial --dump-config
```

Desktop 无独立 dsh 命令时，从本机实际 CLI 入口运行，勿猜路径。headless 适于机械测试；真实制作须使用支持 DSH 原生人类问答和（可用时）子 Agent 的交互环境。若版本不符，停止安装，不绕过版本门。仅在独立 home 内卸载：`dsh plugin --profile avdtrial remove ai-video-director-dsh`。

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
| 开工、继续项目 | director_status、director_begin | 保存内容边界、实际脚本/源文件哈希、美术/声音方向、段落连续性、路径决策与风险；简单低风险一个方案即可，复杂项目至少两个实质不同的方案 |
| 低成本预演 | director_submit_previs | 代表关键帧必需；登记风险、段落、覆盖范围、真实观察与未验证项；动态/声音风险须对应视频/音频证据；文件哈希、格式、ffprobe 元数据检查 |
| 导演审查 | director_review | 真实子 Agent 返回审阅结果，复杂任务无法独立审查时必须有原生人类确认；简单任务可自审；同证据同角色禁止重复审查 |
| 特定决策 | director_request_plan_change、director_human_decision(previs) | 锁定脚本、内容、源文件、权限升级等变更，以及确需人类决定的预演，走 DSH 原生问答；普通模型文字不能代替批准 |
| 正式制作 | avd_render 或已纳管的原生工具 | 使用当前计划、真实预演与审查；状态或证据过期、未解决问题、已停止/已验收均阻断 |
| 局部返工 | director_record_fix | 按问题 ID 累计，保留不受影响段落的证据；现有 WF06：同问题局部修正最多 3 次，连续 2 次无改善停止，同阶段核心重构最多 2 次；达到边界请人类处理 |
| 实际交付 | director_submit_delivery | 实际成片文件、工程已验证项、感知未验证项和已知问题；并非质量通过 |
| 最终验收 | director_human_decision(final) | 仅真实 DSH 人类答复可验收具体文件版本，修改后旧验收失效；重新开启须人类确认 |

状态文件为项目内 `.director/state-v2.json`，原子写入和跨进程写锁。Alpha 1 的 `.director/state.json` 保留，但不直接继承旧证据和审批，需要重新登记。状态锁或渲染中断时关闭正式门禁，人工检查是否仍有进程运行并恢复，不要让 Agent 随意删除锁。项目间使用独立 profile/目录。

## 3. 验证

```sh
cd plugins/deepseek-harness
npm test
npm run test:live -- -- dsh
npm run test:live:alpha1 -- -- dsh
```

Node 24+。Windows Desktop 实际 CLI 入口可用固定前缀参数，环境变量 `AVD_DSH_ELECTRON=1`；真实契约需要 FFmpeg/ffprobe，Windows 设置 `AVD_FFMPEG` 为实际绝对可执行路径，必要时设置 `AVD_FFPROBE`。测试创建独立 home、profile、工程，使用标准 managed bundle，且拒绝不兼容版本对照。保留 Alpha 1.1 历史契约，以旧发行 tarball 运行而非修改旧核心。

Alpha 2 真实契约：6 个进程/场景、30 次工具调用、8 次门禁拒绝、1 次实际 FFmpeg 测试渲染、1 次实际子 Agent 请求、36 次确定性模型请求；验证重启状态、证据失效及停止。测试仅使用合成 64x64 短片，未进行艺术质量或真实视频听感评价。输出本地日志和摘要，公开反馈仅提供脱敏摘要，不上传原始配置、机器路径、会话或素材。

## 4. 能力边界

- 运行时只能强制已纳管工具、状态流转与证据完整性；不能证明画面有创意、模型实际看过视频或听过声音。审查文本仍需模型判断；最终人类实际观看、试听并验收。
- 不强制低风险项目每次等待用户；也不将某一种配色、素材类型、音乐形式、镜头或 PPT 元素变成普遍禁令。项目特定偏好写入项目边界，不写进通用 Skill。
- 通用终端、未注册工具、操作员可写的文件与配置不是对抗性安全边界。真实生产须使用受纳管的正式渲染入口。托管渲染具备单进程活动锁和超时，但不会沙箱化渲染器内部行为。
- 真实 DSH Desktop 的人类批准 UI 和实际商业 MG/3D 视频 A/B 对比仍待验证。不能把机械测试通过当作品质量提升。
- 历史 Alpha 1 overlay 源码留作回归，不是 Alpha 2 安装路径。
