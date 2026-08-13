# M1 — Plugin Bootstrap: Design

**Status:** Approved
**Date:** 2026-08-13
**Milestone:** M1 — Plugin Bootstrap
**Target Orca version:** 1.4.179 (`engines.orca: ">=1.4.0"`)

## Goal

Establish the open-source foundation for `orca-drawio` and validate the complete Orca
plugin lifecycle: Orca recognizes and enables the plugin, the worker activates, a
diagnostic command executes, a dedicated panel renders, and the panel reads workspace
context from the host.

Embedding diagrams.net is out of scope and deferred to M2.

## Verified plugin API contract

Every statement in this section was verified by reading the plugin runtime inside the
installed Orca application (`resources/app.asar`, version 1.4.179), not inferred from
documentation. The findings are recorded here because several of them contradict
reasonable assumptions, and because the same research should not have to be repeated.

### Manifest

`orca-plugin.json` at the plugin root. Relevant schema rules:

| Field | Rule |
| --- | --- |
| `manifestVersion` | Literal `1` |
| `id`, `publisher` | Kebab-case `^[a-z0-9]+(?:-[a-z0-9]+)*$`, max 64 chars |
| `version` | Semver |
| `engines.orca` | **Only** the `>=x.y.z` grammar. `^1.4.0`, `>=1.4`, and ranges are rejected |
| `pluginApi` | Literal `1` |
| `main` | Optional relative path; **required** when a worker command or any event subscription is declared |
| `contributes` | Strict object — unknown keys are rejected |
| `capabilities` | Closed set; an unknown kind fails validation rather than silently granting nothing |

Canonical identity is `<publisher>.<id>`, which is also the install directory name and
part of the consent fingerprint. Changing it later is a reinstall, not an update.

### Contributions

- `panels[]`: `{ id, title, icon?, entry }`. `icon` is a Lucide icon name rendered in
  the right-sidebar activity bar. `entry` is a relative path to an HTML file.
- `commands[]`: `{ id, title, context?, action? }`. `context` is `global` or `worktree`.
  A command **with** `action` is a declarative alias to one of 15 built-in host actions
  and does not activate a worker. A command **without** `action` is a worker command.
- `events[]`: closed set of `worktree.created`, `worktree.removed`,
  `agent.status.changed`. Requires both `main` and the `events:subscribe` capability.
- Also available and unused here: `languagePacks`, `keybindings`, `vmRecipes`, `agents`.

### Capabilities

Closed set of seven: `workspace:read`, `terminal:send`, `notifications:show`, `storage`,
`secrets`, `events:subscribe`, `settings:own`.

### Host API

Thirteen methods. Only three are callable from a panel:

| Method | Capability | Panel-callable |
| --- | --- | --- |
| `workspace.readContext` | `workspace:read` | Yes |
| `terminal.sendText` | `terminal:send` | Yes |
| `notifications.show` | `notifications:show` | Yes |
| `storage.*`, `secrets.*`, `settings.*`, `events.subscribe` | various | No — worker only |

`workspace.readContext` takes no parameters and returns either `null` or:

```
{ branch: string, displayName: string, terminals: Array<{ id: string }> }
```

**This is the full extent of workspace information available in `pluginApi` 1.** There is
no repository path, no worktree path, no remote URL, and no commit information. See
"Deviation from the issue's acceptance criteria" below.

### Worker runtime

`main` is imported as an ES module from a `file://` URL, so relative imports between
plugin-local `.mjs` files work normally. The module must default-export an `activate`
function and may export a `deactivate` function.

```js
export default async function activate(ctx) {
  ctx.commands.register(commandId, async (args) => value)
  ctx.events.on(eventName, async (payload) => {})
  await ctx.host.call(method, params) // Promise
  ctx.grantedCapabilities // string[]
  ctx.log(message) // truncated at 8192 chars
}

export function deactivate() {}
```

The worker runs as an out-of-process Node child process. Its `activate` runs before the
`ready` message that publishes the registered command list, so a throw during `activate`
prevents command registration entirely. `uncaughtException` and `unhandledRejection` are
fatal to the worker process. Worker failure does not crash Orca; the plugin is marked
errored in Settings.

`ctx.host.call` resolves or rejects only when the host replies. It has no built-in
timeout, so callers must impose their own.

### Panel runtime

The panel entry HTML is **not loaded as a file**. The host reads it, prepends a shell,
and mounts the result as the `srcDoc` of an iframe with `sandbox="allow-scripts"`. The
frame therefore has an opaque origin and no base URL.

The shell injects this CSP before any plugin markup parses:

```
default-src 'none'; connect-src 'none'; script-src 'unsafe-inline';
style-src 'unsafe-inline'; img-src data:; font-src data:;
base-uri 'none'; form-action 'none'
```

