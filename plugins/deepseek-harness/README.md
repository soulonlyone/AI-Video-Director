# AI Video Director × DeepSeek Harness — V1.1 Alpha 1.1

**实验性标准 DSH bundle（Alpha 1 的分发及契约测试修订，不是正式 V1.1）。** 继续复用本仓库 V1.0 规则；不替换 Skill、不修改原有发行物，不改变 Alpha 1 的原生门禁核心。仅用于独立测试 profile。

## 已验证与尚未验证

基线 `1.1.0-alpha.1`（提交 `1e12c50c7e409e356d0deb1896e02fa5d4454f9c`）已经在 **Windows Desktop DSH 0.4.0-rc.1（内置 Node 24.22.3）** 的独立 headless profile 以原生 overlay 测试通过：

- 核心单元测试 9/9；8 个真实 DSH 进程复用一个持久化会话，26 对真实工具调用与结果、34 次脚本模型请求。
- 10 次渲染探针：7 次真实 guard 拒绝，3 次放行；阶段知识随实际请求更新，重启恢复、计划修订、证据篡改/删除等符合预期。
- 原始报告记录 323/323 项断言通过；在开发环境复核了原始调用记录、请求边界、状态快照、源码及阶段模块哈希（历史 Windows CRLF 换行与仓库 LF 的差异已核实）。
- 真实模型请求由本地确定性测试模型产生，未评价真实模型的导演能力；探针不渲染。没有公开原始报告、会话、配置、个人路径、日志或证据包。

本修订新增标准 bundle 清单、独立安装知识目录、精确运行时声明和可重复的真实宿主契约。**打包、离线 npm 安装及模拟宿主验证已完成；Alpha 1.1 的 DSH 受管理安装与真实宿主回归尚需在实际 DSH 中执行。** 不外推到其他 DSH 版本、Desktop 主 profile、Web profile 或生产引擎。

## 1. 安装方式：标准 bundle（优先）

目标 DSH：**仅 0.4.0-rc.1**。精确版本锁是刻意设计，不是“所有 0.4 版本兼容”的声明。官方 [bundle 安装规范](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/publish.md) 支持 `dsh.bundle.patch` 和 `engines.dsh`，DSH 在其受管理的安装/加载路径上检查兼容性。

下载本分支的 [ai-video-director-dsh-1.1.0-alpha.1.1.tgz](../../dist/ai-video-director-dsh-1.1.0-alpha.1.1.tgz)，或从完整仓库源码离线打包：

```sh
cd plugins/deepseek-harness
npm run pack:bundle
```

打包器将 V1.0 的真实 references 原样复制到 bundle 的 `knowledge/references/`；无需 npm 发布、构建脚本许可或克隆到固定目录；可独立安装 tarball。**不要直接对源码子目录执行普通 npm pack，也不要把仓库根地址当成 bundle 安装。** 使用上面的打包器或已打包的文件。

先保存正在运行的任务，使用独立 DSH_HOME（不要复用现有桌面配置）。下面为 PowerShell 例子，所有路径均为占位符，先检查 `dsh --version`：

```powershell
$env:DSH_HOME = "C:/path/to/isolated-avd-home"
dsh --profile avdtrial --from-default-profile headless --dump-config
dsh plugin --profile avdtrial add "C:/path/to/ai-video-director-dsh-1.1.0-alpha.1.1.tgz" --offline
dsh --profile avdtrial --dump-config
```

`--from-default-profile` 会替换目标 profile；仅用于本次全新的测试 home。Desktop 没有独立 dsh 命令时使用其实际 CLI 入口和内置运行时，不覆盖桌面 profile。若你的 DSH 安装器/CLI 拒绝版本或安装失败，停止并保存日志，不添加兼容性豁免。

### 安装即禁用，显式配置才启用

Bundle 以 `disabled: true` 安装，避免影响其他项目。**已安装不代表 guard 已加载。** 使用 [profile.patch.example.yml](profile.patch.example.yml) 在专用 profile 的 `cordis.patch.yml` 或临时 overlay 中覆盖现有 `ai-video-director-alpha` 行，设置 `disabled: false` 与真实测试项目根目录；不要再次 insert 原生插件。修改时保留其他配置（一个 config 覆盖会替换整项）。

