# AI Video Director for Codex — Alpha 0.1.0

Local Codex plugin, developed in the same AI Video Director repository. The DSH Alpha 4.2 bundle and V1.0 knowledge remain unchanged. This first Codex adapter prioritizes authority and visible checkpoints, not new aesthetic templates.

## Install and enable
Requires a Codex build with local plugin management and lifecycle Hooks, Python 3 on Linux; managed production additionally requires working bubblewrap and the chosen engine. From the repository root:
```sh
codex plugin marketplace add "$(pwd)"
codex plugin add ai-video-director@ai-video-director-local --json
codex plugin list --marketplace ai-video-director-local --json
```
Start a new Codex thread. Review and trust the exact hooks via CLI `/hooks` or desktop **Settings > Hooks**. Do not bypass trust. Local installation does not publish a ChatGPT account-wide plugin or hot-reload the current conversation. The installed skill appears as `ai-video-director:ai-video-director`.

If plugin-bundled Hooks are missing from the actual host's Hook list, the owner may explicitly register the same installed scripts at user level without replacing other hooks:
```sh
python3 plugins/codex/register_hooks.py --installed-root <installedPath-from-plugin-add>
```
This is an opt-in user-hook fallback, not a managed policy override; the user must still trust the hooks. The marker prevents bundled hooks from running twice. To remove just this fallback (before uninstalling the plugin), run the same script with `--remove`. No global permission/sandbox setting is changed.

## Interaction
- First message: **启用 AI Video Director，先思考这个预告片的创意，不制作。** Use a dedicated project directory containing your source assets. The plugin stays inactive in unrelated sessions.
- Discuss ideas, see a short recommendation. To authorize a sample, reply **先做一张样片** or **开始样片**. To authorize formal production after valid actual preview files exist, say **开始制作**. To continue a partial production batch, say **继续制作**. Use **修改样片** / **修改成片** for an explicit revision. The short explicit phrases are intentional: a generic “可以”, conditional reply or a question cannot silently grant execution.
- During execution the hook supplies a work-copy path and exact managed runner prefix. Agent uses copy, apply_patch in the copy, and run; no other mutating commands or tools are admitted by the hook. Source copy is non-overwriting and relative to the project root. A managed run snapshots the current work tree, limits runtime, and captures actual changed media paths and hashes. New media causes read-only review and the agent must present the files. On human **确认验收**, a current production video record must exist and match hashes. **暂停** revokes the grant.
- No aesthetic guarantee. In case of missing host visual/audio capability, disclose what cannot be assessed. Keep original factual/material boundaries; retain artistically appropriate text, static shots and diagrams. Use project-specific choices only.
- Planning defaults: 20 tool calls, 80k reported total/input+output tokens, 8 model-request attempts, 5 min; preview: 28 / 120k / 12 / 10 min / 2 managed runs; production: 45 / 180k / 20 / 20 min / 4 managed runs. These conservative defaults are batch limits, not billing limits. Managed commands time out at no more than 5 min preview / 15 min production. First new media file pauses new production calls, even before these limits.
- The token count is whatever the host reports to PostModelRequest; missing usage is counted separately. PreModelRequest/PostModelRequest cannot cancel a model request, so the adapter blocks subsequent covered tool operations upon exhaustion, not the entire inference or billed token amount; a request can overshoot. Stop/interrupt revokes the batch; running managed processes are bounded and interruption attempts termination of the owned group. No automatic budget extension.
- Files remain under `.avd-work/<session>/work` and version snapshots/logs beside it. Original files are read-only in Linux bubblewrap during managed commands, not in direct hosted or bypassed tool paths. No auto-fallback when bubblewrap is missing/fails; other platforms require a verified isolation adapter. No extra network sandbox is promised; existing host network controls still apply. Do not run untrusted arbitrary scripts; hooks are not a complete adversarial security boundary (hosted tools, specialized tools, existing terminal transports, direct app calls, hook errors/timeouts, user-writable configuration can fall outside coverage). Human review is required for changed files. Source assets and full user prompts are not logged by hooks. The runner log is local, not uploaded.
- No broad changes to other projects. Use a new dedicated thread for unrelated work; an active director thread stays scoped to its project. Formal token enforcement cannot be promised by a Codex Hook alone.

## Verification
```sh
PYTHONDONTWRITEBYTECODE=1 python3 plugins/codex/tests/test_contract.py
```
The tests run deterministic hook inputs without a paid model; real bubblewrap filesystem isolation and FFmpeg output fixtures exercise the local runner. Local Codex app-server discovery is tested separately. Native hook trust review and a full live model-turn interaction still need confirmation in the user's current host; do not claim model execution is protected merely because the plugin is installed.

Official host references: [Hooks](https://learn.chatgpt.com/docs/hooks), [Build plugins](https://developers.openai.com/plugins/build/plugins).
