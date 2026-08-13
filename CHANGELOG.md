# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-08-13

Milestone 1 — plugin bootstrap. Validates the Orca plugin lifecycle. The diagrams.net
editor is not included.

### Added

- Plugin manifest targeting Orca plugin API 1, requesting only the `workspace:read`
  capability.
- Plugin worker that activates, logs its identity and granted capabilities, and registers
  the `Draw.io: Ping` diagnostic command.
- Draw.io panel contributed to the right sidebar, rendering a bootstrap UI that reads the
  current workspace context through the Orca host bridge.
- Panel theming built entirely on Orca design tokens, working in light and dark.
- Architecture documentation covering the verified plugin API contract and the constraints
  that govern embedding diagrams.net.
- Contributor documentation, community health files, issue and pull request templates, and
  a CI workflow running format checks and tests on Node 20 and 22.

[Unreleased]: https://github.com/thiagocorreanet/orca-drawio/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/thiagocorreanet/orca-drawio/releases/tag/v0.1.0
