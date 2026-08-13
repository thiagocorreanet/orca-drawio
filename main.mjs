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
    ctx.log(
      `activating ${PLUGIN.publisher}.${PLUGIN.id} v${PLUGIN.version} (pluginApi ${PLUGIN_API})`
    )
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