Consequences for the panel document:

- No `<script src>`, no `<link rel="stylesheet">`, no external or relative assets.
  All CSS and JS must be inline. The panel must be a single self-contained file.
- No `fetch`, `XMLHttpRequest`, `WebSocket`, or `EventSource` — `connect-src 'none'`.
- No nested iframes — `frame-src` falls back to `default-src 'none'`.
- Images and fonts only as `data:` URIs.

The shell also installs handlers that cancel navigation, neutralize `window.open`,
`preventDefault` every `<a href>` click, and `preventDefault` every form submit.

### Panel bridge protocol

Panel to host:

```js
window.parent.postMessage({
  type: 'orca-panel-action',
  requestId: string,   // 1..128 chars, plugin-chosen
  action: string,      // must be one of the three panel-callable methods
  params?: unknown
}, '*')
```

Host to panel:

```js
{ type: 'orca-panel-action-result', requestId, ok: true,  value }
{ type: 'orca-panel-action-result', requestId, ok: false, errorCode, error }
```

Observed `errorCode` values: `unavailable`, `invalid_request`, `rate_limited`,
`action_failed`.

Budgets, enforced host-side: 64 KB per message, and 30 messages per 10 seconds. Exceeding
either produces an error result rather than a silent drop.

Liveness: the host pings every 10 seconds and suspends the panel if a pong does not
arrive within 5 seconds. **The host shell already answers pings** — the plugin document
must not implement pong. It must only avoid blocking the event loop for over 5 seconds.

### Theme

The host injects a curated allowlist of 20 CSS custom properties into `:root` of the
panel document, and sets `class="dark"` or `class="light"` on `<html>`:

`--background`, `--foreground`, `--card`, `--card-foreground`, `--popover`,
`--popover-foreground`, `--primary`, `--primary-foreground`, `--secondary`,
`--secondary-foreground`, `--muted`, `--muted-foreground`, `--accent`,
`--accent-foreground`, `--destructive`, `--destructive-foreground`, `--border`,
`--input`, `--ring`, `--radius`.

A theme change re-renders the panel with a new `srcDoc`, remounting the document.

### Installation

Three relevant install sources: `local-path`, `git` (HTTPS or SSH, with an explicit
`#ref`), and `marketplace`. For development, Orca exposes Settings → Plugins →
Development → "Add path", pointing at a folder containing `orca-plugin.json`. Development
plugins still require permission review before they run. Orca never runs a build or
install step on the plugin folder, so whatever is committed must be directly runnable.

Per-plugin logs are viewable in Settings (up to the last 200 retained lines).

## Architecture

Two independent runtimes. **There is no communication channel between a plugin's panel
and its own worker in `pluginApi` 1.** Both talk to the host; neither talks to the other.

```
Orca Host (main process)
   │
   ├── Plugin Worker  ── main.mjs (Node child process, ESM)
   │      activate(ctx) → registers 'drawio-ping'
   │      ctx.host.call('workspace.readContext')
   │      ctx.log(...) → Settings › Plugins › logs
   │
   └── Plugin Panel   ── panel.html (iframe srcdoc, sandbox="allow-scripts")
          postMessage 'orca-panel-action' → workspace.readContext
          ← 'orca-panel-action-result'
```

An alternative in which the panel delegates host calls to the worker was considered and
rejected: the API provides no such channel. An alternative with no worker at all (panel
plus a declarative command alias) was rejected because it would not exercise the worker
lifecycle, which is the primary thing M1 exists to validate.

## Components

### `orca-plugin.json`

```json
{
  "manifestVersion": 1,
  "id": "orca-drawio",
  "publisher": "thiagocorreanet",
  "name": "Draw.io for Orca",
  "version": "0.1.0",
  "description": "Draw.io / diagrams.net integration for Orca ADE.",
  "repository": "https://github.com/thiagocorreanet/orca-drawio",
  "engines": { "orca": ">=1.4.0" },
  "pluginApi": 1,
  "main": "main.mjs",
  "contributes": {
    "panels": [
      { "id": "drawio", "title": "Draw.io", "icon": "workflow", "entry": "panel.html" }
    ],
    "commands": [
      { "id": "drawio-ping", "title": "Draw.io: Ping", "context": "global" }
    ]
  },
  "capabilities": [{ "kind": "workspace:read" }]
}
```

Least privilege: `workspace:read` is the only capability requested. `notifications:show`
and `terminal:send` are panel-callable and deliberately omitted. No `events` contribution
in M1, since it would force `events:subscribe`.

### `main.mjs` — plugin worker

Responsibilities:

