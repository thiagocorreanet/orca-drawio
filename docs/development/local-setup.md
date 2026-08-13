# Local Development Setup

This guide takes a new contributor from a clone to a running plugin inside Orca.

## Requirements

- Node.js 20 or newer
- Git
- Orca 1.4.0 or newer (the plugin manifest declares `"orca": ">=1.4.0"`)

## Clone and install

```bash
git clone https://github.com/thiagocorreanet/orca-drawio.git
cd orca-drawio
npm install
```

`npm install` fetches Prettier, the project's only dependency. The plugin itself has no
runtime dependencies and no build step — the committed tree is exactly what Orca loads.

## Run the checks

```bash
npm test
npm run format:check
```

`npm test` uses Node's built-in test runner. `npm run format` rewrites files in place.

## Load the plugin into Orca

1. Open Orca.
2. Go to **Settings › Plugins** and make sure the plugin system is turned on. Nothing runs
   until you review and enable an individual plugin.
3. In the **Development** section, choose **Add path** and enter the absolute path to your
   clone — the folder containing `orca-plugin.json`.
4. The plugin appears in the installed list with a **Dev** badge. Choose
   **Review & enable**.
5. The consent dialog lists what the plugin asks for. It should show exactly one
   capability: _"Read the name, branch, and terminal list of your focused worktree."_
   Confirm to enable.

Development plugins load from the folder directly, so an edit needs only disabling and
re-enabling the plugin, not a reinstall.

## Verify the worker

The plugin row in **Settings › Plugins** should show the plugin as running. Open its log
view — Orca retains up to the last 200 lines — and confirm the activation lines:

```text
activating thiagocorreanet.orca-drawio v0.1.0 (pluginApi 1)
granted capabilities: workspace:read
registered command: drawio-ping
```

## Run the diagnostic command

Run **Draw.io: Ping** from Orca's command surface. The log gains a line like:

```text
ping: workspace available=true branch=main terminals=1
```

If no worktree is focused, `available=false` is the correct result, not a failure.

## Open the panel

Open the **Draw.io** panel from the right sidebar activity bar. It should render the
project name and a "Panel loaded." status.

Click **Read workspace context**. The panel calls the Orca host over the panel bridge and
renders the workspace name, branch, and terminal count.

Toggle Orca between light and dark. The panel follows, because every color comes from the
host's design tokens rather than from the plugin.

## Troubleshooting

| Symptom                                            | Cause                                                                                                                                  |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Plugin does not appear after adding the path       | The folder has no `orca-plugin.json`, or the path is not absolute                                                                      |
| Plugin shows **Invalid**                           | The manifest failed validation. Run `npm test` — `tests/manifest.test.mjs` checks the same rules Orca does                             |
| Plugin shows **Error**                             | The worker threw during activation. Check the log view for the `activation failed:` line                                               |
| Panel shows "The plugin panel could not be loaded" | `panel.html` is missing or unreadable at the path in `contributes.panels[].entry`                                                      |
| Panel is blank or a feature silently does nothing  | Almost always the panel CSP. Run `npm test` — `tests/panel-csp.test.mjs` catches external references, network calls, and nested frames |
| Panel shows "stopped responding and was suspended" | The panel blocked its event loop for more than 5 seconds and missed the host's liveness ping                                           |

## Making changes

- Read `docs/architecture/orca-plugin-integration.md` before touching the manifest, the
  worker, or the panel bridge. It documents the verified API contract.
- The panel cannot import from `src/`. It is mounted as a sandboxed `srcdoc` document with
  no module loader and no base URL, so all of its CSS and JavaScript stay inline.
- Follow `CONTRIBUTING.md` for branch naming, commit messages, and pull requests.