确认 `dsh --profile avdtrial --dump-config` 显示 bundle 行和显式配置，随后实际调用 `director_status` 并检查 `guardedTools`。在真实工具记录看到探针拒绝/放行前，不得认为保护已生效。

卸载（仍在独立 home 内）：`dsh plugin --profile avdtrial remove ai-video-director-dsh`。只删除明确用于本次实验的目录，不影响现有工作。

## 2. 回归验证

### 本地单元与离线打包测试

Node.js 24+，需要 npm 可执行或 `npm_execpath` 指向 npm CLI：

```sh
cd plugins/deepseek-harness
npm test
```

使用 `--test-isolation=none` 避免 Windows 沙箱的 Node 测试子进程 `spawn EPERM`。仅核心 9 项可用 `node --test-isolation=none --test test/core.test.mjs` 运行。打包测试仍需要启动 npm 子进程并创建临时目录；若被沙箱限制，应在明确许可的本地终端运行，不省略测试或把 EPERM 算为成功。

### 真实 DSH 契约（非模拟宿主，需实际 DSH）

自动创建新的临时 DSH_HOME、独立 headless profile、临时项目；打包并通过真实 `dsh plugin add` 安装，检查 profile 的 bundle 清单、默认禁用、版本不符的无害测试包被拒绝，再通过现有 bundle 行启用。随后使用只绑定 127.0.0.1 的确定性 OpenAI-compatible 测试服务运行同样的 8 个场景。

从插件目录：

```sh
npm run test:live -- -- dsh
```

或指定实际 DSH 可执行文件（不使用 shell 脚本）：

```powershell
$env:AVD_DSH_ELECTRON = "1"
npm run test:live -- -- "C:/path/to/DeepSeek Harness.exe" "C:/path/to/@deepseek-ai/dsh/lib/bin.js"
```

Desktop 路径必须由本机确认；不可猜测、复制其他机器的路径。该命令不调用真实付费模型、不读原桌面 profile，不允许版本豁免，不直接调用 `core.mjs` 或伪造工具结果。若实际 CLI 不支持管理命令、沙箱禁止启动进程或安装失败，测试应失败，不能自动降级到 overlay 后宣称 bundle 测试通过。

预期原生契约：8 个进程/同一会话，26 次真实工具调用、7 次 guard 拒绝、3 次探针执行、2 次非 gate 预期错误及 34 次测试模型请求。逐项核验实际工具 call/result ID、磁盘状态、模型请求中注入的阶段和知识文件内容。版本负向对照由独立 profile 中要求 DSH 0.0.0 的无害 bundle 验证。命令输出本地证据目录和 `summary.json`；失败时保留日志。如需反馈，请只提供脱敏摘要及必要错误信息，不公开原始请求、会话 ID、机器路径或配置。

## 3. 原生 overlay（仅保留历史诊断路径）

旧版实测路径 `local.patch.example.yml` 仍可在完整源码 checkout 下通过 `--patch` 加载原始 `index.mjs`。该路径不是标准 bundle 安装，不能以此证明版本门通过，不应用于生产，不作为新版契约的失败回退。

## 4. Alpha 的能力和限制

* 自动注入阶段知识、项目状态落盘、重启恢复、方案修订使旧证据失效。
* 原生 `ctx.tools.guard` 拒绝配置中**精确列出的正式渲染工具**，直到登记计划及预演文件。证据变化、删除或状态不合法时拒绝。
* 仍只核查证据存在、大小、基本 PNG/JPEG 标记及哈希，不代表真正评估画面质量、连续声画、音频听感，也不等于人类批准。最终验收仍由人类负责。
* 不识别通用 bash/pwsh 内的渲染命令，不是安全沙箱。未注册的工具没有门禁保护。不具备多进程写锁，不要同时让多个会话修改同一项目。
* 不使用 1×1 测试夹具作为实际视频预演。实际引擎工具纳管、人类签核、局部返工、循环停止机制待后续开发。
