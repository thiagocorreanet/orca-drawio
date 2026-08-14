# Third-Party Notices

This document records third-party software distributed as part of Draw.io for Orca.

## Current status

**This release distributes no third-party code.**

The plugin has zero runtime dependencies. Everything under `src/` and `tests/`, plus
`main.mjs` and `panel.html`, is original work licensed under the [MIT License](LICENSE).

`prettier` is a development dependency. It is used to format the repository, is not
redistributed with the plugin, and does not appear in an installed copy.

## Pending review

The following components are expected in later milestones. Each one must have its license
verified against its source repository, and its notice and attribution requirements
satisfied here, **before** any of its code or assets is added to this repository.

| Component                     | Milestone      | Status                                     |
| ----------------------------- | -------------- | ------------------------------------------ |
| diagrams.net / Draw.io editor | M2             | License not yet verified. Not distributed. |
| `vscode-drawio`               | Reference only | License not yet verified. No code copied.  |

`vscode-drawio` is referenced as a source of product ideas and behavioral comparison. No
source code from it has been copied into this repository, and none may be copied before a
deliberate license review is recorded here.

See `docs/architecture/drawio-embedding-constraints.md` for the technical constraints that
shape how diagrams.net can be bundled.
