# Orca Plugin Integration

This document is the verified reference for `pluginApi` 1, the Orca plugin API that
`orca-drawio` targets. It is ported from the "Verified plugin API contract" section of
`docs/superpowers/specs/2026-08-13-m1-plugin-bootstrap-design.md`, which recorded these
facts so the underlying research would not need to be repeated.

## Scope

This document describes Orca plugin API 1 (`pluginApi: 1`) as observed in Orca 1.4.179.
Every statement here was verified by reading the plugin runtime inside the installed Orca
application, not inferred from published documentation. Two header comments inside that
runtime (`out/shared/plugins/plugin-manifest.js` and
`out/shared/plugins/plugin-host-api.js`) mark the whole API as experimental and promise no
stability until `pluginApi` 1 freezes.

## Manifest

`orca-plugin.json` sits at the plugin root. Relevant schema rules:

| Field             | Rule                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| `manifestVersion` | Literal `1`                                                                                      |
| `id`, `publisher` | Kebab-case `^[a-z0-9]+(?:-[a-z0-9]+)*$`, max 64 characters                                       |
| `version`         | Semver                                                                                           |
| `engines.orca`    | **Only** the `>=x.y.z` grammar. `^1.4.0`, `>=1.4`, and ranges are rejected                       |
| `pluginApi`       | Literal `1`                                                                                      |
| `main`            | Optional relative path; **required** when a worker command or any event subscription is declared |
| `contributes`     | Strict object — unknown keys are rejected                                                        |
| `capabilities`    | Closed set; an unknown kind fails validation rather than silently granting nothing               |

`<publisher>.<id>` is the canonical identity. It is also the install directory name and
part of the consent fingerprint. Changing it later is a reinstall, not an update.

## Contributions

- `panels[]`: `{ id, title, icon?, entry }`. `entry` is a relative path to an HTML file.
  `icon` is validated by the manifest schema only as a 1-64 character string — the schema
  comment calls it a Lucide icon name, but the renderer does not resolve it against the
  full Lucide set. `resolvePluginPanelIcon` in the renderer bundle
  (`out/renderer/assets/App-DvlF3syZ.js`) matches it against a closed 27-entry map, after
  normalizing the declared name by stripping dashes and lowercasing it (so `bar-chart-3`
  and `BarChart3` both normalize to `barchart3`). Any name outside that map — including a
  real Lucide name that simply isn't on the list — silently falls back to a generic plug
  icon, with no error or warning at load time. The 27 keys in the map (already in their
  normalized, dash-stripped form) are: `activity`, `barchart3`, `bell`, `blocks`, `book`,
  `bot`, `bug`, `calendar`, `cloud`, `code`, `database`, `filetext`, `flag`, `folder`,
  `gauge`, `globe`, `hammer`, `layers`, `lightbulb`, `package`, `plug`, `puzzle`, `rocket`,
  `star`, `terminal`, `wrench`, `zap`.
- `commands[]`: `{ id, title, context?, action? }`. `context` is `global` or `worktree`. A
  command **with** `action` is a declarative alias to one of 15 built-in host actions and
  does not activate a worker. A command **without** `action` is a worker command.
- `events[]`: a closed set of three names — `worktree.created`, `worktree.removed`,
  `agent.status.changed`. Requires both `main` and the `events:subscribe` capability.
- Also available in the manifest schema, and unused by this plugin: `languagePacks`,
  `keybindings`, `vmRecipes`, `agents`.

## Capabilities

The capability set is closed to seven kinds: `workspace:read`, `terminal:send`,
`notifications:show`, `storage`, `secrets`, `events:subscribe`, `settings:own`.

This plugin requests exactly one: `workspace:read`.

## Host API

Thirteen host methods exist. Only three are callable from a panel:

| Method                                                     | Capability           | Panel-callable   |
| ---------------------------------------------------------- | -------------------- | ---------------- |
| `workspace.readContext`                                    | `workspace:read`     | Yes              |
| `terminal.sendText`                                        | `terminal:send`      | Yes              |
| `notifications.show`                                       | `notifications:show` | Yes              |
| `storage.*`, `secrets.*`, `settings.*`, `events.subscribe` | various              | No — worker only |

