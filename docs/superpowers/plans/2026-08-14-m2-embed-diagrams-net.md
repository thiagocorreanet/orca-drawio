# M2 Embed diagrams.net Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a working diagrams.net editor inside the Orca panel, embedded as a single self-contained document that never touches the network.

**Architecture:** A build step compresses the pinned diagrams.net artifacts, embeds them as base64 in a generated `panel.html`, and the panel inflates them at runtime with `DecompressionStream` and injects the source as an inline `<script>` — the one script form `script-src 'unsafe-inline'` admits. `panel.html` becomes generated output; `panel/template.html` becomes the file contributors edit.

**Tech Stack:** Node 20+, ES modules, `node:test`, `node:zlib`, Prettier. No runtime dependencies. A build step, but still no bundler and no framework.

**Spec:** `docs/superpowers/specs/2026-08-14-m2-embed-diagrams-net-design.md`

## Global Constraints

- All repository content — code, comments, docs, commit messages, UI text — is written in **English**.
- Runtime dependencies: **zero**. `prettier` remains the only devDependency.
- The panel entry is capped at **10,485,760 bytes** (`PLUGIN_PANEL_ENTRY_MAX_BYTES`). The host streams the file and throws past the cap. This is a hard ceiling with no configuration.
- The panel CSP is fixed and cannot be loosened from inside the document: `default-src 'none'; connect-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'`.
- `panel.html` must stay a **single self-contained file**: no `src=`, no `href=`, no `<link>`, no `fetch`, no nested iframes.
- The panel must answer the host liveness ping. The renderer suspends a panel that blocks for more than five seconds, so every heavy phase yields to the event loop.
- Panel colors come only from the 20 host design tokens. No hard-coded hex or `rgb()`.
- Prettier config for the whole repo: no semicolons, single quotes, print width 100, no trailing commas.
- Node engine floor `>=20`. CI matrix: Node 20 and 22.
- `stencils.min.js` is **not** embedded, on size and licensing grounds both.
- Commit messages follow Conventional Commits.

## Branching

M1 is under review in PR #2 and is not merged. Branch this work from `feat/plugin-bootstrap`, not from `main`, because M2 modifies `panel.html` and the panel tests M1 introduced.

```bash
git worktree add ../orca-drawio.worktrees/m2-embed -b feat/m2-embed-diagrams-net feat/plugin-bootstrap
```

## File Structure

| File                              | Responsibility                                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `build/drawio-artifacts.json`     | Pinned diagrams.net version, source URLs, and SHA-256 per artifact. The single place a version bump is made. |
| `build/payload.mjs`               | `encodePayload` / `decodePayload` — the gzip+base64 codec, pure and independently testable.                  |
| `build/fetch-drawio.mjs`          | Downloads pinned artifacts into `vendor/` and verifies each checksum. Refuses to write a mismatched file.    |
| `build/build-panel.mjs`           | Composes `panel.html` from `panel/template.html` and the encoded payloads. Enforces the size ceiling.        |
| `panel/template.html`             | Panel source: bridge client, boot sequence, editor surface, error card. What contributors edit.              |
| `panel.html`                      | **Generated and committed.** Orca loads the committed tree and never runs a build.                           |
| `vendor/`                         | Ignored. Fetched artifacts, never committed.                                                                 |
| `tests/payload.test.mjs`          | Codec round-trip and determinism.                                                                            |
| `tests/fetch-drawio.test.mjs`     | Checksum enforcement.                                                                                        |
| `tests/build-panel.test.mjs`      | Size guard, reproducibility, template/output correspondence.                                                 |
| `tests/panel-csp.test.mjs`        | Existing. Must keep passing against the generated file.                                                      |
| `tests/panel-render.test.mjs`     | Existing. Extended for the boot states.                                                                      |
| `docs/development/local-setup.md` | Existing. Gains the build workflow.                                                                          |
| `THIRD_PARTY_NOTICES.md`          | Existing. Apache 2.0 terms replace the M1 placeholder.                                                       |

---

### Task 1: Runtime probe

This task exists because two assumptions underpin every task after it, and both are cheaper to test than to discover halfway through implementation. It produces findings, not product code. **Nothing from this task is committed to the plugin.**

**Files:**

- Create: `probe/orca-plugin.json`, `probe/template.html`, `probe/build.mjs` (throwaway, outside the plugin tree, git-ignored)
- Create: `docs/architecture/drawio-runtime-loads.md` (the findings — this one is committed)

**Interfaces:**

- Consumes: nothing.
- Produces: a findings document that Tasks 5, 6, and 7 read. Specifically: whether injected inline script executes, whether `DecompressionStream` exists in the panel, how long inflate and parse take, and the complete list of loads diagrams.net attempts on its own.

- [ ] **Step 1: Create the probe manifest**

`probe/orca-plugin.json`:

