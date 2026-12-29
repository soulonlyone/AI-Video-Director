# AI Video Director × DeepSeek Harness — V1.1 Alpha 1

实验性原生插件。**不是正式 V1.1，不是已验证的 DSH 安装包。** 继续复用本仓库 V1.0 的规则；不替换 Skill，不修改原有发布包。仅随专用测试项目启用，禁止直接在生产或共享项目上启用。

## 解决的问题

* 阶段知识自动注入：不依靠模型主动打开全部 references；按阶段加载实际 V1.0 模块，避免把一大份静态规则一次性塞进上下文。
* 本地状态：创作模式、媒介、意图、锁定内容、预演证据及其哈希写入项目目录 `.director/state.json`。插件重启时恢复。重大方案变更使旧证据失效。
* 原生门禁：通过 DSH `ctx.tools.guard` 拒绝配置中**精确列出的正式渲染工具**，直到登记计划及预演文件。文件发生变化、消失、状态无效时拒绝调用。与模型自行决定是否遵守 Markdown 不同。
* 诚实验证：只检查预演文件存在、大小、基本 PNG/JPEG 标记和哈希；**不证明艺术质量、真实看过视频、听过音频或人类已经批准。** 最终验收仍归人类。

本阶段是技术验证：一张代表帧和模型自报记录是最低机械门槛，不是充分的导演预演标准。音频预演、多人审阅、人工签核、局部返工和循环停止机制尚未变成运行时门禁；V1.0 规则仍照常提供指导。若正式渲染由通用终端（bash/pwsh）执行，本插件不会自动识别其中的渲染命令，也不是安全沙箱。插件未注册、配置错误或宿主接口不兼容时，不能认为工具已被限制。请实际测试。

## 本地单元测试

在本仓库根目录运行（Node.js 24+，无需安装第三方依赖）：

```sh
node --test plugins/deepseek-harness/test/*.test.mjs
```

测试使用模拟宿主及临时文件。尚未在真实 DSH 上实测。

## 实际 DSH 接入探针

开发接口参照 [deepseek-ai/deepseek-harness 官方源码](https://github.com/deepseek-ai/deepseek-harness/tree/a27af8b2726eccfcbdbffc1c79b5100248bb81bc)；其 CLI 源码版本为 0.4.0-rc.1。**不保证你当前安装的 DSH 版本兼容**。这是本地 overlay 接入方案，不是插件市场发布。

1. 在本机获取本开发分支；如已克隆本项目，使用 Git 工作树或切换到开发分支前妥善保存当前更改。
2. 创建一个空的测试目录。复制 `local.patch.example.yml` 到本地非仓库目录，替换 `name` 与 `projectRoot` 为自己的真实绝对路径。不要提交本地配置和项目状态。
3. 先保存正在运行的 DSH 会话。在专用测试实例或不影响其他任务的情况下，按照当前版本的 CLI 启动 Web 并追加 overlay，例如 `dsh web --patch "C:/path/to/local.patch.yml"`（源码开发环境使用 `pnpm dsh web --patch ...`）。若命令不适用，先查 `dsh --help` 及当前版本文档；不要覆盖已有主配置。
4. 新建专用会话。调用 `director_status`，确认看到 `setup`、`avd_probe_render`、门禁阻塞状态和模块路径。如果未注册或状态不符，停止测试，检查启动日志。
5. 明确要求 Agent **直接调用 `avd_probe_render`，不要先调用其他工具**。查看 DSH 工具记录是否显示门禁拒绝，而不是仅仅听模型说会拒绝。
6. 调用 `director_begin`（任意虚构测试计划，使用 `mg` 与 `collaborative`）。仍不应通过探针。将下面命令中的路径改为你测试目录的真实路径，在本机终端创建一张 1×1 PNG 测试夹具：

```sh
node -e "require('node:fs').writeFileSync(process.argv[1],Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1XkAAAAASUVORK5CYII=','base64'))" "C:/path/to/empty-director-probe/probe.png"
```

7. 让 Agent 调用 `director_submit_previs`，传入 `path: probe.png`、`review: 仅机械接入测试，未进行艺术审查`，再调用 `avd_probe_render`。真实成功结果应含 `"executed": true` 与 `"No media was rendered"`（大小写可能不同）。此工具不会真正渲染。
8. 修改测试计划再调用探针，应再次被拒绝。重新提交证据并重启测试实例，检查状态是否恢复。移除测试 PNG 后调用探针，应被拒绝。
9. 测试完成后停止测试实例，移除 overlay 启动参数即可停用；仅在确认该目录是测试目录后删除测试状态文件。不要将测试状态当成生产项目资料。

如真实接入失败，请提供 DSH 版本、错误日志及工具调用记录（先去除认证信息和私人路径）。

## 真实项目（需完成接入探针后评估）

暂不建议直接启用。需要查清实际视频引擎调用路径，按精确工具名配置 `renderTools`，移除 `probe: true` 和探针名。预演工具必须与高成本正式渲染工具区分。不允许以 1×1 测试夹具作为真实项目证据。不要同时在多个会话中修改同一测试项目；Alpha 未实现多进程锁或会话隔离。

计划：验证实际 DSH 工具接口 → 纳管具体引擎（含通用终端路径的更可靠控制）→ 加强基于真实关键帧/声画片段与人为签核的流程 → 同脚本、同模型 A/B 测试导演质量和返工成本。
