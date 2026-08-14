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

test('normalizes the gzip OS byte so builds match across platforms', () => {
  const encoded = encodePayload(Buffer.from('test data'))
  const gzipped = Buffer.from(encoded, 'base64')

  assert.equal(gzipped[9], 0xff)
})