```json
{
  "manifestVersion": 1,
  "id": "drawio-csp-probe",
  "publisher": "thiagocorreanet",
  "name": "Draw.io CSP Probe",
  "version": "0.0.1",
  "description": "Throwaway probe for the M2 embedding constraints. Not for distribution.",
  "engines": {
    "orca": ">=1.4.0"
  },
  "pluginApi": 1,
  "contributes": {
    "panels": [
      {
        "id": "drawio-probe",
        "title": "Draw.io Probe",
        "icon": "bug",
        "entry": "probe.html"
      }
    ]
  },
  "capabilities": []
}
```

`icon` must come from Orca's closed 27-icon map — see the list in `tests/manifest.test.mjs`. `bug` is in it; a Lucide name outside the map silently degrades to a generic plug icon instead of failing validation.

- [ ] **Step 2: Write the probe panel**

`probe/template.html`. The structure below is the whole harness; the `__PAYLOAD_BASE64__` placeholder is filled by Step 3.

The instrument that matters most is the `securitypolicyviolation` listener: it reports every blocked load whatever API produced it, so the probe does not depend on guessing which mechanisms diagrams.net uses.

```html
<style>
  :root {
    color-scheme: light dark;
  }
  body {
    margin: 0;
    padding: 16px;
    font-family: var(--font-sans, system-ui, sans-serif);
    font-size: 13px;
    background: var(--background, #fff);
    color: var(--foreground, #111);
  }
  .row {
    display: flex;
    gap: 8px;
    padding: 6px 0;
    border-bottom: 1px solid var(--border, #e5e5e5);
  }
  .verdict {
    flex: 0 0 62px;
    font-weight: 600;
  }
  .pass {
    color: var(--success, #15803d);
  }
  .fail {
    color: var(--destructive, #b91c1c);
  }
  .name {
    flex: 1;
  }
  .detail,
  ul {
    color: var(--muted-foreground, #666);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 11px;
  }
  li {
    overflow-wrap: anywhere;
  }
</style>

<body>
  <h1>Draw.io embedding probe</h1>
  <div id="checks"></div>
  <h2>CSP violations observed</h2>
  <ul id="violations"></ul>
  <h2>Network attempts intercepted</h2>
  <ul id="network"></ul>

  <script>
    'use strict'
    ;(function () {
      var PAYLOAD = '__PAYLOAD_BASE64__'

      var checksEl = document.getElementById('checks')
      var violationsEl = document.getElementById('violations')
      var networkEl = document.getElementById('network')
      var violations = []
      var network = []
      var rows = {}

      function addCheck(id, name) {
        var row = document.createElement('div')
        row.className = 'row'
        var verdict = document.createElement('span')
        verdict.className = 'verdict'
        verdict.textContent = '...'
        var label = document.createElement('span')
        label.className = 'name'
        label.textContent = name
        var detail = document.createElement('span')
        detail.className = 'detail'
        row.appendChild(verdict)
        row.appendChild(label)
        row.appendChild(detail)
        checksEl.appendChild(row)
        rows[id] = { verdict: verdict, detail: detail }
      }

      function settle(id, ok, detail) {
        var row = rows[id]
        row.verdict.className = 'verdict ' + (ok ? 'pass' : 'fail')
        row.verdict.textContent = ok ? 'PASS' : 'FAIL'
        row.detail.textContent = detail || ''
      }

      function renderList(target, items) {
        target.textContent = ''
        for (var i = 0; i < items.length; i += 1) {
          var item = document.createElement('li')
          item.textContent = items[i]
          target.appendChild(item)
        }
      }

      document.addEventListener('securitypolicyviolation', function (event) {
        var entry = event.violatedDirective + ' -> ' + (event.blockedURI || '(inline)')
        if (violations.indexOf(entry) === -1) violations.push(entry)
        renderList(violationsEl, violations)
      })

      function note(kind, url) {
        var entry = kind + ' ' + String(url).slice(0, 200)
        if (network.indexOf(entry) === -1) network.push(entry)
        renderList(networkEl, network)
      }

      var realFetch = window.fetch
      window.fetch = function (input) {
        note('fetch', typeof input === 'string' ? input : (input && input.url) || '?')
        return realFetch.apply(this, arguments)
      }

      var realOpen = XMLHttpRequest.prototype.open
      XMLHttpRequest.prototype.open = function (method, url) {
        note('xhr', method + ' ' + url)
        return realOpen.apply(this, arguments)
      }

      addCheck('inject', 'Injected inline <script> executes')
      addCheck('stream', 'DecompressionStream is available')
      addCheck('inflate', 'Payload inflates to the editor source')
      addCheck('parse', 'Editor source parses and defines its globals')

      function step(fn) {
        return new Promise(function (resolve) {
          setTimeout(function () {
            resolve(fn())
          }, 0)
        })
      }

      function run() {
        window.__probeInjected = false
        var probe = document.createElement('script')
        probe.textContent = 'window.__probeInjected = true'
        document.body.appendChild(probe)

        var injected = window.__probeInjected === true
        settle('inject', injected, injected ? '' : 'blocked by CSP')

        var hasStream = typeof DecompressionStream === 'function'
        settle('stream', hasStream, hasStream ? '' : 'not implemented')

        if (!injected || !hasStream) {
          settle('inflate', false, 'skipped')
          settle('parse', false, 'skipped')
          return Promise.resolve()
        }

        var startedAt = Date.now()

        return step(function () {
          var binary = atob(PAYLOAD)
          var bytes = new Uint8Array(binary.length)
          for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
          var stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
          return new Response(stream).text()
        })
          .then(function (source) {
            settle(
              'inflate',
              source.length > 0,
              source.length + ' chars in ' + (Date.now() - startedAt) + 'ms'
            )
            return step(function () {
              var parseStartedAt = Date.now()
              var element = document.createElement('script')
              element.textContent = source
              document.body.appendChild(element)
              var globals = []
              if (typeof window.mxClient !== 'undefined') globals.push('mxClient')
              if (typeof window.Editor !== 'undefined') globals.push('Editor')
              if (typeof window.EditorUi !== 'undefined') globals.push('EditorUi')
              if (typeof window.Graph !== 'undefined') globals.push('Graph')
              settle(
                'parse',
                globals.length > 0,
                globals.length > 0
                  ? globals.join(', ') + ' in ' + (Date.now() - parseStartedAt) + 'ms'
                  : 'no editor globals defined'
              )
            })
          })
          .catch(function (error) {
            settle('inflate', false, String((error && error.message) || error))
          })
      }

      run().then(function () {
        setTimeout(function () {
          renderList(violationsEl, violations)
          renderList(networkEl, network)
        }, 1500)
      })
    })()
  </script>
</body>
```

