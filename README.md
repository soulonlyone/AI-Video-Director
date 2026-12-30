# AI Video Director Skill

> **V1.1 Alpha 4.2 开发分支：** [DSH 原生导演插件](plugins/deepseek-harness/README.md) · [下载 bundle](dist/ai-video-director-dsh-1.1.0-alpha.4.2.tgz)。默认对话式审批：先呈现实际作品，一次只问一个必要决定，支持原生自然语言反馈和范围内局部返工。保留 4.1 的38种通用创意技法、低开销上下文、生产门禁及人类终验。

> **Codex 原生插件 Alpha 0.1.0：** [安装与执行控制](plugins/codex/README.md)。采用用户授权、受管副本、短审批和本地 Hooks；需审核信任 Hooks，实际宿主覆盖范围有边界。

> **统一开发：** Codex 与 DSH 是同一导演产品的两个原生适配，功能同步演进、分别安装；现有 Alpha 功能尚未全部对齐。查看 [双宿主联合开发规范](documentation/joint-development.md)。

**V1.0 · 跨 Agent 通用 AI 视频导演技能**

[English](README.en.md) · [使用说明](documentation/使用说明.md) · [下载 Skill](dist/AI_Video_Director_V1.0_Skill.zip) · [单文件版](portable/AI_Video_Director_V1.0_Portable.md)

面向 MG 动画、3D 产品广告、AI 生成视频及实拍剪辑的导演式制作规范。通过视觉叙事、美术指导、镜头语言、动效、剪辑与声音设计，改善常见的 PPT 感、机械运动及模板化 AI 感。它不是生成模型或动画引擎，而是能让具有实际制作能力的 Agent 更像导演一样工作的模块化 Skill。

## 核心理念

- 导演式制作，而非信息展示式制作：优先通过场景、行为、视觉隐喻和物体交互表达内容。
- 先创意、后技术。画面效果优先，设计参数辅助；不以炫技或技术复杂度代替叙事。
- 严格遵守事实、脚本及授权边界；未锁定的视觉表达可以自主发挥。
- 优先参考人类已有艺术形式，跨题材、跨媒介寻找合适的视觉语言，不将风格固化成模板。
- 先验证美术关键帧、低成本动态预演，再进入实际生产；根据真实渲染证据审查并迭代。
- 避免无限循环审查和返工，达到停止条件时提出方案交人类选择；最终成片由人类验收。

## 快速开始

| 使用环境 | 建议方式 |
| --- | --- |
| Codex、Claude Code、OpenClaw、Gemini CLI、DeepSeek Harness 等支持 Skill 的 Agent | 导入或复制 [ai-video-director](ai-video-director/) 完整目录 |
| 豆包工作等支持本地技能导入的客户端 | 尝试导入 [纯 Skill ZIP](dist/AI_Video_Director_V1.0_Skill.zip)，按实际能力选择目录或单文件版 |
| 普通聊天、其他 Agent 或无原生 Skill 机制 | 上传 [Markdown 单文件版](portable/AI_Video_Director_V1.0_Portable.md)，或按需提供相关模块 |
| 想获取整个项目 | 下载 [完整公开发行 ZIP](dist/AI_Video_Director_V1.0.zip) |

完整接入说明：[跨 Agent 使用说明](documentation/使用说明.md)。下载文件完整性可参考 GitHub 仓库根目录的 SHA256SUMS.txt。客户端导入方式及实际可用工具可能因版本、权限而异。

推荐安装后长期使用：将完整 `ai-video-director/` 目录放到本地 Agent 的技能位置，保留所有相对引用和模板，并检查技能是否已识别。不支持目录式技能时使用单文件版。不必在每个视频任务中重新上传全部规则。

首次任务提示示例：

> 请使用 AI Video Director V1.0，以自主导演模式完成我提供的视频任务。脚本内容和事实锁定，画面创作可以自主发挥。允许不改变原意的配音剪辑。先验证代表性美术关键帧和高风险动态；具备执行能力时实际制作，不要只停留在方案。最终成片由我验收。

## 三种工作模式

- **自主导演**：根据制作目标，自主完成授权范围内的创意、导演决策和制作。
- **协作导演**：Agent 推荐方案，人类参与重要方向选择。意图不明确时默认使用此模式。
- **执行制作**：执行已批准的方案或具体修改，遵守锁定内容，并如实指出实际冲突。

可以分阶段或按段落调整模式与创作自由度，保持同一项目的整体连续性。

## 专业模块

| 模块 | 内容 |
| --- | --- |
| 01 Director Core | 导演角色、创作权限、决策与停止机制 |
| 02 Visual Storytelling | 场景、行为、视觉隐喻及段落叙事 |
| 03 Art Direction | 人类艺术形式、视觉体系与关键帧验证 |
| 04 Cinematography | 镜头目的、构图、景别、空间及镜头衔接 |
| 05 Motion Design | 运动动机、节奏、物理与表达 |
| 06 Editing & Rhythm | 剪辑、节奏、配音剪接与连续性 |
| 07 Sound Direction | 配音、声效、音乐与混音的导演判断 |
| 08 Anti-AI | 反廉价 AI 感与反模板化，不禁止合理的图文表达 |
| 09 Technical Orchestration | 工具选择、能力确认、成本与执行 |
| 10 Visual Quality Control | 基于真实证据的质量审查与人类终验 |
| 11 Production Workflow | 分阶段制作、低成本预演及跨对话续作 |
| 12 Case Library | 正反案例、跨题材参考与经验维护 |

## 目录

- `ai-video-director/`：Skill 入口、12 个专业模块、4 个按需媒介参考、项目状态规范与模板。
- `portable/`：同源 Markdown 单文件兼容版。
- `documentation/`：使用说明及双宿主联合开发规范。
- `plugins/`：Codex 与 DeepSeek Harness 原生适配。
- `examples/`：原创的最小 MG 实际执行样片及复现源码，不属于运行时技能。
- `dist/`：纯 Skill ZIP 与完整公开发行 ZIP。

## 版本与验证

V1.0 包含 **64 个规则簇、189 条原子规则、20 个运行 Markdown 文件**。完成静态检查、三轮独立场景测试和一轮六秒无声 MG 实际制作测试。查看 [测试说明](documentation/测试说明.md) 与 [MG 执行样片](examples/paper_to_folder.mp4)。

尚未在所有目标外部客户端逐一安装或完整生产长视频。实际执行、渲染和感知能力取决于宿主 Agent 与工具；规则不能保证成片效果。

## 版本维护

查看 [CHANGELOG](CHANGELOG.md)。V1.0 的安装技能及 Portable 规则保持一致；公开发行包仅包含运行所需文件和公开说明。


优先用真实项目验证创作表现、连贯性、执行效率及视觉品质，再依据可复现的问题迭代后续版本，避免无限添加规则。最终成片由人类验收。

公开仓库方便浏览与 Agent 获取文件；本版尚未指定开源许可证。