- Default-export `activate(ctx)`; register the `drawio-ping` command.
- Log activation, granted capabilities, and plugin version through `ctx.log`.
- Export `deactivate()` that logs shutdown.
- Never throw out of `activate`. Wrap the body so an unexpected failure is logged and
  rethrown only after logging, so the Settings log explains the errored state.

`drawio-ping` handler returns a structured, JSON-serializable result:

```js
{
  ok: boolean,
  plugin: { id, publisher, version },
  pluginApi: 1,
  grantedCapabilities: string[],
  workspace: WorkspaceSummary | null,
  error?: string
}
```

The handler calls `workspace.readContext` through `withTimeout`. A missing capability, a
host rejection, a timeout, or a malformed response each produce `ok: false` with an
`error` string — never an exception.

### `src/host/timeout.mjs`

```js
export function withTimeout(promise, ms, label)
```

Rejects with a descriptive `Error` after `ms`, and clears its timer on both settle paths
so a resolved call cannot keep the worker's event loop alive. Exists because
`ctx.host.call` has no timeout of its own. `drawio-ping` uses a 5000 ms budget.

### `src/workspace/context.mjs`

```js
export function summarizeWorkspaceContext(raw)
```

Pure function. Accepts the raw `workspace.readContext` result (including `null`, and
including malformed input) and returns a display-ready summary:

```js
{ available: boolean, branch: string | null, displayName: string | null, terminalCount: number }
```

Never throws. Treats a non-object, a missing field, or a non-array `terminals` as absent
rather than as an error, so a future host change cannot break the panel or the command.

### `panel.html` — bootstrap panel

A single self-contained document.

- Inline `<style>` built exclusively on the 20 allowlisted design tokens, with no
  hard-coded colors. Works in light and dark because the host supplies both palettes.
- Inline `<script>` providing `callHost(action, params, timeoutMs)`: generates a
  `requestId`, posts the request, resolves on the matching result, rejects on `ok: false`
  or on timeout, and removes its `message` listener on every exit path. Request ids come
  from a monotonic counter (`drawio-1`, `drawio-2`, …), not from `crypto.randomUUID`,
  which is not guaranteed available in an opaque-origin frame. The default timeout is
  5000 ms.
- UI: project name, a "Panel loaded" state, a "Read workspace context" button, a result
  region rendering branch / display name / terminal count, and a separate error region.
- The button is disabled while a call is in flight, keeping the panel within the
  30-messages-per-10-seconds budget.
- No pong handler — the host shell provides one.
- No `<a href>`, no `<form>`, no `fetch`, no external references of any kind.

Rendering uses `textContent` rather than `innerHTML` for host-supplied values, so a
branch or workspace name containing markup cannot inject nodes into the panel.

## Data flow

Panel path:

```
User clicks "Read workspace context"
  → callHost('workspace.readContext')
  → postMessage 'orca-panel-action' to parent
  → host validates: session, budget, schema, capability
  → workspace.readContext executes
  → 'orca-panel-action-result' { ok: true, value }
  → summarize and render, or render the error
```

Worker path:

```
User runs "Draw.io: Ping"
  → host sends invokeCommand to the worker
  → handler calls ctx.host.call('workspace.readContext') via withTimeout
  → summarizeWorkspaceContext(result)
  → structured result returned to the host; ctx.log records the outcome
```

## Error handling

| Failure | Behavior |
| --- | --- |
| `activate` throws | Logged through `ctx.log` before rethrowing; Orca marks the plugin errored; Orca does not crash |
| Host call rejects | Caught; `drawio-ping` returns `ok: false` with the error text |
| Host call hangs | `withTimeout` rejects after a fixed budget; same structured failure |
| `workspace.readContext` returns `null` | Rendered as "no workspace context available", not as an error |
| Malformed host response | `summarizeWorkspaceContext` degrades to `available: false` |
| Panel action returns `ok: false` | `errorCode` and message shown in the panel's error region |
| Panel request times out | Listener removed, error shown, button re-enabled |
| Rate limit exceeded | Surfaces as `errorCode: 'rate_limited'`; the in-flight guard makes it unreachable in normal use |

## Testing

`node --test tests/`, no test framework dependency.

- `manifest.test.mjs` — validates `orca-plugin.json` against the real Orca rules
  documented above: literal `manifestVersion`/`pluginApi`, kebab-case `id` and
  `publisher`, semver `version`, the `>=x.y.z` engines grammar, capabilities drawn from
  the closed set, portable command ids, `main` present because a worker command is
  declared, and no unknown `contributes` keys. Also asserts that the files referenced by
  `main` and by each panel `entry` exist on disk.
- `context.test.mjs` — `summarizeWorkspaceContext` against `null`, a valid payload,
  missing fields, a non-array `terminals`, and a non-object input.