- [ ] **Step 3: Write the probe build script**

`probe/build.mjs`:

```js
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const here = (name) => fileURLToPath(new URL(name, import.meta.url))

const editor = readFileSync(here('../vendor/app.min.js'))
const payload = gzipSync(editor, { level: 9 }).toString('base64')
const template = readFileSync(here('template.html'), 'utf8')

if (!template.includes('__PAYLOAD_BASE64__')) {
  throw new Error('template lost its payload placeholder')
}

const html = template.split('__PAYLOAD_BASE64__').join(payload)

writeFileSync(here('probe.html'), html)

const limit = 10 * 1024 * 1024
const bytes = Buffer.byteLength(html)

console.log(`probe.html ${bytes} bytes (${((bytes / limit) * 100).toFixed(1)}% of the panel limit)`)

if (bytes > limit) throw new Error('probe.html exceeds the panel entry limit')
```

- [ ] **Step 4: Fetch the editor and build the probe**

Run:

```bash
mkdir -p vendor
curl -sL -o vendor/app.min.js https://raw.githubusercontent.com/jgraph/drawio/dev/src/main/webapp/js/app.min.js
node probe/build.mjs
```

Expected: roughly `probe.html 2868804 bytes (27.4% of the panel limit)`. The exact figure moves with the upstream version.

- [ ] **Step 5: Load the probe in Orca**

In Orca: **Settings › Plugins › Development › Add path**, enter the absolute path to `probe/`, then **Review & enable**. The consent dialog should list **no** capabilities, because the probe declares none and has no worker.

Open the **Draw.io Probe** panel from the right sidebar.

- [ ] **Step 6: Record the findings**

Write `docs/architecture/drawio-runtime-loads.md` capturing, verbatim from the panel:

1. The four PASS/FAIL verdicts, with the inflate and parse timings.
2. Every entry under "CSP violations observed".
3. Every entry under "Network attempts intercepted".

Then state the consequence for the implementation in a short section: which diagrams.net subsystems reach for the network, and which of `mxLoadResources`, `mxLoadStylesheets`, `mxBasePath`, `mxImageBasePath`, and `mxForceIncludes` are the levers that suppress them. `STENCIL_PATH` and `SHAPES_PATH` each appear 61 times in `app.min.js`, so expect shape loading to be the largest surface.

**If the "Injected inline `<script>` executes" check fails, stop.** The compression approach is invalid and the milestone falls back to the viewer-only design in the spec's Alternatives section. Report this before continuing.

- [ ] **Step 7: Remove the probe and commit the findings**

```bash
rm -rf probe vendor/app.min.js
git add docs/architecture/drawio-runtime-loads.md
git commit -m "docs: record what diagrams.net loads at runtime under the panel CSP"
```

---

### Task 2: Payload codec

**Files:**

- Create: `build/payload.mjs`
- Test: `tests/payload.test.mjs`

**Interfaces:**

- Consumes: nothing.
- Produces: `encodePayload(buffer: Buffer): string` returning gzip+base64 text, and `decodePayload(text: string): Buffer` reversing it. Used by Tasks 3 and 4.

- [ ] **Step 1: Write the failing test**

`tests/payload.test.mjs`:

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { encodePayload, decodePayload } from '../build/payload.mjs'