`workspace.readContext` takes no parameters and returns either `null` or:

```
{ branch: string, displayName: string, terminals: Array<{ id: string }> }
```

This is the full extent of workspace information available in `pluginApi` 1. See
"Known limitations" below.

`branch` arrives as a **full ref**, not a short name — a worktree on `main` reports
`refs/heads/main`. Observed live in Orca 1.4.179 while verifying M1. A plugin that wants
the short name has to trim the prefix itself.

## Worker runtime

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

**Workers are spawned lazily, not on enable.** `PluginWorkerController.ensure` — and
through it the actual spawn — is reached from exactly two places in the host: command
invocation and event delivery. `PluginWorkerManager` also carries an `idleReapMs`, so an
idle worker is shut down again. Enabling a plugin therefore starts no process, and a
plugin that contributes no events stays dormant until its first command runs. Expect the
`plugin-host-entry.js` child process to be absent both before the first invocation and
some time after the last one; neither absence indicates a fault.

`ctx.host.call` resolves or rejects only when the host replies. It has no built-in
timeout, so callers must impose their own.

## Panel runtime

The panel entry HTML is **not loaded as a file**. The host reads it, prepends a shell, and
mounts the result as the `srcDoc` of an iframe with `sandbox="allow-scripts"`. The frame
therefore has an opaque origin and no base URL.

The shell injects this CSP before any plugin markup parses:

```
default-src 'none'; connect-src 'none'; script-src 'unsafe-inline';
style-src 'unsafe-inline'; img-src data:; font-src data:;
base-uri 'none'; form-action 'none'
```

Consequences for the panel document:

- The frame has an opaque origin, a direct result of mounting as `srcDoc`.
- The frame has no base URL, for the same reason.
- No `<script src>`, no `<link rel="stylesheet">`, no external or relative assets. All CSS
  and JS must be inline. The panel must be a single self-contained file.
- No `fetch`, `XMLHttpRequest`, `WebSocket`, or `EventSource` — `connect-src 'none'`.
- No nested iframes — `frame-src` falls back to `default-src 'none'`.
- Images and fonts only as `data:` URIs.

The shell also installs handlers that cancel navigation, neutralize `window.open`,
`preventDefault` every `<a href>` click, and `preventDefault` every form submit.

## Panel bridge protocol

Panel to host:

```js
window.parent.postMessage(
  {
    type: 'orca-panel-action',
    requestId: string, // 1..128 chars, plugin-chosen
    action: string, // must be one of the three panel-callable methods
    params: unknown // optional field
  },
  '*'
)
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

Liveness: the host pings every 10 seconds and suspends the panel if a pong does not arrive
within 5 seconds. The host shell already answers pings — the plugin document must not
implement pong. It must only avoid blocking the event loop for over 5 seconds.

## Theme

The host injects a curated allowlist of 20 CSS custom properties into `:root` of the panel
document, and sets `class="dark"` or `class="light"` on `<html>`:

`--background`, `--foreground`, `--card`, `--card-foreground`, `--popover`,
`--popover-foreground`, `--primary`, `--primary-foreground`, `--secondary`,
`--secondary-foreground`, `--muted`, `--muted-foreground`, `--accent`,
`--accent-foreground`, `--destructive`, `--destructive-foreground`, `--border`, `--input`,
`--ring`, `--radius`.

A theme change re-renders the panel with a new `srcDoc`, remounting the document.

## Known limitations

`workspace.readContext` exposes only `branch`, `displayName`, and a list of terminal ids.
No host method exposes a repository path, a worktree path, a remote URL, or a commit. The
thirteen host methods listed above are the entire API surface, and none of the other ten
adds workspace or repository information.

No channel exists between a plugin's panel and its own worker in `pluginApi` 1. Both talk
to the host; neither talks to the other.

The M1 issue that motivated this plugin asked for the panel to expose "workspace,
worktree, branch, and repository context." The verified API narrows that request
considerably: only `branch`, `displayName`, and terminal ids are available. Worktree
paths, repository paths, and remotes are not exposed by any host method in `pluginApi` 1.
