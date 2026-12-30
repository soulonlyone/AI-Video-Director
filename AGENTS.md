# AI Video Director — joint development

The Codex and DeepSeek Harness (DSH) plugins are two host adapters of one director product, not independent products. Follow [the joint development contract](documentation/joint-development.md) for changes to either adapter.

- Treat director knowledge, creative craft, workflow, permissions, approval semantics, budgets/stop conditions, evidence, state and human final acceptance as shared product requirements.
- For every functional change, inspect both implementations, update both adapters and their relevant tests, and record a common feature-level changelog entry. Keep host-specific integration, packaging and platform mechanics separate.
- Prefer a single host-neutral source for rules, catalog data and contract fixtures; if a host needs generated copies or a different language, keep reproducible derivation or parity tests. Do not independently rewrite the director rules for each host.
- Preserve existing project state and safety gates. Never weaken a gate or bypass host trust, sandboxing, version compatibility or native approval to obtain apparent parity.
- A discussion is not execution permission. Creative autonomy is not permission to modify source assets or to spend unlimited resources.
- Run both local suites for shared behavior changes; validate each affected real host when available. Mark unavailable live tests and unresolved host limitations explicitly. Do not claim full parity or promote a shared feature as complete if one adapter lacks it.
- Publish on the existing development branch, retain V1.0 stable distribution unless explicitly requested, and never include private project files or secrets.
