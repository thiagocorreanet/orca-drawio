# M1 Plugin Bootstrap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the open-source foundation for `orca-drawio` and a working Orca plugin that activates a worker, registers a diagnostic command, renders a panel, and reads workspace context from the host.

**Architecture:** Two independent runtimes that each talk to the Orca host and never to each other: a Node ESM worker (`main.mjs`) registering the `drawio-ping` command, and a self-contained `panel.html` mounted as the `srcDoc` of a sandboxed iframe under a strict host CSP. Shared pure logic lives in `src/` and is imported only by the worker, because the panel cannot load external scripts.

**Tech Stack:** Node 20+, ES modules, `node:test`, Prettier, GitHub Actions. No runtime dependencies, no bundler, no build step.

**Spec:** `docs/superpowers/specs/2026-08-13-m1-plugin-bootstrap-design.md`

## Global Constraints

- All repository content — code, comments, docs, commit messages, UI text — is written in **English**.
- Runtime dependencies: **zero**. `prettier` is the only devDependency.
- **No build step.** Orca loads the committed tree directly; it never runs `npm install` or a build on a plugin folder.
- Prettier config for the whole repo: no semicolons, single quotes, print width 100, no trailing commas.
- Node engine floor: `>=20`. CI matrix: Node 20 and 22.
- Plugin identity is fixed: `publisher` = `thiagocorreanet`, `id` = `orca-drawio`, `version` = `0.1.0`. Qualified key `thiagocorreanet.orca-drawio`.
- `engines.orca` must be exactly `">=1.4.0"`. Orca's schema accepts **only** the `>=x.y.z` grammar; `^1.4.0` and ranges are rejected.
- The only capability requested is `workspace:read`. Do not add `notifications:show` or `terminal:send` even though the panel could call them.
- `panel.html` must be a **single self-contained file**: no `src=`, no `href=`, no `<link>`, no `fetch`, no nested iframes. The host CSP is `default-src 'none'; connect-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:`.
- Panel colors come only from the 20 host design tokens. No hard-coded hex or `rgb()` values.
- Commit messages follow Conventional Commits, matching `CONTRIBUTING.md`.

## File Structure

| File | Responsibility |
| --- | --- |
| `package.json` | Scripts and the single devDependency. Not published to npm. |
| `package-lock.json` | Required by `npm ci` in CI. |
| `.gitignore`, `.prettierrc`, `.prettierignore` | Repo hygiene and one formatting standard. |
| `.github/workflows/ci.yml` | Format check + tests on Node 20 and 22. |
| `src/host/timeout.mjs` | `withTimeout` — the host API has no timeout of its own. |
| `src/workspace/context.mjs` | `summarizeWorkspaceContext` — pure normalization of the host reply. |
| `orca-plugin.json` | Plugin manifest. Declares one panel, one worker command, one capability. |
| `main.mjs` | Worker entry. `activate`/`deactivate`, registers `drawio-ping`. |
| `panel.html` | Self-contained bootstrap panel: bridge client, UI, rendering. |
| `tests/*.test.mjs` | `node:test` suites, one per unit plus a manifest and a CSP conformance guard. |
| `docs/architecture/*.md` | The verified plugin API contract and the M2 embedding constraints. |
| `docs/development/local-setup.md` | Contributor setup and local verification. |
| `CODE_OF_CONDUCT.md`, `CHANGELOG.md`, `THIRD_PARTY_NOTICES.md` | Open-source project files. |
| `.github/ISSUE_TEMPLATE/*`, `.github/pull_request_template.md` | Contribution templates. |

`src/` is imported only by `main.mjs`. The panel deliberately does not share it — nothing can be imported into an opaque-origin `srcdoc` document — so the panel keeps its own small defensive rendering helpers rather than duplicating `summarizeWorkspaceContext`.

---

### Task 1: Project tooling and the `withTimeout` helper

**Files:**
- Create: `package.json`, `.gitignore`, `.prettierrc`, `.prettierignore`
- Create: `.github/workflows/ci.yml`
- Create: `src/host/timeout.mjs`
- Test: `tests/timeout.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `withTimeout(promise: Promise<T>, ms: number, label: string): Promise<T>` from `src/host/timeout.mjs`. Rejects with `Error("<label> timed out after <ms>ms")` when the deadline passes. Used by Task 4.
- Produces: `npm test` → `node --test tests/`, `npm run format:check` → `prettier --check .`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "orca-drawio",
  "version": "0.1.0",
  "private": true,
  "description": "Draw.io / diagrams.net integration for Orca ADE.",
  "license": "MIT",
  "type": "module",
  "engines": {
    "node": ">=20"
  },
  "scripts": {
    "test": "node --test tests/",
    "format": "prettier --write .",
    "format:check": "prettier --check ."
  },
  "devDependencies": {
    "prettier": "^3.4.2"
  }
}
```

`private: true` because the plugin is distributed through Orca's Git installer, not npm.

- [ ] **Step 2: Create `.gitignore`**

```gitignore
node_modules/
*.log
.DS_Store
```

- [ ] **Step 3: Create `.prettierrc`**

```json
{
  "semi": false,
  "singleQuote": true,
  "printWidth": 100,
  "trailingComma": "none"
}
```

- [ ] **Step 4: Create `.prettierignore`**

```gitignore
node_modules/
package-lock.json
```

- [ ] **Step 5: Install Prettier and generate the lockfile**

Run: `npm install`
Expected: `node_modules/` and `package-lock.json` are created.

- [ ] **Step 6: Write the failing test**

Create `tests/timeout.test.mjs`:

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { withTimeout } from '../src/host/timeout.mjs'

test('resolves when the promise settles before the deadline', async () => {
  const result = await withTimeout(Promise.resolve('ok'), 1000, 'test call')

  assert.equal(result, 'ok')
})

test('rejects with the original error when the promise rejects', async () => {
  await assert.rejects(
    withTimeout(Promise.reject(new Error('host refused')), 1000, 'test call'),
    /host refused/
  )
})

test('rejects with a labelled error when the deadline passes', async () => {
  const never = new Promise(() => {})

  await assert.rejects(
    withTimeout(never, 10, 'workspace.readContext'),
    /workspace\.readContext timed out after 10ms/
  )
})

test('clears its timer on the resolve path', async () => {
  const countTimers = () =>
    process.getActiveResourcesInfo().filter((resource) => resource === 'Timeout').length
  const before = countTimers()

  await withTimeout(Promise.resolve('ok'), 60_000, 'test call')

  assert.equal(countTimers(), before)
})
```

The last test matters: a leaked 60-second timer would keep the worker's event loop alive after a successful host call.

- [ ] **Step 7: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '.../src/host/timeout.mjs'`

- [ ] **Step 8: Write the implementation**

Create `src/host/timeout.mjs`:

```js
/**
 * Wraps a promise with a rejection deadline.
 *
 * The Orca host API (`ctx.host.call`) settles only when the host replies and has no
 * timeout of its own, so every host call needs an explicit budget.
 */
export function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`))
    }, ms)

    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}
```

- [ ] **Step 9: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — 4 tests

- [ ] **Step 10: Create `.github/workflows/ci.yml`**

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

jobs:
  check:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        node: ['20', '22']
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node }}
          cache: npm
      - run: npm ci
      - run: npm run format:check
      - run: npm test
```

