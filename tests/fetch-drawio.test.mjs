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
