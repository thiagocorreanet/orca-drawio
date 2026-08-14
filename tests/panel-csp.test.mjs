import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

// The host mounts the panel as the srcdoc of a sandboxed iframe under
// `default-src 'none'; connect-src 'none'; script-src 'unsafe-inline';
//  style-src 'unsafe-inline'; img-src data:; font-src data:`.
// Every assertion here encodes something that CSP blocks at runtime, usually silently.
//
// Both files are checked: `panel.html` is what Orca actually loads, but `panel/template.html`
// is what a contributor actually edits, and until Task 4 wires up the build, nothing else
// enforces these rules against it. Checking only the generated file would leave every rule
// here unenforced against the source contributors touch, and checking only the template would
// stop covering the shipped artifact the moment Task 4 regenerates `panel.html` from it.
const targets = [
  { label: 'panel.html', path: join(repoRoot, 'panel.html') },
  { label: 'panel/template.html', path: join(repoRoot, 'panel', 'template.html') }
]

for (const { label, path } of targets) {
  const panel = readFileSync(path, 'utf8')

  test(`[${label}] references no external or relative resources`, () => {
    assert.doesNotMatch(panel, /\ssrc\s*=/i)
    assert.doesNotMatch(panel, /\shref\s*=/i)
    assert.doesNotMatch(panel, /<link\b/i)
  })

  test(`[${label}] embeds no content the sandbox blocks`, () => {
    assert.doesNotMatch(panel, /<iframe\b/i)
    assert.doesNotMatch(panel, /<form\b/i)
    assert.doesNotMatch(panel, /<object\b/i)
    assert.doesNotMatch(panel, /<embed\b/i)
  })

  test(`[${label}] makes no network calls`, () => {
    assert.doesNotMatch(panel, /\bfetch\s*\(/)
    assert.doesNotMatch(panel, /XMLHttpRequest/)
    assert.doesNotMatch(panel, /new\s+WebSocket/)
    assert.doesNotMatch(panel, /new\s+EventSource/)
  })

  test(`[${label}] does not open a document or browsing context of its own`, () => {
    assert.doesNotMatch(panel, /<!doctype/i)
    assert.doesNotMatch(panel, /<html\b/i)
    assert.doesNotMatch(panel, /<head\b/i)
  })

  test(`[${label}] leaves the ping responder to the host shell`, () => {
    assert.doesNotMatch(panel, /orca-panel-pong/)
  })

  test(`[${label}] speaks the panel bridge protocol`, () => {
    assert.match(panel, /orca-panel-action/)
    assert.match(panel, /orca-panel-action-result/)
  })

  // workspace.readContext is the only granted capability, but asserting its presence only
  // ever proved something about whoever happens to call it today — it broke the moment the M1
  // diagnostic UI that called it was retired, even though nothing about the granted capability
  // changed. The actual guarantee this is protecting is that the panel never requests a host
  // action beyond what's granted, which is an absence check and holds regardless of whether
  // the panel currently calls the one action it is allowed to.
  test(`[${label}] requests no host action beyond the granted capability`, () => {
    assert.doesNotMatch(panel, /terminal\.sendText/)
    assert.doesNotMatch(panel, /notifications\.show/)
    assert.doesNotMatch(panel, /storage\./)
    assert.doesNotMatch(panel, /secrets\./)
    assert.doesNotMatch(panel, /settings\./)
    assert.doesNotMatch(panel, /events\.subscribe/)
  })

  test(`[${label}] takes every color from the host design tokens`, () => {
    assert.match(panel, /var\(--background\)/)
    assert.match(panel, /var\(--foreground\)/)
    assert.doesNotMatch(panel, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(panel, /\brgba?\(/)
    assert.doesNotMatch(panel, /\bhsla?\(/)
    assert.doesNotMatch(panel, /url\(/i)
  })

  test(`[${label}] renders host values as text rather than markup`, () => {
    assert.doesNotMatch(panel, /innerHTML/)
    assert.doesNotMatch(panel, /insertAdjacentHTML/)
    assert.match(panel, /textContent/)
  })
}
