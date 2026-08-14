# Roadmap

This roadmap describes a direction, not a commitment. Milestone scope is settled in issues.

## M1 — Plugin Bootstrap (complete; verified in Orca 1.4.179)

- Orca plugin manifest.
- Plugin worker activation.
- Diagnostic command.
- Native plugin panel.
- Orca Host API communication.
- Workspace context access (branch, display name, and terminal list).
- Theme integration.

Verified by running it: the plugin installs from a dev path, the consent covers exactly
one capability, the worker activates and answers `drawio-ping`, the panel renders and
reads the workspace context from the host, and both themes carry through.

One checklist step was not exercised in the app. Forcing `workspace.readContext` to return
`null` requires no active worktree **and** no open tab bound to one — the host falls back
to any worktree-bound tab — so it means closing every worktree. That path is covered by
tests instead: `tests/context.test.mjs`, `tests/worker.test.mjs`, and
`tests/panel-render.test.mjs` each assert the unavailable state, the last by executing the
panel's own script against a null host reply.

Worktree and repository paths are not exposed by plugin API 1. See
[architecture/orca-plugin-integration.md](architecture/orca-plugin-integration.md).

## M2 — Embed diagrams.net (planned)

The panel CSP forbids nested frames and any network access, so diagrams.net cannot be
loaded through an iframe or fetched at runtime — it must be inlined into a single
document, which forces a build step. See
[architecture/drawio-embedding-constraints.md](architecture/drawio-embedding-constraints.md)
for the full constraint.

- Inline diagrams.net into the panel document as a committed build artifact.
- Verify the diagrams.net (and, if reused, `vscode-drawio`) license before bundling.
- Light/dark integration.

## M3 — Workspace Integration (planned)

- Open `.drawio` files.
- Save diagrams to the active worktree.
- Dirty-state handling.
- Autosave strategy.
- External-change detection.

## M4 — Code Links (planned)

- Link diagram nodes to files, classes, interfaces, methods, endpoints, and other source-code symbols.
- Navigate from diagrams to source code.
- Explore reverse links where technically feasible.

## M5 — AI-Assisted Architecture (planned)

- Analyze components and dependencies.
- Explain architecture elements.
- Help update architecture documentation.
- Integrate with Orca agent workflows where supported by public APIs.

## M6 — Architecture Generation (planned)

- Generate architecture views from a repository.
- Support perspectives such as C4, application architecture, infrastructure, dependencies, database/ER, and sequence diagrams.
