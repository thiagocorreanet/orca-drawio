import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(repoRoot, 'orca-plugin.json'), 'utf8'))

// These mirror the rules Orca enforces on orca-plugin.json for pluginApi 1.
const PLUGIN_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const COMMAND_ID_RE = /^[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$/
const ENGINE_RANGE_RE = /^>=\d+\.\d+\.\d+$/
// Orca's own regex, from plugin-manifest.js:26 in the installed application bundle.
const SEMVER_RE =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/
const CAPABILITY_KINDS = [
  'workspace:read',
  'terminal:send',
  'notifications:show',
  'storage',
  'secrets',
  'events:subscribe',
  'settings:own'
]
const CONTRIBUTION_KEYS = [
  'panels',
  'commands',
  'events',
  'languagePacks',
  'keybindings',
  'vmRecipes',
  'agents'
]
// Orca's closed panel-icon map, from resolvePluginPanelIcon in
// out/renderer/assets/App-DvlF3syZ.js in the installed application bundle. The renderer
// does not resolve icons against the full Lucide set — an icon outside this list, however
// valid a Lucide name it is, silently falls back to a generic plug icon instead of failing
// validation. Keys are already normalized: lowercase with dashes stripped.
const PLUGIN_PANEL_ICONS = [
  'activity',
  'barchart3',
  'bell',
  'blocks',
  'book',
  'bot',
  'bug',
  'calendar',
  'cloud',
  'code',
  'database',
  'filetext',
  'flag',
  'folder',
  'gauge',
  'globe',
  'hammer',
  'layers',
  'lightbulb',
  'package',
  'plug',
  'puzzle',
  'rocket',
  'star',
  'terminal',
  'wrench',
  'zap'
]

test('declares the manifest and plugin API versions Orca expects', () => {
  assert.equal(manifest.manifestVersion, 1)
  assert.equal(manifest.pluginApi, 1)
})

test('uses a kebab-case identity', () => {
  assert.match(manifest.id, PLUGIN_ID_RE)
  assert.match(manifest.publisher, PLUGIN_ID_RE)
  assert.ok(manifest.id.length <= 64)
  assert.ok(manifest.publisher.length <= 64)
  assert.equal(manifest.id, 'orca-drawio')
  assert.equal(manifest.publisher, 'thiagocorreanet')
})

test('declares a semver version', () => {
  assert.match(manifest.version, SEMVER_RE)
})

test('declares an engines range Orca can parse', () => {
  // Orca supports only the ">=x.y.z" grammar. Caret and range syntax are rejected.
  assert.match(manifest.engines.orca, ENGINE_RANGE_RE)
})

test('requests only the workspace:read capability', () => {
  assert.deepEqual(manifest.capabilities, [{ kind: 'workspace:read' }])

  for (const capability of manifest.capabilities) {
    assert.ok(CAPABILITY_KINDS.includes(capability.kind), `unknown capability: ${capability.kind}`)
  }
})

test('contributes no unknown keys', () => {
  for (const key of Object.keys(manifest.contributes)) {
    assert.ok(CONTRIBUTION_KEYS.includes(key), `unknown contribution key: ${key}`)
  }
})

test('contributes a panel whose entry file exists', () => {
  assert.equal(manifest.contributes.panels.length, 1)

  const [panel] = manifest.contributes.panels
  assert.match(panel.id, PLUGIN_ID_RE)
  assert.ok(panel.title.length > 0)
  assert.ok(panel.icon.length > 0)
  assert.ok(existsSync(join(repoRoot, panel.entry)), `missing panel entry: ${panel.entry}`)
})

test('declares a panel icon Orca actually resolves', () => {
  const [panel] = manifest.contributes.panels
  // Same normalization Orca's renderer applies before the lookup.
  const normalized = panel.icon.replaceAll('-', '').toLowerCase()

  assert.ok(
    PLUGIN_PANEL_ICONS.includes(normalized),
    `icon "${panel.icon}" is not one of Orca's 27 known panel icons and would silently ` +
      'fall back to the generic plug icon'
  )
})

test('contributes the diagnostic command as a worker command', () => {
  assert.equal(manifest.contributes.commands.length, 1)

  const [command] = manifest.contributes.commands
  assert.equal(command.id, 'drawio-ping')
  assert.match(command.id, COMMAND_ID_RE)
  assert.ok(['global', 'worktree'].includes(command.context))
  // No `action` means the command is handled by the worker rather than aliasing a
  // built-in host action.
  assert.equal(command.action, undefined)
})

test('declares a worker entry, which a worker command makes mandatory', () => {
  const hasWorkerCommand = manifest.contributes.commands.some(
    (command) => command.action === undefined
  )

  assert.ok(hasWorkerCommand)
  assert.ok(manifest.main, 'main is required when a worker command is contributed')
  assert.ok(existsSync(join(repoRoot, manifest.main)), `missing worker entry: ${manifest.main}`)
})

test('subscribes to no events, which would require events:subscribe', () => {
  assert.equal(manifest.contributes.events, undefined)
})