test('round-trips a buffer through gzip and base64', () => {
  const source = Buffer.from('function editor() { return "drawio" }', 'utf8')

  assert.deepEqual(decodePayload(encodePayload(source)), source)
})

test('produces base64 text with no characters that break an inline script', () => {
  const encoded = encodePayload(Buffer.from('x'.repeat(4096), 'utf8'))

  assert.match(encoded, /^[A-Za-z0-9+/]+={0,2}$/)
})

test('compresses repetitive source well below its raw size', () => {
  const source = Buffer.from('x'.repeat(200_000), 'utf8')

  assert.ok(encodePayload(source).length < source.length / 10)
})

test('encodes deterministically, so a rebuild produces identical bytes', () => {
  const source = Buffer.from('const a = 1\n'.repeat(5000), 'utf8')

  assert.equal(encodePayload(source), encodePayload(source))
})

test('rejects input that is not a buffer', () => {
  assert.throws(() => encodePayload('not a buffer'), /Buffer/)
})
```

The determinism test earns its place: the build reproducibility check in Task 4 rests on it, and it holds because `zlib.gzipSync` writes no timestamp.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '.../build/payload.mjs'`

- [ ] **Step 3: Write the implementation**

`build/payload.mjs`:

```js
import { gunzipSync, gzipSync } from 'node:zlib'

/**
 * The panel embeds diagrams.net as gzip+base64 text.
 *
 * Raw embedding is not an option: `app.min.js` alone is 91.6% of the 10 MB panel entry
 * ceiling, leaving nothing for the editor stylesheet, icons, or the panel's own markup.
 * Compressed, the same file is 27.2%.
 *
 * `zlib.gzipSync` writes no timestamp, so identical input yields identical output and the
 * generated panel stays byte-reproducible.
 */
export function encodePayload(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('encodePayload expects a Buffer')
  }

  return gzipSync(buffer, { level: 9 }).toString('base64')
}

export function decodePayload(text) {
  return gunzipSync(Buffer.from(text, 'base64'))
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — 5 new tests.

- [ ] **Step 5: Commit**

```bash
git add build/payload.mjs tests/payload.test.mjs
git commit -m "feat: add the gzip and base64 payload codec for panel embedding"
```

---

### Task 3: Pinned artifacts and verified fetch

**Files:**

- Create: `build/drawio-artifacts.json`, `build/fetch-drawio.mjs`
- Modify: `.gitignore` (add `vendor/`)
- Test: `tests/fetch-drawio.test.mjs`

**Interfaces:**

- Consumes: nothing.
- Produces: `verifyArtifact(buffer: Buffer, expectedSha256: string): void`, throwing `Error` on mismatch, and `ARTIFACTS` — the parsed pin list, each entry `{ name, url, sha256 }`. Task 4 reads the fetched files from `vendor/`.

- [ ] **Step 1: Record the pinned artifacts**

Fetch the three files once and record their real hashes. Run:

```bash
mkdir -p vendor
base=https://raw.githubusercontent.com/jgraph/drawio/dev/src/main/webapp
curl -sL -o vendor/app.min.js $base/js/app.min.js
curl -sL -o vendor/shapes-14-6-5.min.js $base/js/shapes-14-6-5.min.js
curl -sL -o vendor/grapheditor.css $base/styles/grapheditor.css
sha256sum vendor/*
```

Write `build/drawio-artifacts.json` using the hashes printed above and the upstream release tag those files came from. Pin the tag, not `dev`, so the URLs are stable:

```json
{
  "version": "v31.1.8",
  "baseUrl": "https://raw.githubusercontent.com/jgraph/drawio/v31.1.8/src/main/webapp",
  "artifacts": [
    { "name": "app.min.js", "path": "/js/app.min.js", "sha256": "<paste>" },
    { "name": "shapes-14-6-5.min.js", "path": "/js/shapes-14-6-5.min.js", "sha256": "<paste>" },
    { "name": "grapheditor.css", "path": "/styles/grapheditor.css", "sha256": "<paste>" }
  ]
}
```

Re-run `sha256sum` against the tagged URLs before pasting: a tag and the `dev` branch may not carry identical bytes.

- [ ] **Step 2: Write the failing test**

`tests/fetch-drawio.test.mjs`:

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

import { ARTIFACTS, verifyArtifact } from '../build/fetch-drawio.mjs'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

test('accepts a buffer whose digest matches', () => {
  const buffer = Buffer.from('editor source', 'utf8')

  assert.doesNotThrow(() => verifyArtifact(buffer, sha256('editor source')))
})

test('rejects a buffer whose digest does not match', () => {
  const buffer = Buffer.from('tampered source', 'utf8')

  assert.throws(() => verifyArtifact(buffer, sha256('editor source')), /checksum/i)
})

test('pins every artifact to a full sha-256 digest', () => {
  assert.ok(ARTIFACTS.length >= 3)

  for (const artifact of ARTIFACTS) {
    assert.match(artifact.sha256, /^[a-f0-9]{64}$/, `${artifact.name} has no usable digest`)
  }
})

test('pins a tag rather than a moving branch', () => {
  for (const artifact of ARTIFACTS) {
    assert.doesNotMatch(artifact.url, /\/dev\//, `${artifact.name} points at a moving ref`)
  }
})

test('does not pin the stencil bundle', () => {
  assert.ok(
    !ARTIFACTS.some((artifact) => artifact.name.includes('stencils')),
    'stencils.min.js alone would take 72.8% of the panel ceiling'
  )
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '.../build/fetch-drawio.mjs'`

- [ ] **Step 4: Write the implementation**

`build/fetch-drawio.mjs`:

```js
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const pins = JSON.parse(
  readFileSync(fileURLToPath(new URL('./drawio-artifacts.json', import.meta.url)), 'utf8')
)

export const DRAWIO_VERSION = pins.version

export const ARTIFACTS = pins.artifacts.map((artifact) => ({
  name: artifact.name,
  url: `${pins.baseUrl}${artifact.path}`,
  sha256: artifact.sha256
}))

/**
 * The pin file records what we reviewed; the digest is what proves we got it.
 *
 * A pinned URL is not a guarantee of pinned bytes, so every download is checked before it
 * reaches the build.
 */