- `timeout.test.mjs` — resolve before deadline, reject after deadline, timer cleared on
  the resolve path.
- `panel-csp.test.mjs` — asserts `panel.html` contains no `src=` or `href=` attribute of
  any kind, no `<link`, no `<form`, no `<iframe`, and no `fetch(`, `XMLHttpRequest`, or
  `new WebSocket`. Attribute absence is asserted rather than external-URL absence, so the
  test cannot be satisfied by a relative path that the opaque-origin frame could never
  resolve anyway. This guards the CSP contract, which is otherwise only discoverable by
  loading the panel in Orca and watching it fail silently.

## Tooling and CI

`prettier` is the only devDependency. `package.json` scripts: `test`, `format:check`,
`format`. `.github/workflows/ci.yml` runs `npm ci`, `npm run format:check`, and
`npm test` on Node 20 and 22.

No build step. The committed tree is what Orca loads.

## Repository deliverables

Existing and to be updated: `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `LICENSE`.

New:

```
orca-drawio/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.yml
│   │   ├── feature_request.yml
│   │   └── config.yml
│   ├── pull_request_template.md
│   └── workflows/ci.yml
├── docs/
│   ├── ROADMAP.md
│   ├── architecture/
│   │   ├── orca-plugin-integration.md
│   │   └── drawio-embedding-constraints.md
│   └── development/
│       └── local-setup.md
├── src/
│   ├── host/timeout.mjs
│   └── workspace/context.mjs
├── tests/
│   ├── manifest.test.mjs
│   ├── context.test.mjs
│   ├── timeout.test.mjs
│   └── panel-csp.test.mjs
├── orca-plugin.json
├── main.mjs
├── panel.html
├── CODE_OF_CONDUCT.md
├── CHANGELOG.md
├── THIRD_PARTY_NOTICES.md
├── package.json
└── .gitignore
```

`CODE_OF_CONDUCT.md` uses Contributor Covenant 2.1 with its required attribution.
`CHANGELOG.md` follows Keep a Changelog with a `0.1.0` entry.

### README corrections

The current README requires three fixes, all consequences of the verified API:

1. The architecture diagram shows the panel reaching diagrams.net through a "Draw.io Host
   Bridge" beneath the worker. Redraw it so the panel and the worker are siblings that
   each talk to the host.
2. `docs/ROADMAP.md` and `THIRD_PARTY_NOTICES.md` are linked but do not exist.
3. The M1 capability list promises "Workspace/worktree context access", which overstates
   what `workspace.readContext` provides.

## Licensing

Original code is MIT, matching the existing `LICENSE`.

`THIRD_PARTY_NOTICES.md` records that M1 distributes **no** third-party code. `prettier`
is a development dependency only and is not redistributed.

The licenses of diagrams.net and of `vscode-drawio` are **deliberately not asserted in
this document**. Verifying them from their actual repositories is a prerequisite task for
M2, not an assumption to carry forward. M1 copies no code from either project.
`docs/architecture/drawio-embedding-constraints.md` records this as an open prerequisite.

## Deviation from the issue's acceptance criteria

The issue asks the panel to expose "workspace, worktree, branch, and repository context".
`pluginApi` 1 returns only `branch`, `displayName`, and a terminal id list. Worktree
paths, repository paths, and remotes are not exposed by any of the thirteen host methods.

Resolution: display everything `workspace.readContext` returns, and document the gap in
`docs/architecture/orca-plugin-integration.md` so it is a known API limitation rather than
an unexplained omission. All other acceptance criteria are met as written.

## Verification

Orca 1.4.179 is installed on the development machine, so M1 is verified by execution, not
by inspection:

1. Add the repository path under Settings → Plugins → Development.
2. Review permissions and enable the plugin; confirm the consent dialog lists exactly one
   capability.
3. Confirm the worker reaches the running state and the activation log appears.
4. Run "Draw.io: Ping" and confirm the logged result.
5. Open the Draw.io panel from the right sidebar and confirm it renders.
6. Click "Read workspace context" and confirm branch and display name appear.
7. Toggle the Orca theme and confirm the panel follows it.
8. Run `npm run format:check` and `npm test`.

## Out of scope

diagrams.net embedding, `.drawio` rendering, editing, or persistence, autosave, SVG/PNG
export, Code Links, source navigation, AI-agent integration, architecture generation or
synchronization, and Draw.io libraries or plugins.

## Next milestone

M2 embeds diagrams.net in the panel. The CSP finding above is the governing constraint:
with `connect-src 'none'` and no nested frames, the editor cannot be an iframe pointing at
`embed.diagrams.net`, and cannot fetch anything at runtime. It must be inlined into a
single document, which is when a build step becomes necessary — and which is why M1
deliberately has none.