- [ ] **Step 11: Verify formatting passes**

Run: `npm run format:check`
Expected: PASS. If it fails, run `npm run format` and re-check.

- [ ] **Step 12: Commit**

```bash
git add package.json package-lock.json .gitignore .prettierrc .prettierignore \
  .github/workflows/ci.yml src/host/timeout.mjs tests/timeout.test.mjs
git commit -m "chore: add project tooling and host call timeout helper"
```

---

### Task 2: Workspace context normalization

**Files:**
- Create: `src/workspace/context.mjs`
- Test: `tests/context.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `summarizeWorkspaceContext(raw: unknown): { available: boolean, branch: string | null, displayName: string | null, terminalCount: number }` from `src/workspace/context.mjs`. Used by Task 4.

The Orca host returns `null` from `workspace.readContext` when no worktree is focused, and otherwise `{ branch, displayName, terminals: [{ id }] }`. This function must never throw, so an unexpected host payload degrades to "unavailable" instead of breaking a command handler.

- [ ] **Step 1: Write the failing test**

Create `tests/context.test.mjs`:

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { summarizeWorkspaceContext } from '../src/workspace/context.mjs'

test('summarizes a complete host payload', () => {
  const result = summarizeWorkspaceContext({
    branch: 'main',
    displayName: 'orca-drawio',
    terminals: [{ id: 'a' }, { id: 'b' }]
  })

  assert.deepEqual(result, {
    available: true,
    branch: 'main',
    displayName: 'orca-drawio',
    terminalCount: 2
  })
})

test('reports unavailable when no worktree is focused', () => {
  const result = summarizeWorkspaceContext(null)

  assert.deepEqual(result, {
    available: false,
    branch: null,
    displayName: null,
    terminalCount: 0
  })
})

test('keeps the context available when individual fields are missing', () => {
  const result = summarizeWorkspaceContext({ displayName: 'orca-drawio' })

  assert.deepEqual(result, {
    available: true,
    branch: null,
    displayName: 'orca-drawio',
    terminalCount: 0
  })
})

test('treats a non-array terminals field as no terminals', () => {
  const result = summarizeWorkspaceContext({
    branch: 'main',
    displayName: 'orca-drawio',
    terminals: 'two'
  })

  assert.equal(result.terminalCount, 0)
  assert.equal(result.available, true)
})

test('ignores non-string branch and display name values', () => {
  const result = summarizeWorkspaceContext({ branch: 7, displayName: { name: 'x' } })

  assert.equal(result.branch, null)
  assert.equal(result.displayName, null)
})

test('reports unavailable for primitives and arrays', () => {
  for (const input of ['main', 42, undefined, [], true]) {
    assert.equal(summarizeWorkspaceContext(input).available, false)
  }
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '.../src/workspace/context.mjs'`

- [ ] **Step 3: Write the implementation**

Create `src/workspace/context.mjs`:

```js
/**
 * Normalizes the result of the Orca host `workspace.readContext` call into a
 * display-ready summary.
 *
 * The host returns `null` when no worktree is focused. This function also tolerates
 * malformed input, so a future host change degrades to "unavailable" instead of throwing
 * inside a command handler.
 *
 * `pluginApi` 1 exposes only these fields. There is no repository path, worktree path, or
 * remote URL available through any host method.
 */
export function summarizeWorkspaceContext(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { available: false, branch: null, displayName: null, terminalCount: 0 }
  }

  return {
    available: true,
    branch: typeof raw.branch === 'string' ? raw.branch : null,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : null,
    terminalCount: Array.isArray(raw.terminals) ? raw.terminals.length : 0
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — 10 tests total

- [ ] **Step 5: Commit**

```bash
git add src/workspace/context.mjs tests/context.test.mjs
git commit -m "feat: add workspace context normalization"
```

---

### Task 3: Plugin manifest and manifest validation

**Files:**
- Create: `orca-plugin.json`
- Test: `tests/manifest.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `orca-plugin.json` declaring panel id `drawio` with entry `panel.html`, command id `drawio-ping`, and `main: "main.mjs"`. Tasks 4 and 5 create the files it references.

The test mirrors the rules Orca's own schema enforces. Getting any of them wrong means the plugin silently fails to load with a validation error, so the test is the fast feedback loop that replaces launching the app.

- [ ] **Step 1: Write the failing test**

Create `tests/manifest.test.mjs`:

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(repoRoot, 'orca-plugin.json'), 'utf8'))

