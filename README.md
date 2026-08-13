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

The project is currently in **M1: Plugin Bootstrap**. The immediate objective is to validate the Orca plugin lifecycle before embedding diagrams.net.

Track the initial implementation in [Issue #1](https://github.com/thiagocorreanet/orca-drawio/issues/1).

## Goals

- Provide a native Draw.io editing experience inside Orca.
- Keep diagram files inside the repository and friendly to Git-based workflows.
- Avoid unnecessary modifications to Orca core.
- Follow the Orca plugin API and least-privilege capabilities.
- Support a clean bridge between diagrams and source code.
- Enable future AI-assisted architecture workflows.
- Remain approachable for external contributors.

## Planned Capabilities

### M1 — Plugin Bootstrap

- Orca plugin manifest.
- Plugin worker activation.
- Diagnostic command.
- Native plugin panel.
- Orca Host API communication.
- Workspace/worktree context access.
- Theme integration.

### M2 — Embed diagrams.net

- Interactive diagrams.net canvas inside Orca.
- Draw.io host bridge.
- Sandbox/CSP compatibility.
- Light/dark integration.

### M3 — Workspace Integration

- Open `.drawio` files.
- Save diagrams to the active worktree.
- Dirty-state handling.
- Autosave strategy.
- External-change detection.

### M4 — Code Links

- Link diagram nodes to files, classes, interfaces, methods, endpoints, and other source-code symbols.
- Navigate from diagrams to source code.
- Explore reverse links where technically feasible.

### M5 — AI-Assisted Architecture

- Analyze components and dependencies.
- Explain architecture elements.
- Help update architecture documentation.
- Integrate with Orca agent workflows where supported by public APIs.

### M6 — Architecture Generation

- Generate architecture views from a repository.
- Support perspectives such as C4, application architecture, infrastructure, dependencies, database/ER, and sequence diagrams.

See [ROADMAP.md](docs/ROADMAP.md) for the evolving roadmap.

## Architecture Direction

The project intentionally separates Orca-specific integration from diagrams.net-specific integration.

```text
                         ORCA
                          │
                   Plugin Runtime
                          │
             ┌────────────┴────────────┐
             │                         │
        Plugin Worker              Plugin Panel
             │                         │
             │                  Draw.io Host Bridge
             │                         │
             └──────── Orca API ───────┤
                                       │
                                diagrams.net
                                       │
                                       ▼
                                  .drawio file
                                       │
                                       ▼
                                Active Worktree
```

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
│   ├── bridge/
│   ├── drawio/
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

Development instructions will be finalized as part of M1 once the initial plugin bootstrap is committed.

The intended contributor workflow is:

```bash
git clone https://github.com/thiagocorreanet/orca-drawio.git
cd orca-drawio
```

Then follow the setup instructions documented in [CONTRIBUTING.md](CONTRIBUTING.md).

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
