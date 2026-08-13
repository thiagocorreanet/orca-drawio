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
