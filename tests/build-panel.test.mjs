import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { PANEL_ENTRY_MAX_BYTES, buildPanel } from '../build/build-panel.mjs'
import { ARTIFACTS } from '../build/fetch-drawio.mjs'
import { decodePayload } from '../build/payload.mjs'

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
