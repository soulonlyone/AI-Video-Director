# AI Video Director Skill

> **V1.1 Alpha 4.2 development branch:** [Native DSH director plugin](plugins/deepseek-harness/README.md) · [Bundle tarball](dist/ai-video-director-dsh-1.1.0-alpha.4.2.tgz). Conversational review by default: show real work first, ask one necessary decision, accept native free-text feedback, and repair only the affected scope. Retains Alpha 4.1’s 38 domain-neutral craft options, compact context, production gates and final human acceptance.

> **Codex native plugin Alpha 0.1.0:** [Installation and execution controls](plugins/codex/README.md). Native adapter with local hooks, explicit grants, protected working copies and human review; hook trust and host coverage limitations apply.

> **Joint development:** Codex and DSH are two adapters of one product, with a shared feature roadmap and distinct installation. Current Alpha feature parity is not yet complete. See the [joint development contract](documentation/joint-development.md).

**V1.0 · Engine-agnostic AI video direction for agentic workflows**

[中文](README.md) · [Skill ZIP](dist/AI_Video_Director_V1.0_Skill.zip) · [Portable Markdown](portable/AI_Video_Director_V1.0_Portable.md)

This modular skill helps capable video-making agents work as directors rather than slide-deck generators. It prioritizes the script's meaning, visual storytelling, human artistic traditions, purposeful camera movement, motion, editing, sound, low-cost previs, real render evidence, and final human approval. It does not include a video model, rendering engine, or proprietary service.

## Install and use

1. Download the Skill ZIP or clone the repository. Install the complete [ai-video-director/](ai-video-director/) directory in the native skill location supported by your agent. Keep the subdirectories and relative paths intact.
2. Verify that the agent recognizes `ai-video-director/SKILL.md` and can read its referenced files on demand. If native skill discovery or folder access is unavailable, upload the [portable single-file Markdown](portable/AI_Video_Director_V1.0_Portable.md) instead.
3. Invoke the skill with your script, assets, voice-over and project constraints. Example:

> Use AI Video Director V1.0 in autonomous director mode. Keep the script and facts locked, with creative freedom for the visuals. Verify representative keyframes and high-risk motion before production. Execute the actual production when tool access permits, and leave final acceptance to me.

The skill supports autonomous direction, collaborative direction, and execution mode. The current normative skill text and detailed [usage guide](documentation/使用说明.md) are in Chinese. English here is an installation and project overview, not a separate translation of the normative rules.

## Structure and validation

- `ai-video-director/`: SKILL.md, 12 professional modules, four media profiles, project state specification and templates.
- `portable/`: same source rules in one Markdown file.
- `documentation/`: setup guide, joint development contract and public test summary.
- `plugins/`: native Codex and DeepSeek Harness adapters.
- `examples/`: a minimal, original six-second silent MG execution sample.
- `dist/`: downloadable skill and public distribution archives.

V1.0 has 189 atomic rules in 64 rule clusters and 20 runtime Markdown files. Static checks, three independent scenario tests, and one actual short MG render were completed. Native installation and full-scale production on all external platforms have not been validated. Results depend on the host agent's capabilities and available tools. The sample demonstrates a minimum execution pipeline, not a quality guarantee.

No open-source licence has been selected for this version. Public visibility does not imply unrestricted reuse rights.
