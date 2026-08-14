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
})

// workspace.readContext is the only granted capability, but asserting its presence only ever
// proved something about whoever happens to call it today — it broke the moment the M1
// diagnostic UI that called it was retired, even though nothing about the granted capability
// changed. The actual guarantee this is protecting is that the panel never requests a host
// action beyond what's granted, which is an absence check and holds regardless of whether the
// panel currently calls the one action it is allowed to.
test('requests no host action beyond the granted capability', () => {
  assert.doesNotMatch(panel, /terminal\.sendText/)
  assert.doesNotMatch(panel, /notifications\.show/)
  assert.doesNotMatch(panel, /storage\./)
  assert.doesNotMatch(panel, /secrets\./)
  assert.doesNotMatch(panel, /settings\./)
  assert.doesNotMatch(panel, /events\.subscribe/)
})

test('takes every color from the host design tokens', () => {
  assert.match(panel, /var\(--background\)/)
  assert.match(panel, /var\(--foreground\)/)
  assert.doesNotMatch(panel, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(panel, /\brgba?\(/)
  assert.doesNotMatch(panel, /\bhsla?\(/)
  assert.doesNotMatch(panel, /url\(/i)
})

test('renders host values as text rather than markup', () => {
  assert.doesNotMatch(panel, /innerHTML/)
  assert.doesNotMatch(panel, /insertAdjacentHTML/)
  assert.match(panel, /textContent/)
})
