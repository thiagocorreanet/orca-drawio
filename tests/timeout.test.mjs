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
