# Draw.io for Orca

<p align="center">
  A native, open-source Draw.io / diagrams.net integration for Orca ADE.
</p>

<p align="center">
  <img alt="Status" src="https://img.shields.io/badge/status-experimental-orange" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-blue" />
  <img alt="Contributions" src="https://img.shields.io/badge/contributions-welcome-brightgreen" />
</p>

> [!IMPORTANT]
> This project is experimental and under active development. APIs, file layout, and installation instructions may change before the first stable release.

## Overview

**Draw.io for Orca** is a community-driven plugin that aims to bring Draw.io / diagrams.net directly into the Orca development environment.

The long-term goal is to make architecture diagrams a first-class part of the software-development workflow by connecting diagrams with source code, Git worktrees, documentation, and AI agents.

This repository is an independent open-source project. It is not an official Orca or diagrams.net project and is not affiliated with or endorsed by their maintainers unless explicitly stated otherwise in the future.

## Why this project?

Architecture diagrams are often maintained outside the development environment. That separation makes diagrams easier to forget, harder to review, and more difficult to keep aligned with the system they describe.

Draw.io for Orca is intended to make the workflow feel more natural:

```text
Orca Workspace
      │
      ├── Source Code
      ├── Git Worktrees
      ├── AI Agents
      └── Architecture Diagrams
               │
               ▼
         Draw.io / diagrams.net
```

The target experience is simple: open a `.drawio` file in Orca, edit it visually, save it back to the active worktree, and keep it versioned alongside the code.

## Project Status

**Experimental — pre-alpha**

**M1: Plugin Bootstrap** is complete and verified end to end inside Orca 1.4.179: the plugin installs from a development path under a consent covering exactly one capability, its worker activates and answers the `drawio-ping` command, and the panel renders, reads the workspace context from the host, and follows both themes. The offline checks still hold alongside it — the manifest validates against Orca's own schema, and the panel document passes through Orca's real panel-shell builder well-formed and CSP-correct. **M2: Embed diagrams.net** is next.

Track the initial implementation in [Issue #1](https://github.com/thiagocorreanet/orca-drawio/issues/1).

## Goals

- Provide a native Draw.io editing experience inside Orca.
- Keep diagram files inside the repository and friendly to Git-based workflows.
- Avoid unnecessary modifications to Orca core.
- Follow the Orca plugin API and least-privilege capabilities.
- Support a clean bridge between diagrams and source code.
- Enable future AI-assisted architecture workflows.
- Remain approachable for external contributors.

## Capabilities

### M1 — Plugin Bootstrap (complete)

- Orca plugin manifest.
- Plugin worker activation.
- Diagnostic command.
- Native plugin panel.
- Orca Host API communication.
- Workspace context access (branch, display name, terminal list).
- Theme integration.

See [ROADMAP.md](docs/ROADMAP.md) for the remaining milestones, M2 through M6.

## Architecture Direction

The project intentionally separates Orca-specific integration from diagrams.net-specific integration.

```text
                          ORCA
                           │
                    Plugin Runtime
                           │
              ┌────────────┴────────────┐
              │                         │
         Plugin Worker             Plugin Panel ── diagrams.net (M2)
              │                         │
              └───────── Orca Host API ─┘
```

The worker and the panel each communicate with the Orca host independently. Plugin API 1 provides no channel between them.

This boundary should make the plugin easier to test, maintain, secure, and evolve as Orca's plugin API changes.

## Repository Layout

The repository will progressively evolve toward the following structure:

```text
orca-drawio/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   └── pull_request_template.md
├── docs/
├── src/
│   ├── host/
│   └── workspace/
├── tests/
├── orca-plugin.json
├── main.mjs
├── panel.html
├── README.md
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
├── CHANGELOG.md
├── THIRD_PARTY_NOTICES.md
└── LICENSE
```

## Development

```bash
git clone https://github.com/thiagocorreanet/orca-drawio.git
cd orca-drawio
npm install
npm test
```

The plugin has no runtime dependencies and no build step — the committed tree is exactly what Orca loads.

To load the plugin into Orca, add your clone under **Settings › Plugins › Development › Add path**, then choose **Review & enable**.

Full instructions, including how to verify the worker, run the diagnostic command, open the panel, and read the plugin logs, are in [docs/development/local-setup.md](docs/development/local-setup.md).

The verified Orca plugin API contract is documented in [docs/architecture/orca-plugin-integration.md](docs/architecture/orca-plugin-integration.md).

## Contributing

Contributions are welcome.

Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. All repository content—including source code comments, documentation, issues, pull requests, commit messages, and user-facing text—should be written in **English**.

Good first contributions include documentation improvements, reproducible bug reports, architecture feedback, Orca plugin API research, and tests.

## Reporting Bugs and Requesting Features

Use the repository issue templates whenever possible:

- **Bug report** for reproducible defects.
- **Feature request** for new capabilities or improvements.

Before opening a new issue, search existing issues to avoid duplicates.

## Security

Please do not report security vulnerabilities in public issues.

See [SECURITY.md](SECURITY.md) for the project's vulnerability reporting policy.

## Licensing

The original source code in this repository is licensed under the [MIT License](LICENSE), unless a file explicitly states otherwise.

Third-party components may use different licenses. The project will document bundled or redistributed third-party software in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

### Important licensing boundary

`vscode-drawio` may be used as a source of product ideas and behavioral reference, but code must not be copied into this repository without an explicit license review.

The licensing and distribution requirements of diagrams.net assets or dependencies must also be reviewed before those components are bundled with the plugin.

## Community Standards

This project follows its [Code of Conduct](CODE_OF_CONDUCT.md). Be respectful, constructive, and technical in discussions and reviews.

## Acknowledgements

This project is inspired by the ecosystem around:

- [Orca ADE](https://www.onorca.dev/)
- [diagrams.net / Draw.io](https://www.diagrams.net/)
- [vscode-drawio](https://github.com/hediet/vscode-drawio)

Their mention here does not imply affiliation or endorsement.

---

If this project is useful to you, consider starring the repository, testing early releases, and contributing feedback.
