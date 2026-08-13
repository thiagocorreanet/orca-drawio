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
