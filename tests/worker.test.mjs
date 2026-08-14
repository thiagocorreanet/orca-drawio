import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import activate, { deactivate } from '../main.mjs'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(repoRoot, 'orca-plugin.json'), 'utf8'))

function createHarness(options = {}) {
  const hostCall = options.hostCall
  const grantedCapabilities =
    'grantedCapabilities' in options ? options.grantedCapabilities : ['workspace:read']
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
    id: manifest.id,
    publisher: manifest.publisher,
    version: manifest.version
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