// These mirror the rules Orca enforces on orca-plugin.json for pluginApi 1.
const PLUGIN_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const COMMAND_ID_RE = /^[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$/
const ENGINE_RANGE_RE = /^>=\d+\.\d+\.\d+$/
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const CAPABILITY_KINDS = [
  'workspace:read',
  'terminal:send',
  'notifications:show',
  'storage',
  'secrets',
  'events:subscribe',
  'settings:own'
]
const CONTRIBUTION_KEYS = [
  'panels',
  'commands',
  'events',
  'languagePacks',
  'keybindings',
  'vmRecipes',
  'agents'
]

test('declares the manifest and plugin API versions Orca expects', () => {
  assert.equal(manifest.manifestVersion, 1)
  assert.equal(manifest.pluginApi, 1)
})

test('uses a kebab-case identity', () => {
  assert.match(manifest.id, PLUGIN_ID_RE)
  assert.match(manifest.publisher, PLUGIN_ID_RE)
  assert.ok(manifest.id.length <= 64)
  assert.ok(manifest.publisher.length <= 64)
  assert.equal(manifest.id, 'orca-drawio')
  assert.equal(manifest.publisher, 'thiagocorreanet')
})

test('declares a semver version', () => {
  assert.match(manifest.version, SEMVER_RE)
})

test('declares an engines range Orca can parse', () => {
  // Orca supports only the ">=x.y.z" grammar. Caret and range syntax are rejected.
  assert.match(manifest.engines.orca, ENGINE_RANGE_RE)
})

test('requests only the workspace:read capability', () => {
  assert.deepEqual(manifest.capabilities, [{ kind: 'workspace:read' }])

  for (const capability of manifest.capabilities) {
    assert.ok(CAPABILITY_KINDS.includes(capability.kind), `unknown capability: ${capability.kind}`)
  }
})

test('contributes no unknown keys', () => {
  for (const key of Object.keys(manifest.contributes)) {
    assert.ok(CONTRIBUTION_KEYS.includes(key), `unknown contribution key: ${key}`)
  }
})

test('contributes a panel whose entry file exists', () => {
  assert.equal(manifest.contributes.panels.length, 1)

  const [panel] = manifest.contributes.panels
  assert.match(panel.id, PLUGIN_ID_RE)
  assert.ok(panel.title.length > 0)
  assert.ok(panel.icon.length > 0)
  assert.ok(existsSync(join(repoRoot, panel.entry)), `missing panel entry: ${panel.entry}`)
})

test('contributes the diagnostic command as a worker command', () => {
  assert.equal(manifest.contributes.commands.length, 1)

  const [command] = manifest.contributes.commands
  assert.equal(command.id, 'drawio-ping')
  assert.match(command.id, COMMAND_ID_RE)
  assert.ok(['global', 'worktree'].includes(command.context))
  // No `action` means the command is handled by the worker rather than aliasing a
  // built-in host action.
  assert.equal(command.action, undefined)
})

test('declares a worker entry, which a worker command makes mandatory', () => {
  const hasWorkerCommand = manifest.contributes.commands.some(
    (command) => command.action === undefined
  )

  assert.ok(hasWorkerCommand)
  assert.ok(manifest.main, 'main is required when a worker command is contributed')
  assert.ok(existsSync(join(repoRoot, manifest.main)), `missing worker entry: ${manifest.main}`)
})

test('subscribes to no events, which would require events:subscribe', () => {
  assert.equal(manifest.contributes.events, undefined)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `ENOENT ... orca-plugin.json`

- [ ] **Step 3: Create the manifest**

Create `orca-plugin.json`:

```json
{
  "manifestVersion": 1,
  "id": "orca-drawio",
  "publisher": "thiagocorreanet",
  "name": "Draw.io for Orca",
  "version": "0.1.0",
  "description": "Draw.io / diagrams.net integration for Orca ADE.",
  "repository": "https://github.com/thiagocorreanet/orca-drawio",
  "engines": {
    "orca": ">=1.4.0"
  },
  "pluginApi": 1,
  "main": "main.mjs",
  "contributes": {
    "panels": [
      {
        "id": "drawio",
        "title": "Draw.io",
        "icon": "workflow",
        "entry": "panel.html"
      }
    ],
    "commands": [
      {
        "id": "drawio-ping",
        "title": "Draw.io: Ping",
        "context": "global"
      }
    ]
  },
  "capabilities": [{ "kind": "workspace:read" }]
}
```

- [ ] **Step 4: Run the test to confirm it fails only on the missing files**

Run: `npm test`
Expected: FAIL — two failures, `missing panel entry: panel.html` and `missing worker entry: main.mjs`. Every other manifest assertion passes. Tasks 4 and 5 create those files.

- [ ] **Step 5: Create placeholder-free stubs so the suite is green**

Create `main.mjs`:

```js
export default async function activate() {}
```

Create `panel.html`:

```html
<body>
  <p>Draw.io for Orca</p>
</body>
```

These are replaced wholesale in Tasks 4 and 5. They exist so the manifest test proves the file references resolve, rather than staying red across three tasks.

- [ ] **Step 6: Run the tests and the format check**

Run: `npm test && npm run format:check`
Expected: PASS — 20 tests. If the format check fails, run `npm run format` and re-run
both; Prettier reformats the new JSON and HTML files.

- [ ] **Step 7: Commit**

```bash
git add orca-plugin.json tests/manifest.test.mjs main.mjs panel.html
git commit -m "feat: add plugin manifest with panel and worker command contributions"
```

---

### Task 4: Plugin worker

**Files:**
- Modify: `main.mjs` (replace the stub from Task 3 entirely)
- Test: `tests/worker.test.mjs`

**Interfaces:**
- Consumes: `withTimeout` from `src/host/timeout.mjs` (Task 1), `summarizeWorkspaceContext` from `src/workspace/context.mjs` (Task 2).
- Produces: `main.mjs` default-exporting `activate(ctx)` and named-exporting `deactivate()`. The `drawio-ping` handler resolves to
  `{ ok: boolean, plugin: { id, publisher, version }, pluginApi: 1, grantedCapabilities: string[], workspace: WorkspaceSummary | null, error?: string }`.

Orca calls `activate` with a context object shaped like:

```js
{
  commands: { register(commandId, handler) },
  events: { on(eventName, handler) },
  host: { call(method, params) },
  grantedCapabilities,
  log(message)
}
```

`activate` runs before Orca publishes the registered command list, so a throw there means no command is ever registered. `ctx.log` output appears in Settings › Plugins › logs, up to the last 200 lines.

- [ ] **Step 1: Write the failing test**

Create `tests/worker.test.mjs`:

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'

import activate, { deactivate } from '../main.mjs'

function createHarness({ hostCall, grantedCapabilities = ['workspace:read'] } = {}) {
  const logs = []
  const commands = new Map()

  return {
    logs,
    commands,
    ctx: {
      commands: {
        register(commandId, handler) {
          commands.set(commandId, handler)
        }
      },
      events: { on() {} },
      host: { call: hostCall ?? (async () => null) },
      grantedCapabilities,
      log(message) {
        logs.push(String(message))
      }
    }
  }
}

const VALID_CONTEXT = {
  branch: 'main',
  displayName: 'orca-drawio',
  terminals: [{ id: 'a' }]
}

test('registers the diagnostic command on activation', async () => {
  const harness = createHarness()

  await activate(harness.ctx)

  assert.ok(harness.commands.has('drawio-ping'))
})

test('logs the plugin identity and granted capabilities on activation', async () => {
  const harness = createHarness()

  await activate(harness.ctx)

  const joined = harness.logs.join('\n')
  assert.match(joined, /thiagocorreanet\.orca-drawio/)
  assert.match(joined, /workspace:read/)
})

test('reports the workspace context when the host answers', async () => {
  const harness = createHarness({ hostCall: async () => VALID_CONTEXT })

  await activate(harness.ctx)
  const result = await harness.commands.get('drawio-ping')()

  assert.equal(result.ok, true)
  assert.equal(result.pluginApi, 1)
  assert.deepEqual(result.plugin, {
    id: 'orca-drawio',
    publisher: 'thiagocorreanet',
    version: '0.1.0'
  })
  assert.deepEqual(result.workspace, {
    available: true,
    branch: 'main',
    displayName: 'orca-drawio',
    terminalCount: 1
  })
  assert.equal(result.error, undefined)
})

test('calls workspace.readContext and nothing else', async () => {
  const calls = []
  const harness = createHarness({
    hostCall: async (method) => {
      calls.push(method)
      return VALID_CONTEXT
    }
  })

  await activate(harness.ctx)
  await harness.commands.get('drawio-ping')()

  assert.deepEqual(calls, ['workspace.readContext'])
})

test('reports a failure instead of throwing when the host call rejects', async () => {
  const harness = createHarness({
    hostCall: async () => {
      throw new Error('capability not granted')
    }
  })

  await activate(harness.ctx)
  const result = await harness.commands.get('drawio-ping')()

  assert.equal(result.ok, false)
  assert.match(result.error, /capability not granted/)
  assert.equal(result.workspace, null)
})

test('reports a failure when the host call throws synchronously', async () => {
  const harness = createHarness({
    hostCall: () => {
      throw new Error('bridge unavailable')
    }
  })

  await activate(harness.ctx)
  const result = await harness.commands.get('drawio-ping')()

  assert.equal(result.ok, false)
  assert.match(result.error, /bridge unavailable/)
})

test('reports unavailable rather than failing when no worktree is focused', async () => {
  const harness = createHarness({ hostCall: async () => null })

  await activate(harness.ctx)
  const result = await harness.commands.get('drawio-ping')()

  assert.equal(result.ok, true)
  assert.equal(result.workspace.available, false)
})

test('normalizes granted capabilities given as objects', async () => {
  const harness = createHarness({ grantedCapabilities: [{ kind: 'workspace:read' }] })

  await activate(harness.ctx)
  const result = await harness.commands.get('drawio-ping')()

  assert.deepEqual(result.grantedCapabilities, ['workspace:read'])
})

test('tolerates a missing grantedCapabilities field', async () => {
  const harness = createHarness({ grantedCapabilities: undefined })

  await activate(harness.ctx)
  const result = await harness.commands.get('drawio-ping')()

  assert.deepEqual(result.grantedCapabilities, [])
})

test('logs and rethrows when activation fails', async () => {
  const logs = []
  const brokenCtx = {
    commands: {
      register() {
        throw new Error('registry closed')
      }
    },
    events: { on() {} },
    host: { call: async () => null },
    grantedCapabilities: [],
    log(message) {
      logs.push(String(message))
    }
  }

  await assert.rejects(activate(brokenCtx), /registry closed/)
  assert.match(logs.join('\n'), /activation failed: registry closed/)
})

test('deactivates without throwing', async () => {
  const harness = createHarness()

  await activate(harness.ctx)

  assert.doesNotThrow(() => deactivate())
  assert.doesNotThrow(() => deactivate())
})
```

The timeout path is not re-tested here. `withTimeout` owns it and Task 1 covers it; the rejecting-host test already exercises the same failure branch in the handler.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `SyntaxError: The requested module '../main.mjs' does not provide an
export named 'deactivate'`. The whole file fails to link, which is correct: the Task 3
stub exports only `activate`. The other test files still pass, because `node --test` runs
each file in its own process.

- [ ] **Step 3: Write the implementation**

Replace `main.mjs` entirely:

```js
import { withTimeout } from './src/host/timeout.mjs'
import { summarizeWorkspaceContext } from './src/workspace/context.mjs'

const PLUGIN = {
  id: 'orca-drawio',
  publisher: 'thiagocorreanet',
  version: '0.1.0'
}
const PLUGIN_API = 1
const PING_COMMAND_ID = 'drawio-ping'
const HOST_CALL_TIMEOUT_MS = 5000

// Captured during activation so `deactivate`, which Orca calls with no arguments, can
// still write to the plugin log.
let log = null

/**
 * Orca worker entry point.
 *
 * Runs in an out-of-process Node child process. Orca publishes the registered command
 * list only after this resolves, so anything thrown here leaves the plugin with no
 * commands at all — hence the logging before the rethrow.
 */
export default async function activate(ctx) {
  log = ctx.log

  try {
    ctx.log(`activating ${PLUGIN.publisher}.${PLUGIN.id} v${PLUGIN.version} (pluginApi ${PLUGIN_API})`)
    ctx.log(`granted capabilities: ${formatCapabilities(ctx.grantedCapabilities)}`)

    ctx.commands.register(PING_COMMAND_ID, () => handlePing(ctx))

    ctx.log(`registered command: ${PING_COMMAND_ID}`)
  } catch (error) {
    ctx.log(`activation failed: ${describeError(error)}`)
    throw error
  }
}

export function deactivate() {
  log?.(`deactivating ${PLUGIN.publisher}.${PLUGIN.id}`)
  log = null
}

/**
 * Diagnostic command. Proves the worker is alive and that the host API is reachable.
 *
 * Always resolves. A host failure becomes `ok: false` with an `error` string rather than
 * a rejection, so the command surface stays predictable in the Orca UI.
 */
async function handlePing(ctx) {
  const base = {
    ok: true,
    plugin: PLUGIN,
    pluginApi: PLUGIN_API,
    grantedCapabilities: normalizeCapabilities(ctx.grantedCapabilities),
    workspace: null
  }

  try {
    const raw = await withTimeout(
      ctx.host.call('workspace.readContext'),
      HOST_CALL_TIMEOUT_MS,
      'workspace.readContext'
    )
    const workspace = summarizeWorkspaceContext(raw)

    ctx.log(
      `ping: workspace available=${workspace.available} branch=${workspace.branch ?? '-'} terminals=${workspace.terminalCount}`
    )

    return { ...base, workspace }
  } catch (error) {
    const message = describeError(error)
    ctx.log(`ping: workspace.readContext failed: ${message}`)

    return { ...base, ok: false, error: message }
  }
}

/** Granted capabilities may arrive as kind strings or as `{ kind }` objects. */
function normalizeCapabilities(capabilities) {
  if (!Array.isArray(capabilities)) {
    return []
  }

  return capabilities.map((entry) =>
    typeof entry === 'string' ? entry : (entry?.kind ?? String(entry))
  )
}

function formatCapabilities(capabilities) {
  const kinds = normalizeCapabilities(capabilities)

  return kinds.length > 0 ? kinds.join(', ') : '(none)'
}

function describeError(error) {
  return error instanceof Error ? error.message : String(error)
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — 31 tests total

- [ ] **Step 5: Verify formatting**

Run: `npm run format:check`
Expected: PASS. If it fails, run `npm run format`, re-run `npm test`, then re-check.

- [ ] **Step 6: Commit**

```bash
git add main.mjs tests/worker.test.mjs
git commit -m "feat: add plugin worker with drawio-ping diagnostic command"
```

---

### Task 5: Bootstrap panel

**Files:**
- Modify: `panel.html` (replace the stub from Task 3 entirely)
- Test: `tests/panel-csp.test.mjs`

**Interfaces:**
- Consumes: nothing. The panel cannot import `src/` — an opaque-origin `srcdoc` document has no module loader and no base URL.
- Produces: `panel.html`, referenced by `orca-plugin.json` (Task 3).

Orca reads this file, prepends a shell containing `<!doctype html><html class="dark|light"><head>` with the CSP meta, the design tokens, and a ping responder, then mounts the concatenation as `srcDoc`. **The file must therefore begin after `</head>`** — start with `<style>` and `<body>`, never with `<!doctype>` or `<html>`.

Do not implement a pong handler. The host shell already answers pings; a second responder is redundant and the CSP test forbids it.

- [ ] **Step 1: Write the failing test**

Create `tests/panel-csp.test.mjs`:

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const panel = readFileSync(join(repoRoot, 'panel.html'), 'utf8')

// The host mounts the panel as the srcdoc of a sandboxed iframe under
// `default-src 'none'; connect-src 'none'; script-src 'unsafe-inline';
//  style-src 'unsafe-inline'; img-src data:; font-src data:`.
// Every assertion here encodes something that CSP blocks at runtime, usually silently.

test('references no external or relative resources', () => {
  assert.doesNotMatch(panel, /\ssrc\s*=/i)
  assert.doesNotMatch(panel, /\shref\s*=/i)
  assert.doesNotMatch(panel, /<link\b/i)
})

test('embeds no content the sandbox blocks', () => {
  assert.doesNotMatch(panel, /<iframe\b/i)
  assert.doesNotMatch(panel, /<form\b/i)
  assert.doesNotMatch(panel, /<object\b/i)
  assert.doesNotMatch(panel, /<embed\b/i)
})

test('makes no network calls', () => {
  assert.doesNotMatch(panel, /\bfetch\s*\(/)
  assert.doesNotMatch(panel, /XMLHttpRequest/)
  assert.doesNotMatch(panel, /new\s+WebSocket/)
  assert.doesNotMatch(panel, /new\s+EventSource/)
})

test('does not open a document or browsing context of its own', () => {
  assert.doesNotMatch(panel, /<!doctype/i)
  assert.doesNotMatch(panel, /<html\b/i)
  assert.doesNotMatch(panel, /<head\b/i)
})

test('leaves the ping responder to the host shell', () => {
  assert.doesNotMatch(panel, /orca-panel-pong/)
})

test('speaks the panel bridge protocol', () => {
  assert.match(panel, /orca-panel-action/)
  assert.match(panel, /orca-panel-action-result/)
  assert.match(panel, /workspace\.readContext/)
})

test('requests no action beyond the granted capability', () => {
  assert.doesNotMatch(panel, /terminal\.sendText/)
  assert.doesNotMatch(panel, /notifications\.show/)
})

test('takes every color from the host design tokens', () => {
  assert.match(panel, /var\(--background\)/)
  assert.match(panel, /var\(--foreground\)/)
  assert.doesNotMatch(panel, /#[0-9a-fA-F]{3}\b/)
  assert.doesNotMatch(panel, /\brgba?\(/)
  assert.doesNotMatch(panel, /\bhsla?\(/)
})

test('renders host values as text rather than markup', () => {
  assert.doesNotMatch(panel, /innerHTML/)
  assert.doesNotMatch(panel, /insertAdjacentHTML/)
  assert.match(panel, /textContent/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — the stub panel has no bridge protocol and no design tokens.

- [ ] **Step 3: Write the implementation**

Replace `panel.html` entirely:

```html
<style>
  body {
    margin: 0;
    padding: 16px;
    background: var(--background);
    color: var(--foreground);
    font-family: system-ui, sans-serif;
    font-size: 13px;
    line-height: 1.5;
  }

  h1 {
    margin: 0 0 2px;
    font-size: 15px;
    font-weight: 600;
  }

  .status {
    margin: 0 0 16px;
    color: var(--muted-foreground);
  }

  button {
    padding: 6px 12px;
    font: inherit;
    color: var(--primary-foreground);
    background: var(--primary);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    cursor: pointer;
  }

  button[disabled] {
    opacity: 0.6;
    cursor: default;
  }

  .card {
    margin-top: 16px;
    padding: 12px;
    color: var(--card-foreground);
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .card[hidden] {
    display: none;
  }

  .error {
    color: var(--destructive);
    border-color: var(--destructive);
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 12px;
    margin: 0;
  }

  dt {
    color: var(--muted-foreground);
  }

  dd {
    margin: 0;
  }

  footer {
    margin-top: 16px;
    color: var(--muted-foreground);
    font-size: 12px;
  }
</style>

<body>
  <h1>Draw.io for Orca</h1>
  <p class="status" id="status">Panel loaded.</p>

  <button id="read-context" type="button">Read workspace context</button>

  <section class="card" id="result" hidden></section>
  <section class="card error" id="error" hidden></section>

  <footer>Milestone 1 — plugin bootstrap. The diagrams.net editor arrives in M2.</footer>

  <script>
    'use strict'
    ;(function () {
      var ACTION_REQUEST = 'orca-panel-action'
      var ACTION_RESULT = 'orca-panel-action-result'
      var ACTION_TIMEOUT_MS = 5000

      var requestCounter = 0

      var button = document.getElementById('read-context')
      var resultBox = document.getElementById('result')
      var errorBox = document.getElementById('error')
      var status = document.getElementById('status')

      /**
       * Calls an Orca host action over the panel bridge.
       *
       * The host correlates replies by `requestId`. Every exit path removes the message
       * listener and clears the timer, so a slow reply arriving after a timeout cannot
       * resolve a settled promise or leak a listener.
       */
      function callHost(action, params, timeoutMs) {
        return new Promise(function (resolve, reject) {
          requestCounter += 1

          var requestId = 'drawio-' + requestCounter
          var timer = null

          function cleanup() {
            window.removeEventListener('message', onMessage)
            if (timer !== null) {
              clearTimeout(timer)
              timer = null
            }
          }

          function onMessage(event) {
            if (event.source !== window.parent) {
              return
            }

            var data = event.data
            if (!data || data.type !== ACTION_RESULT || data.requestId !== requestId) {
              return
            }

            cleanup()

            if (data.ok) {
              resolve(data.value)
            } else {
              reject(new Error((data.errorCode || 'error') + ': ' + (data.error || 'host call failed')))
            }
          }

          window.addEventListener('message', onMessage)

          timer = setTimeout(function () {
            cleanup()
            reject(new Error('timeout: ' + action + ' did not answer within ' + timeoutMs + 'ms'))
          }, timeoutMs)

          window.parent.postMessage(
            { type: ACTION_REQUEST, requestId: requestId, action: action, params: params },
            '*'
          )
        })
      }

      function textOrDash(value) {
        return typeof value === 'string' && value.length > 0 ? value : '—'
      }

      function terminalCount(context) {
        return context && Array.isArray(context.terminals) ? context.terminals.length : 0
      }

      function appendRow(list, label, value) {
        var term = document.createElement('dt')
        term.textContent = label

        var definition = document.createElement('dd')
        definition.textContent = value

        list.appendChild(term)
        list.appendChild(definition)
      }

      function showResult(context) {
        errorBox.hidden = true
        resultBox.textContent = ''

        if (context === null || typeof context !== 'object') {
          var message = document.createElement('p')
          message.textContent = 'No workspace context is available. Focus a worktree and try again.'
          resultBox.appendChild(message)
          resultBox.hidden = false
          return
        }

        var list = document.createElement('dl')
        appendRow(list, 'Workspace', textOrDash(context.displayName))
        appendRow(list, 'Branch', textOrDash(context.branch))
        appendRow(list, 'Terminals', String(terminalCount(context)))

        resultBox.appendChild(list)
        resultBox.hidden = false
      }

      function showError(error) {
        resultBox.hidden = true
        errorBox.textContent = error instanceof Error ? error.message : String(error)
        errorBox.hidden = false
      }

      button.addEventListener('click', function () {
        // The host budget is 30 messages per 10 seconds. One request at a time keeps the
        // panel far inside it and makes the pending state obvious.
        button.disabled = true
        status.textContent = 'Reading workspace context…'

        callHost('workspace.readContext', undefined, ACTION_TIMEOUT_MS).then(
          function (context) {
            showResult(context)
            status.textContent = 'Panel loaded.'
            button.disabled = false
          },
          function (error) {
            showError(error)
            status.textContent = 'Panel loaded.'
            button.disabled = false
          }
        )
      })
    })()
  </script>
</body>
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — 40 tests total

- [ ] **Step 5: Verify formatting**

Run: `npm run format:check`
Expected: PASS. If it fails, run `npm run format`, then re-run `npm test` — Prettier reformats embedded HTML script blocks, so confirm the CSP test still passes afterwards.

- [ ] **Step 6: Commit**

```bash
git add panel.html tests/panel-csp.test.mjs
git commit -m "feat: add bootstrap panel with host bridge client"
```

---

### Task 6: Community files and contribution templates

**Files:**
- Create: `CODE_OF_CONDUCT.md`, `CHANGELOG.md`, `THIRD_PARTY_NOTICES.md`
- Create: `.github/ISSUE_TEMPLATE/bug_report.yml`, `.github/ISSUE_TEMPLATE/feature_request.yml`, `.github/ISSUE_TEMPLATE/config.yml`
- Create: `.github/pull_request_template.md`

**Interfaces:**
- Consumes: nothing.
- Produces: `CODE_OF_CONDUCT.md` and `THIRD_PARTY_NOTICES.md`, both already linked from `README.md`.

- [ ] **Step 1: Create `CODE_OF_CONDUCT.md`**

Write the **Contributor Covenant version 2.1 verbatim**, from `https://www.contributor-covenant.org/version/2/1/code_of_conduct/`. Keep all eight sections: Our Pledge, Our Standards, Enforcement Responsibilities, Scope, Enforcement, Enforcement Guidelines (all four tiers: Correction, Warning, Temporary Ban, Permanent Ban), and Attribution.

Two project-specific edits:

- In the Enforcement section, replace the contact placeholder with: *"Instances of abusive, harassing, or otherwise unacceptable behavior may be reported to the maintainer privately through the contact methods listed on the maintainer's GitHub profile."* This matches how `SECURITY.md` already routes private reports, and avoids publishing an email address.
- Keep the Attribution section exactly as published, including the links to `https://www.contributor-covenant.org/version/2/1/code_of_conduct.html`, the FAQ at `https://www.contributor-covenant.org/faq`, and the translations page. The Contributor Covenant requires this attribution.

- [ ] **Step 2: Create `CHANGELOG.md`**

```markdown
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
```

- [ ] **Step 3: Create `THIRD_PARTY_NOTICES.md`**

```markdown
# Third-Party Notices

This document records third-party software distributed as part of Draw.io for Orca.

## Current status

**This release distributes no third-party code.**

The plugin has zero runtime dependencies. Everything under `src/`, plus `main.mjs` and
`panel.html`, is original work licensed under the [MIT License](LICENSE).

`prettier` is a development dependency. It is used to format the repository, is not
redistributed with the plugin, and does not appear in an installed copy.

## Pending review

The following components are expected in later milestones. Each one must have its license
verified against its source repository, and its notice and attribution requirements
satisfied here, **before** any of its code or assets is added to this repository.

| Component | Milestone | Status |
| --- | --- | --- |
| diagrams.net / Draw.io editor | M2 | License not yet verified. Not distributed. |
| `vscode-drawio` | Reference only | License not yet verified. No code copied. |

`vscode-drawio` is referenced as a source of product ideas and behavioral comparison. No
source code from it has been copied into this repository, and none may be copied before a
deliberate license review is recorded here.

See `docs/architecture/drawio-embedding-constraints.md` for the technical constraints that
shape how diagrams.net can be bundled.
```

- [ ] **Step 4: Create `.github/ISSUE_TEMPLATE/bug_report.yml`**

```yaml
name: Bug report
description: Report a reproducible defect in Draw.io for Orca
labels: ['bug']
body:
  - type: markdown
    attributes:
      value: |
        Please write in English, and search existing issues before opening a new one.
  - type: textarea
    id: summary
    attributes:
      label: Summary
      description: What went wrong?
    validations:
      required: true
  - type: textarea
    id: reproduction
    attributes:
      label: Steps to reproduce
      value: |
        1.
        2.
        3.
    validations:
      required: true
  - type: textarea
    id: expected
    attributes:
      label: Expected behavior
    validations:
      required: true
  - type: input
    id: plugin-version
    attributes:
      label: Plugin version or commit
    validations:
      required: true
  - type: input
    id: orca-version
    attributes:
      label: Orca version
      description: Found in Orca's about or settings screen.
    validations:
      required: true
  - type: input
    id: os
    attributes:
      label: Operating system
    validations:
      required: true
  - type: textarea
    id: logs
    attributes:
      label: Plugin logs
      description: >
        Settings › Plugins › Draw.io for Orca shows the retained log lines. Remove any
        secrets or private repository details before pasting.
      render: text
```

- [ ] **Step 5: Create `.github/ISSUE_TEMPLATE/feature_request.yml`**

```yaml
name: Feature request
description: Propose a new capability or an improvement
labels: ['enhancement']
body:
  - type: markdown
    attributes:
      value: |
        Please write in English, and check the roadmap in `docs/ROADMAP.md` first — the
        feature may already be planned for a later milestone.
  - type: textarea
    id: problem
    attributes:
      label: Problem
      description: What is hard or impossible today?
    validations:
      required: true
  - type: textarea
    id: proposal
    attributes:
      label: Proposed solution
    validations:
      required: true
  - type: textarea
    id: alternatives
    attributes:
      label: Alternatives considered
  - type: dropdown
    id: milestone
    attributes:
      label: Which milestone does this belong to?
      options:
        - M2 — Embed diagrams.net
        - M3 — Workspace integration
        - M4 — Code links
        - M5 — AI-assisted architecture
        - M6 — Architecture generation
        - Not sure
    validations:
      required: true
```

- [ ] **Step 6: Create `.github/ISSUE_TEMPLATE/config.yml`**

```yaml
blank_issues_enabled: false
contact_links:
  - name: Security vulnerability
    url: https://github.com/thiagocorreanet/orca-drawio/security/advisories/new
    about: Report vulnerabilities privately. Never in a public issue. See SECURITY.md.
```

- [ ] **Step 7: Create `.github/pull_request_template.md`**

```markdown
## Problem

<!-- What is broken or missing? Link the related issue. -->

## Solution

<!-- What does this change do, and why this approach? -->

## Validation

<!-- How did you verify this? Include the commands you ran. -->

- [ ] `npm run format:check` passes
- [ ] `npm test` passes
- [ ] Verified manually in Orca (describe what you did)

## Checklist

- [ ] All content is written in English
- [ ] `CHANGELOG.md` is updated if behavior changed
- [ ] Security implications are described, or there are none
- [ ] Licensing implications are described, or there are none
- [ ] No third-party code was copied without a recorded license review
- [ ] Screenshots are attached for visible UI changes
```

- [ ] **Step 8: Verify formatting and tests**

Run: `npm run format:check && npm test`
Expected: PASS both. If format fails, run `npm run format` and re-check.

- [ ] **Step 9: Commit**

```bash
git add CODE_OF_CONDUCT.md CHANGELOG.md THIRD_PARTY_NOTICES.md .github/
git commit -m "docs: add community health files and contribution templates"
```

---

### Task 7: Architecture and development documentation

**Files:**
- Create: `docs/architecture/orca-plugin-integration.md`
- Create: `docs/architecture/drawio-embedding-constraints.md`
- Create: `docs/development/local-setup.md`

**Interfaces:**
- Consumes: the "Verified plugin API contract" section of `docs/superpowers/specs/2026-08-13-m1-plugin-bootstrap-design.md`, which is the source of every factual claim in `orca-plugin-integration.md`.
- Produces: `docs/development/local-setup.md`, linked from `CONTRIBUTING.md` in Task 8.

- [ ] **Step 1: Create `docs/architecture/orca-plugin-integration.md`**

Port the spec's "Verified plugin API contract" section into a standalone reference. Use these headings, in this order, and state each fact explicitly:

1. **Scope** — states that this documents Orca plugin API 1 as observed in Orca 1.4.179, that everything here was verified against the running application, and that Orca marks the API experimental with no stability promise until `pluginApi` 1 freezes.
2. **Manifest** — the field table: literal `manifestVersion` and `pluginApi`, the kebab-case identity regex `^[a-z0-9]+(?:-[a-z0-9]+)*$` with its 64-character limit, semver `version`, the `>=x.y.z`-only engines grammar, `main` being mandatory when a worker command or event subscription exists, `contributes` rejecting unknown keys, and the closed capability set. State that `<publisher>.<id>` is the canonical identity and the install directory name.
3. **Contributions** — `panels`, `commands` (with the `action` distinction between a declarative alias and a worker command), `events` and its closed set of three names, and the four content-pack kinds this plugin does not use.
4. **Capabilities** — the seven kinds, and which of them this plugin requests.
5. **Host API** — the table of thirteen methods and their capabilities, marking the three that panels may call. State the exact `workspace.readContext` return shape.
6. **Worker runtime** — the `activate(ctx)` / `deactivate()` contract with the full `ctx` shape, that `main` is imported as ESM from a `file://` URL so relative imports work, that `activate` runs before the command list is published, and that `ctx.host.call` has no built-in timeout.
7. **Panel runtime** — that the entry is mounted as `srcDoc` in a `sandbox="allow-scripts"` iframe, the full CSP string, and the six consequences listed in the spec. State that the host shell cancels navigation, neutralizes `window.open`, and prevents link clicks and form submits.
8. **Panel bridge protocol** — the request and both result message shapes, the observed `errorCode` values, the 64 KB and 30-per-10-seconds budgets, and that the host shell already answers liveness pings.
9. **Theme** — the 20 allowlisted custom properties by name, and the `dark`/`light` class on `<html>`.
10. **Known limitations** — this section is required. State plainly that `workspace.readContext` exposes only `branch`, `displayName`, and terminal ids; that no host method exposes a repository path, worktree path, remote URL, or commit; and that no channel exists between a plugin's panel and its own worker. Note that this narrows the M1 issue's request for "workspace, worktree, branch, and repository context" to what the API actually provides.

- [ ] **Step 2: Create `docs/architecture/drawio-embedding-constraints.md`**

A short document — roughly one page — covering:

- **Why this exists**: M2 embeds diagrams.net, and the panel CSP rules out the two approaches anyone would try first.
- **What is blocked**: an iframe pointing at `embed.diagrams.net` (`frame-src` falls back to `default-src 'none'`); loading the editor from a CDN or from a relative path (`script-src` permits only `'unsafe-inline'`); any runtime fetch, XHR, WebSocket, or `EventSource` (`connect-src 'none'`); and any image or font that is not a `data:` URI.
- **What that implies**: the editor must be inlined into a single document, which requires a build step producing a committed artifact, because Orca never runs a build on an installed plugin folder. Note the 64 KB per-message bridge budget applies to bridge traffic, not to the document itself.
- **Open prerequisites**, as an explicit checklist: verify the diagrams.net license from its source repository; determine its notice and attribution requirements; record both in `THIRD_PARTY_NOTICES.md`; and verify the `vscode-drawio` license before reusing anything beyond behavioral inspiration.
- **Unresolved questions** for M2: how large the inlined document becomes and whether panel load time stays acceptable; how file persistence works given `workspace.readContext` exposes no paths.

State clearly that no license terms are asserted in this document — they are to be verified, not assumed.

- [ ] **Step 3: Create `docs/development/local-setup.md`**

````markdown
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
   capability: *"Read the name, branch, and terminal list of your focused worktree."*
   Confirm to enable.

Development plugins load from the folder directly, so an edit needs only a plugin restart,
not a reinstall.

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

| Symptom | Cause |
| --- | --- |
| Plugin does not appear after adding the path | The folder has no `orca-plugin.json`, or the path is not absolute |
| Plugin shows **Invalid** | The manifest failed validation. Run `npm test` — `tests/manifest.test.mjs` checks the same rules Orca does |
| Plugin shows **Error** | The worker threw during activation. Check the log view for the `activation failed:` line |
| Panel shows "The plugin panel could not be loaded" | `panel.html` is missing or unreadable at the path in `contributes.panels[].entry` |
| Panel is blank or a feature silently does nothing | Almost always the panel CSP. Run `npm test` — `tests/panel-csp.test.mjs` catches external references, network calls, and nested frames |
| Panel shows "stopped responding and was suspended" | The panel blocked its event loop for more than 5 seconds and missed the host's liveness ping |

## Making changes

- Read `docs/architecture/orca-plugin-integration.md` before touching the manifest, the
  worker, or the panel bridge. It documents the verified API contract.
- The panel cannot import from `src/`. It is mounted as a sandboxed `srcdoc` document with
  no module loader and no base URL, so all of its CSS and JavaScript stay inline.
- Follow `CONTRIBUTING.md` for branch naming, commit messages, and pull requests.
````

- [ ] **Step 4: Verify formatting and tests**

Run: `npm run format:check && npm test`
Expected: PASS both. If format fails, run `npm run format` and re-check.

- [ ] **Step 5: Commit**

```bash
git add docs/architecture/ docs/development/
git commit -m "docs: document the verified Orca plugin API contract and local setup"
```

---

### Task 8: README, roadmap, and contributing corrections

**Files:**
- Create: `docs/ROADMAP.md`
- Modify: `README.md`
- Modify: `CONTRIBUTING.md`

**Interfaces:**
- Consumes: `docs/development/local-setup.md` (Task 7), `THIRD_PARTY_NOTICES.md` and `CODE_OF_CONDUCT.md` (Task 6).
- Produces: nothing consumed by later tasks.

`README.md` currently links `docs/ROADMAP.md`, `THIRD_PARTY_NOTICES.md`, and
`CODE_OF_CONDUCT.md`, none of which existed before Task 6 and this task. It also contains
two statements the verified API contradicts.

- [ ] **Step 1: Create `docs/ROADMAP.md`**

Move the milestone list out of `README.md` and into a roadmap document. Use the six
milestones already described in `README.md` under "Planned Capabilities" — M1 Plugin
Bootstrap, M2 Embed diagrams.net, M3 Workspace Integration, M4 Code Links, M5 AI-Assisted
Architecture, M6 Architecture Generation — keeping their existing bullet points.

Two changes to that content:

- Mark M1 as complete and every later milestone as planned.
- Under M1, replace the bullet "Workspace/worktree context access" with "Workspace context
  access (branch, display name, and terminal list)", and add a line noting that worktree
  and repository paths are not exposed by plugin API 1, linking
  `architecture/orca-plugin-integration.md`.

Open the document with a sentence stating that the roadmap is a direction, not a
commitment, and that milestone scope is settled in issues.

- [ ] **Step 2: Fix the architecture diagram in `README.md`**

The current diagram places the panel and diagrams.net beneath the worker, implying a
panel-to-worker channel. No such channel exists. Replace the fenced block under
"Architecture Direction" with:

```text
                          ORCA
                           │
                    Plugin Runtime
                           │
              ┌────────────┴────────────┐
              │                         │
         Plugin Worker             Plugin Panel
              │                         │
              │                  Draw.io Host Bridge
              │                         │
              │                  diagrams.net (M2)
              │                         │
              └───────── Orca Host API ─┘
                           │
                           ▼
                   Active Worktree (M3)
```

Follow the diagram with a sentence stating that the worker and the panel each communicate
with the Orca host independently, and that plugin API 1 provides no channel between them.

- [ ] **Step 3: Correct the M1 capability list in `README.md`**

Under "Planned Capabilities › M1 — Plugin Bootstrap", replace the bullet
"Workspace/worktree context access" with "Workspace context access (branch, display name,
terminal list)".

- [ ] **Step 4: Replace the Development section of `README.md`**

The current section says instructions will be finalized during M1. Replace its body with:

```markdown
## Development

```bash
git clone https://github.com/thiagocorreanet/orca-drawio.git
cd orca-drawio
npm install
npm test
```

The plugin has no runtime dependencies and no build step — the committed tree is exactly
what Orca loads.

To load the plugin into Orca, add your clone under **Settings › Plugins › Development ›
Add path**, then choose **Review & enable**.

Full instructions, including how to verify the worker, run the diagnostic command, open
the panel, and read the plugin logs, are in
[docs/development/local-setup.md](docs/development/local-setup.md).

The verified Orca plugin API contract is documented in
[docs/architecture/orca-plugin-integration.md](docs/architecture/orca-plugin-integration.md).
```

- [ ] **Step 5: Update the Project Status section of `README.md`**

Change the sentence "The project is currently in **M1: Plugin Bootstrap**" to state that M1
is complete and that the project is moving to M2, embedding diagrams.net. Keep the
"Experimental — pre-alpha" heading and the issue link.

- [ ] **Step 6: Point `CONTRIBUTING.md` at the setup guide**

`CONTRIBUTING.md` has no setup instructions. Add a **Setup** section immediately after the
**Language** section:

```markdown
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

See [docs/development/local-setup.md](docs/development/local-setup.md) for loading the
plugin into Orca and verifying it end to end.
```

Also add a bullet to **Development principles**: "The panel is mounted as a sandboxed
`srcdoc` document under a strict CSP. It cannot load external scripts, styles, images, or
fonts, and cannot make network requests. Keep `panel.html` self-contained."

- [ ] **Step 7: Verify no broken internal links remain**

Run:

```bash
grep -oE '\]\(([^)]+\.md)\)' README.md CONTRIBUTING.md | sed -E 's/.*\((.*)\)/\1/' | sort -u | while read -r f; do
  [ -e "$f" ] || echo "MISSING: $f"
done
```

Expected: no output.

- [ ] **Step 8: Verify formatting and tests**

Run: `npm run format:check && npm test`
Expected: PASS both.

- [ ] **Step 9: Commit**

```bash
git add README.md CONTRIBUTING.md docs/ROADMAP.md
git commit -m "docs: correct architecture claims and add roadmap and setup pointers"
```

---

### Task 9: End-to-end verification in Orca

**Files:**
- Modify: none, unless a defect is found.

**Interfaces:**
- Consumes: everything from Tasks 1 through 8.
- Produces: a verified M1, and a defect list if any step fails.

Orca 1.4.179 is installed on the development machine, so M1 is verified by running it, not
by inspection. Work through the checklist in order. If a step fails, fix the defect, add a
regression test where one is possible, and restart the checklist from step 1.

- [ ] **Step 1: Confirm the automated checks pass from a clean state**

Run: `npm ci && npm run format:check && npm test`
Expected: PASS. 40 tests.

- [ ] **Step 2: Register the plugin as a development path**

In Orca: **Settings › Plugins**, confirm the plugin system is on, then under
**Development** choose **Add path** and enter the absolute repository path.
Expected: the plugin appears in the installed list with a **Dev** badge and a
**Review & enable** action.

- [ ] **Step 3: Review the consent dialog**

Choose **Review & enable**.
Expected: the dialog lists exactly one capability — *"Read the name, branch, and terminal
list of your focused worktree"* — and identifies the plugin as having both a background
worker and a panel. If a second capability appears, the manifest is wrong.

- [ ] **Step 4: Confirm the worker activated**

Expected: the plugin row shows a running state, and its log view contains:

```text
activating thiagocorreanet.orca-drawio v0.1.0 (pluginApi 1)
granted capabilities: workspace:read
registered command: drawio-ping
```

No `activation failed:` line, and no error badge.

- [ ] **Step 5: Run the diagnostic command**

Run **Draw.io: Ping**.
Expected: a new log line `ping: workspace available=true branch=<branch> terminals=<n>`
when a worktree is focused. With no worktree focused, `available=false` is correct.

- [ ] **Step 6: Open the panel**

Open **Draw.io** from the right sidebar activity bar.
Expected: the panel renders the heading, the "Panel loaded." status, and the button. Not
"could not be loaded", and not "stopped responding".

- [ ] **Step 7: Read the workspace context from the panel**

Click **Read workspace context**.
Expected: within a second, the result card shows Workspace, Branch, and Terminals. The
button re-enables. No error card.

- [ ] **Step 8: Confirm theme integration**

Toggle Orca between light and dark themes with the panel open.
Expected: panel background, text, border, and button colors all follow. Nothing stays a
fixed color, and no text becomes unreadable.

- [ ] **Step 9: Confirm failure is graceful**

Close every worktree so no workspace is focused, then click **Read workspace context**
again.
Expected: "No workspace context is available. Focus a worktree and try again." The panel
stays responsive, Orca does not crash, and the plugin does not enter an error state.

- [ ] **Step 10: Record the result**

If every step passed, M1 is complete. If anything failed, list the defects with the step
number that caught them, fix them, and repeat from step 1.

---

## Acceptance criteria coverage

| Criterion | Task |
| --- | --- |
| Clean open-source project layout | 1, 6, 7, 8 |
| All content in English | Global constraint, every task |
| Professional `README.md` | Existing, corrected in 8 |
| `CONTRIBUTING.md` | Existing, extended in 8 |
| `CODE_OF_CONDUCT.md` | 6 |
| `SECURITY.md` | Already exists |
| `CHANGELOG.md` | 6 |
| Bug, feature, and PR templates | 6 |
| Licensing and attribution strategy documented | 6, 7 |
| Orca recognizes and enables `orca-drawio` | 3, verified in 9 |
| Worker activates without errors | 4, verified in 9 |
| `Draw.io: Ping` registered and executable | 4, verified in 9 |
| Panel available and renders | 5, verified in 9 |
| Panel communicates with the host | 5, verified in 9 |
| Panel requests workspace context | 5, verified in 9 |
| Workspace info displayed for debugging | 4, 5, verified in 9 |
| Panel respects Orca theme variables | 5, verified in 9 |
| Errors logged without crashing Orca | 4, 5, verified in 9 |
| No Orca core modification | Global constraint |
| Local setup documented | 7, 8 |
| Foundation ready for diagrams.net | 7 |

The M1 issue also asks the panel to expose "workspace, worktree, branch, and repository
context". Plugin API 1 exposes only `branch`, `displayName`, and terminal ids. Task 5
displays everything available, and Task 7 documents the gap in the "Known limitations"
section of `orca-plugin-integration.md`.