export function verifyArtifact(buffer, expectedSha256) {
  const actual = createHash('sha256').update(buffer).digest('hex')

  if (actual !== expectedSha256) {
    throw new Error(`checksum mismatch: expected ${expectedSha256}, got ${actual}`)
  }
}

export async function fetchArtifacts(targetDir) {
  mkdirSync(targetDir, { recursive: true })

  for (const artifact of ARTIFACTS) {
    const response = await fetch(artifact.url)

    if (!response.ok) {
      throw new Error(`${artifact.name}: ${response.status} ${response.statusText}`)
    }

    const buffer = Buffer.from(await response.arrayBuffer())

    verifyArtifact(buffer, artifact.sha256)
    writeFileSync(`${targetDir}/${artifact.name}`, buffer)

    console.log(`${artifact.name} ${buffer.length} bytes verified`)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await fetchArtifacts(fileURLToPath(new URL('../vendor', import.meta.url)))
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — 5 new tests.

- [ ] **Step 6: Ignore the vendor directory**

Add to `.gitignore`:

```gitignore
vendor/
```

- [ ] **Step 7: Verify the fetch works end to end**

Run: `node build/fetch-drawio.mjs`
Expected: three `... bytes verified` lines and no throw.

- [ ] **Step 8: Commit**

```bash
git add build/drawio-artifacts.json build/fetch-drawio.mjs tests/fetch-drawio.test.mjs .gitignore
git commit -m "feat: pin and checksum-verify the diagrams.net artifacts"
```

---

### Task 4: Panel build

**Files:**

- Create: `build/build-panel.mjs`
- Modify: `package.json` (scripts)
- Test: `tests/build-panel.test.mjs`

**Interfaces:**

- Consumes: `encodePayload` from Task 2; `ARTIFACTS` from Task 3; `panel/template.html` from Task 5.
- Produces: `buildPanel({ templatePath, vendorDir }): string` returning the composed HTML, and `PANEL_ENTRY_MAX_BYTES = 10 * 1024 * 1024`. Writes `panel.html` when run directly.

Task 5 creates `panel/template.html`. Do Task 5 first if the template does not exist yet; the two are ordered this way so the build contract is settled before the template is written against it.

- [ ] **Step 1: Write the failing test**

`tests/build-panel.test.mjs`:

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { PANEL_ENTRY_MAX_BYTES, buildPanel } from '../build/build-panel.mjs'

const PANEL_PATH = fileURLToPath(new URL('../panel.html', import.meta.url))

test('states the host ceiling exactly', () => {
  assert.equal(PANEL_ENTRY_MAX_BYTES, 10 * 1024 * 1024)
})

test('the committed panel stays under the host ceiling with room to spare', () => {
  const bytes = Buffer.byteLength(readFileSync(PANEL_PATH))

  assert.ok(bytes < PANEL_ENTRY_MAX_BYTES, `panel.html is ${bytes} bytes, over the ceiling`)
  assert.ok(
    bytes < PANEL_ENTRY_MAX_BYTES * 0.75,
    `panel.html is ${bytes} bytes, past the 75% margin that leaves room for an upstream bump`
  )
})

test('the committed panel matches a fresh build', () => {
  assert.equal(readFileSync(PANEL_PATH, 'utf8'), buildPanel())
})

test('building twice produces identical bytes', () => {
  assert.equal(buildPanel(), buildPanel())
})

test('leaves no unfilled payload placeholder', () => {
  assert.doesNotMatch(buildPanel(), /__[A-Z_]+__/)
})

test('every embedded payload inflates back to the exact bytes that were fetched', () => {
  const html = readFileSync(PANEL_PATH, 'utf8')

  for (const artifact of ARTIFACTS) {
    const vendored = readFileSync(
      fileURLToPath(new URL(`../vendor/${artifact.name}`, import.meta.url))
    )
    const embedded = html.match(new RegExp(`'([A-Za-z0-9+/=]{100,})'`, 'g')) || []

    assert.ok(
      embedded.some((quoted) => decodePayload(quoted.slice(1, -1)).equals(vendored)),
      `no embedded payload matches ${artifact.name}`
    )
  }
})
```

The last test closes the gap the others leave: the size guard proves the file is small enough
and the reproducibility check proves the build is stable, but neither proves the bytes that
came out are the bytes that went in. Import `ARTIFACTS` from `../build/fetch-drawio.mjs` and
`decodePayload` from `../build/payload.mjs` alongside the existing imports.

The 75% margin is deliberate. A ceiling test that only checks `< 100%` passes right up to the release that breaks Orca.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '.../build/build-panel.mjs'`

- [ ] **Step 3: Write the implementation**

`build/build-panel.mjs`:

```js
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { ARTIFACTS } from './fetch-drawio.mjs'
import { encodePayload } from './payload.mjs'

/** The host streams the panel entry and throws past this. There is no way to raise it. */
export const PANEL_ENTRY_MAX_BYTES = 10 * 1024 * 1024

const resolve = (relative) => fileURLToPath(new URL(relative, import.meta.url))

const placeholderFor = (name) => `__PAYLOAD_${name.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}__`

export function buildPanel({
  templatePath = resolve('../panel/template.html'),
  vendorDir = resolve('../vendor')
} = {}) {
  let html = readFileSync(templatePath, 'utf8')

  for (const artifact of ARTIFACTS) {
    const placeholder = placeholderFor(artifact.name)

    if (!html.includes(placeholder)) {
      throw new Error(`template has no ${placeholder} placeholder for ${artifact.name}`)
    }

    html = html
      .split(placeholder)
      .join(encodePayload(readFileSync(`${vendorDir}/${artifact.name}`)))
  }

  const bytes = Buffer.byteLength(html)

  if (bytes > PANEL_ENTRY_MAX_BYTES) {
    throw new Error(`panel.html would be ${bytes} bytes, over the ${PANEL_ENTRY_MAX_BYTES} ceiling`)
  }

  return html
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const html = buildPanel()

  writeFileSync(resolve('../panel.html'), html)

  const bytes = Buffer.byteLength(html)

  console.log(
    `panel.html ${bytes} bytes (${((bytes / PANEL_ENTRY_MAX_BYTES) * 100).toFixed(1)}% of the ceiling)`
  )
}
```

- [ ] **Step 4: Add the build scripts**

In `package.json`, add to `scripts`:

```json
"fetch": "node build/fetch-drawio.mjs",
"build": "node build/fetch-drawio.mjs && node build/build-panel.mjs"
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm run build && npm test`
Expected: the build prints its size line, then PASS — 5 new tests.

- [ ] **Step 6: Commit**

```bash
git add build/build-panel.mjs tests/build-panel.test.mjs package.json panel.html
git commit -m "feat: generate the panel document from the template and pinned payloads"
```

---

### Task 5: Panel template and boot sequence

**Files:**

- Create: `panel/template.html`
- Delete: the hand-maintained body of `panel.html` — it becomes generated output
- Modify: `tests/panel-render.test.mjs`

**Interfaces:**

- Consumes: the placeholders `build-panel.mjs` fills — `__PAYLOAD_APP_MIN_JS__`, `__PAYLOAD_SHAPES_14_6_5_MIN_JS__`, `__PAYLOAD_GRAPHEDITOR_CSS__`.
- Produces: a panel that boots the editor, and the boot states the render tests assert on.

- [ ] **Step 1: Extend the render test harness for the boot states**

`tests/panel-render.test.mjs` already mounts the panel script under a DOM stub. Extend `mountPanel` so it also stubs what the boot path needs, then add:

```js
test('shows a loading state before the editor is inflated', async () => {
  const panel = mountPanel()

  assert.equal(panel.elements.status.textContent, 'Loading the editor…')
})

test('reports a clear message when DecompressionStream is missing', async () => {
  const panel = mountPanel({ decompressionStream: false })

  await panel.settled()

  assert.match(panel.elements.error.textContent, /cannot run the embedded editor/i)
  assert.equal(panel.elements.error.hidden, false)
})

test('reports a clear message when the payload fails to inflate', async () => {
  const panel = mountPanel({ payload: 'not-valid-base64-gzip' })

  await panel.settled()

  assert.match(panel.elements.error.textContent, /editor failed to load/i)
})

test('yields between boot phases so the host ping is not starved', async () => {
  const panel = mountPanel()

  assert.ok(panel.yieldsBeforeHeavyWork, 'the boot ran straight through without yielding')
})
```

The last test is the one that protects the five-second liveness rule, which no other test covers.

- [ ] **Step 2: Run the tests to verify the new ones fail**

Run: `npm test`
Expected: FAIL — the four new tests, on the missing boot behavior.

- [ ] **Step 3: Write the template**

`panel/template.html` keeps M1's bridge client verbatim — it is already tested and M3 needs it — and replaces M1's diagnostic card with the editor surface plus this boot sequence:

```html
<script>
  'use strict'
  ;(function () {
    var PAYLOADS = {
      app: '__PAYLOAD_APP_MIN_JS__',
      shapes: '__PAYLOAD_SHAPES_14_6_5_MIN_JS__',
      css: '__PAYLOAD_GRAPHEDITOR_CSS__'
    }

    function step(fn) {
      // Every phase yields first. The renderer suspends a panel that blocks for five
      // seconds, and parsing 9.6 MB of JavaScript is exactly that kind of work.
      return new Promise(function (resolve, reject) {
        setTimeout(function () {
          try {
            resolve(fn())
          } catch (error) {
            reject(error)
          }
        }, 0)
      })
    }

    function inflate(payload) {
      var binary = atob(payload)
      var bytes = new Uint8Array(binary.length)
      for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
      var stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
      return new Response(stream).text()
    }

    function injectScript(source) {
      var element = document.createElement('script')
      element.textContent = source
      document.body.appendChild(element)
    }

    function injectStyle(source) {
      var element = document.createElement('style')
      element.textContent = source
      document.head.appendChild(element)
    }

    function boot() {
      if (typeof DecompressionStream !== 'function') {
        return Promise.reject(new Error('This Orca build cannot run the embedded editor.'))
      }

      return step(function () {
        return inflate(PAYLOADS.css)
      })
        .then(function (css) {
          injectStyle(css)
          return step(function () {
            return inflate(PAYLOADS.app)
          })
        })
        .then(function (source) {
          return step(function () {
            configureOffline()
            injectScript(source)

            if (typeof window.Graph === 'undefined') {
              throw new Error('The editor failed to load.')
            }
          })
        })
        .then(function () {
          return step(function () {
            return inflate(PAYLOADS.shapes).then(injectScript)
          })
        })
        .then(function () {
          return step(mountEditor)
        })
    }
  })()
</script>
```

`configureOffline` and `mountEditor` are written in Task 6 against the findings from Task 1. Leave them as declared functions that throw `new Error('not implemented')` for now, so this task's tests exercise the boot skeleton and Task 6 fills the bodies.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run build && npm test`
Expected: PASS.

- [ ] **Step 5: Verify the generated panel is still self-contained**

Run: `npm test`
Expected: `tests/panel-csp.test.mjs` passes unchanged. If it fails on an external reference, the template introduced one — the whole approach depends on it not doing that.

- [ ] **Step 6: Commit**

```bash
git add panel/template.html panel.html tests/panel-render.test.mjs
git commit -m "feat: boot the embedded editor from compressed payloads"
```

---

### Task 6: Offline configuration and editor mount

**This task is parameterized by Task 1's findings.** Do not start it until `docs/architecture/drawio-runtime-loads.md` exists.

**Files:**

- Modify: `panel/template.html`
- Modify: `tests/panel-render.test.mjs`

**Interfaces:**

- Consumes: the findings document, and the boot skeleton from Task 5.
- Produces: `configureOffline()` and `mountEditor()` with real bodies.

- [ ] **Step 1: Write the failing test**

The acceptance criterion is observable and does not depend on knowing the configuration in advance:

```js
test('requests nothing over the network while booting', async () => {
  const panel = mountPanel()

  await panel.settled()

  assert.deepEqual(panel.networkAttempts, [])
})

test('sets the loader flags before the editor source runs', async () => {
  const panel = mountPanel()

  await panel.settled()

  assert.equal(panel.window.mxLoadResources, false)
  assert.equal(panel.window.mxLoadStylesheets, false)
})
```

Extend `mountPanel` to record `fetch` and `XMLHttpRequest.open` calls into `panel.networkAttempts`, mirroring the probe, and to expose the stub globals object as `panel.window` so the loader-flag test can read it.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL — `not implemented`.

- [ ] **Step 3: Write `configureOffline`**

The flags must be set on `window` **before** the editor source is injected, because the editor reads them as it initializes. Start from this body, which covers the loads that are certain:

```js
function configureOffline() {
  // Both flags exist upstream precisely to suppress the XHR loads that
  // `connect-src 'none'` forbids here.
  window.mxLoadResources = false
  window.mxLoadStylesheets = false

  // No path can resolve inside an opaque-origin srcdoc document, and every fetch is
  // blocked regardless. Empty bases keep the editor from constructing URLs it cannot use.
  window.mxBasePath = ''
  window.mxImageBasePath = ''

  window.urlParams = window.urlParams || {}
}
```

`mxForceIncludes` is the fifth lever confirmed present in `app.min.js`. Whether it needs setting, and whether `urlParams` needs specific entries, comes from the findings document: set what suppresses the loads it recorded, and nothing more. Each addition needs a recorded reason — a flag set on speculation is a flag nobody can safely remove later.

- [ ] **Step 4: Write `mountEditor`**

Construct the editor into its container using the globals the probe confirmed are defined.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm run build && npm test`
Expected: PASS, with an empty `networkAttempts`.

- [ ] **Step 6: Commit**

```bash
git add panel/template.html panel.html tests/panel-render.test.mjs
git commit -m "feat: configure diagrams.net for a network-free panel"
```

---

### Task 7: Licensing and documentation

**Files:**

- Modify: `THIRD_PARTY_NOTICES.md`, `docs/development/local-setup.md`, `README.md`, `docs/ROADMAP.md`, `CHANGELOG.md`

- [ ] **Step 1: Record the diagrams.net license**

Replace the M1 placeholder in `THIRD_PARTY_NOTICES.md` with the Apache 2.0 terms, the pinned version from `build/drawio-artifacts.json`, the upstream repository URL, and the SHA-256 of each embedded artifact. State explicitly that `stencils.min.js` and the icon sets are **not** included, and why: upstream restricts icon sets and stencil libraries beyond Apache 2.0.

- [ ] **Step 2: Document the build workflow**

Add a section to `docs/development/local-setup.md` covering `npm run fetch`, `npm run build`, that `panel.html` is generated and must never be hand-edited, and that `panel/template.html` is the file to change. Note that a contributor who edits `panel.html` directly will have it silently overwritten.

- [ ] **Step 3: Update the milestone status**

Update the M2 entry in `docs/ROADMAP.md` and the Project Status paragraph in `README.md`. Add the M2 entry to `CHANGELOG.md` under `[Unreleased]`.

- [ ] **Step 4: Verify formatting and tests**

Run: `npm run format:check && npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add THIRD_PARTY_NOTICES.md docs/development/local-setup.md README.md docs/ROADMAP.md CHANGELOG.md
git commit -m "docs: record the diagrams.net license and the panel build workflow"
```

---

### Task 8: End-to-end verification in Orca

**Files:**

- Modify: none, unless a defect is found.

Work through the checklist in order. If a step fails, fix the defect, add a regression test where one is possible, and restart from step 1.

- [ ] **Step 1: Confirm the automated checks pass from a clean state**

Run: `npm ci && npm run build && npm run format:check && npm test`
Expected: PASS, and `git status` clean — a build from pinned inputs must reproduce the committed `panel.html` exactly.

- [ ] **Step 2: Load the plugin**

Register the repository path in **Settings › Plugins › Development**, then **Review & enable**. The consent must still list exactly one capability. If it lists more, the manifest changed and should not have.

- [ ] **Step 3: Open the panel**

Open **Draw.io** from the right sidebar.
Expected: the editor renders. Not "could not be loaded", not "stopped responding and was suspended". The suspension message means a boot phase blocked past five seconds and the yielding is insufficient.

- [ ] **Step 4: Draw something**

Place a shape, connect two shapes, edit a label.
Expected: all work. A shape palette that opens empty means a load was blocked — capture it and return to Task 6.

- [ ] **Step 5: Confirm no CSP violation fires**

With the panel open, check the panel's console for `Refused to ...` messages.
Expected: none.

- [ ] **Step 6: Confirm theme integration**

Toggle Orca between light and dark.
Expected: the panel chrome follows. The editor's own canvas may not, and that is acceptable for M2 — note it for M3 rather than treating it as a defect.

- [ ] **Step 7: Record the result**

If every step passed, M2 is complete. If anything failed, list the defects with the step number that caught them, fix, and repeat from step 1.

---

## Acceptance criteria coverage

| Criterion                                      | Task                                 |
| ---------------------------------------------- | ------------------------------------ |
| Editor embedded in the panel                   | 4, 5, 6, verified in 8               |
| No network access at runtime                   | 5, 6, verified in 8                  |
| Stays under the 10 MB panel ceiling            | 4                                    |
| Build is reproducible                          | 2, 4                                 |
| Third-party bytes are checksum-verified        | 3                                    |
| Stencils excluded on size and licensing        | 3, 7                                 |
| Panel remains self-contained                   | 5, enforced by the existing CSP test |
| Liveness ping never starved                    | 5, verified in 8                     |
| Errors surface visibly, never a blank panel    | 5                                    |
| License recorded and attributed                | 7                                    |
| CSP technique validated before it is relied on | 1                                    |

## Risks this plan does not close

Task 1 may find that diagrams.net cannot be made fully offline within `pluginApi` 1 — that some subsystem needs a load no configuration suppresses. If so, the milestone reduces to whatever works without network access, which may be less than the full editor. That outcome is a finding, not a failure, and the viewer-only fallback in the spec remains available.
