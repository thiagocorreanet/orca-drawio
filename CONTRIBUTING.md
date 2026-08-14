# Contributing

Thanks for contributing to Draw.io for Orca.

## Language

All source code comments, documentation, issues, pull requests, commit messages, tests, and user-facing text must be written in English.

## Setup

```bash
git clone https://github.com/thiagocorreanet/orca-drawio.git
cd orca-drawio
npm install
```

Before opening a pull request:

```bash
npm run format:check
npm test
```

See [docs/development/local-setup.md](docs/development/local-setup.md) for loading the plugin into Orca and verifying it end to end.

## Workflow

1. Search existing issues and pull requests before starting.
2. For non-trivial work, discuss the change in an issue first.
3. Keep changes focused and easy to review.
4. Add tests when a suitable test boundary exists.
5. Update documentation when behavior changes.

## Development principles

- Prefer supported Orca plugin APIs over core modifications.
- Request only the capabilities a feature needs.
- Keep Orca integration, diagrams.net integration, workspace access, and future agent integration separated.
- Avoid unnecessary dependencies.
- Do not copy third-party code without reviewing its license and attribution requirements.
- The panel is mounted as a sandboxed `srcdoc` document under a strict CSP. It cannot load external scripts, styles, images, or fonts, and cannot make network requests. Keep `panel.html` self-contained.
- The `test` script in `package.json` is bare `node --test`, not `node --test tests/`. The directory form is not portable: on Node 24 it tries to load `tests` as a module and fails with `MODULE_NOT_FOUND`. A glob (`tests/*.test.mjs`) relies on shell expansion and fails on Windows shells. The bare form discovers the same suite on every supported Node and needs no shell.
- `tests/manifest.test.mjs` checks `version` and `engines.orca` for grammar only, and deliberately does not pin their exact values. `version` changes on every release, so pinning it would turn each version bump into a red suite. The grammar checks still catch the class of error that actually breaks loading — Orca accepts only the `>=x.y.z` engines form and rejects `^1.4.0` and richer ranges.
- `tests/worker.test.mjs` reads `orca-plugin.json` rather than hard-coding the plugin version. `main.mjs` carries its own `PLUGIN` constant, and the two must never disagree — Orca would report one version while the worker logged another. Reading the manifest makes drift impossible to commit and lets a version bump proceed without touching the test. Do not replace it with a literal.
- `docs/superpowers/` is in `.prettierignore`. Those are design and planning artifacts, and letting Prettier rewrite their nested code fences risks corrupting documents that tooling parses. Formatting them buys nothing.

## Branch names

Examples:

```text
feat/plugin-bootstrap
feat/drawio-panel
fix/workspace-context
chore/update-docs
```

## Commit messages

Conventional Commit-style messages are encouraged:

```text
feat: add plugin bootstrap
fix: handle missing workspace context
docs: document local setup
test: cover bridge timeout
chore: update tooling
```

## Pull requests

Pull requests should explain the problem and solution, reference related issues, include validation notes, call out security or licensing implications, and include screenshots for visible UI changes when useful.

## Security

Do not report suspected vulnerabilities in public issues. Follow [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contribution will be licensed under the repository's MIT License unless explicitly agreed otherwise before acceptance. You are responsible for ensuring you have the right to submit your contribution.

Participation is also governed by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
