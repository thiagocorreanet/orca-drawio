import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

/**
 * Executes the panel's inline script against a minimal DOM.
 *
 * The panel is a self-contained document mounted as the `srcDoc` of a sandboxed iframe, so
 * there is no module to import and nothing to mount in a real browser here. Extracting the
 * script and running it under a stub is the only way to exercise its rendering without
 * adding a dependency, which the project forbids.
 *
 * The stub implements just enough of the DOM for the panel: element lookup, element
 * creation, text content, `hidden`, and the message listener plumbing the bridge uses.
 */

const PANEL_PATH = fileURLToPath(new URL('../panel.html', import.meta.url))
const ACTION_RESULT = 'orca-panel-action-result'

function createElement(tagName) {
  const node = {
    tagName,
    childNodes: [],
    listeners: {},
    hidden: false,
    disabled: false,
    ownText: '',
    appendChild(child) {
      node.childNodes.push(child)
      return child
    },
    addEventListener(type, handler) {
      node.listeners[type] = node.listeners[type] || []
      node.listeners[type].push(handler)
    },
    dispatch(type) {
      for (const handler of node.listeners[type] || []) handler({})
    }
  }

  Object.defineProperty(node, 'textContent', {
    get() {
      if (node.childNodes.length === 0) return node.ownText
      return node.childNodes.map((child) => child.textContent).join('')
    },
    set(value) {
      node.ownText = String(value)
      node.childNodes = []
    }
  })

  return node
}

function mountPanel() {
  const source = readFileSync(PANEL_PATH, 'utf8')
  const script = source.match(/<script>([\s\S]*?)<\/script>/)

  assert.ok(script, 'panel.html must carry exactly one inline script')

  const elements = {
    'read-context': createElement('button'),
    result: createElement('section'),
    error: createElement('section'),
    status: createElement('p')
  }

  // Both cards carry the `hidden` attribute in the markup.
  elements.result.hidden = true
  elements.error.hidden = true
  elements.status.textContent = 'Panel loaded.'

  const sent = []
  const messageListeners = []

  const window = {
    parent: {
      postMessage(message) {
        sent.push(message)
      }
    },
    addEventListener(type, handler) {
      if (type === 'message') messageListeners.push(handler)
    },
    removeEventListener(type, handler) {
      const index = messageListeners.indexOf(handler)
      if (index >= 0) messageListeners.splice(index, 1)
    }
  }

  const document = {
    getElementById: (id) => elements[id] || null,
    createElement
  }

  vm.runInNewContext(script[1], { window, document, setTimeout, clearTimeout })

  const flush = () => new Promise((resolve) => setImmediate(resolve))

  return {
    elements,
    sent,
    listenerCount: () => messageListeners.length,
    click: async () => {
      elements['read-context'].dispatch('click')
      await flush()
    },
    reply: async (payload) => {
      const request = sent[sent.length - 1]
      const message = { source: window.parent, data: { ...payload, requestId: request.requestId } }

      for (const handler of [...messageListeners]) handler(message)
      await flush()
    }
  }
}

test('asks the host for the workspace context when the button is clicked', async () => {
  const panel = mountPanel()

  await panel.click()

  assert.equal(panel.sent.length, 1)
  assert.equal(panel.sent[0].action, 'workspace.readContext')
  assert.equal(panel.elements['read-context'].disabled, true)
  assert.equal(panel.elements.status.textContent, 'Reading workspace context…')

  // Settle the request so its 5s timeout does not outlive the test.
  await panel.reply({ type: ACTION_RESULT, ok: true, value: null })
})

test('renders the workspace, branch, and terminal count the host reports', async () => {
  const panel = mountPanel()

  await panel.click()
  await panel.reply({
    type: ACTION_RESULT,
    ok: true,
    value: {
      branch: 'refs/heads/main',
      displayName: 'main',
      terminals: [{ id: 'a' }, { id: 'b' }]
    }
  })

  const rendered = panel.elements.result.textContent

  assert.match(rendered, /Workspace/)
  assert.match(rendered, /main/)
  assert.match(rendered, /refs\/heads\/main/)
  assert.match(rendered, /Terminals2/)
  assert.equal(panel.elements.result.hidden, false)
  assert.equal(panel.elements.error.hidden, true)
})

test('reports no workspace instead of failing when the host answers null', async () => {
  const panel = mountPanel()

  await panel.click()
  await panel.reply({ type: ACTION_RESULT, ok: true, value: null })

  assert.equal(
    panel.elements.result.textContent,
    'No workspace context is available. Focus a worktree and try again.'
  )
  assert.equal(panel.elements.result.hidden, false)
  assert.equal(panel.elements.error.hidden, true)
})

test('stays usable after the host reports no workspace', async () => {
  const panel = mountPanel()

  await panel.click()
  await panel.reply({ type: ACTION_RESULT, ok: true, value: null })

  assert.equal(panel.elements['read-context'].disabled, false)
  assert.equal(panel.elements.status.textContent, 'Panel loaded.')
  assert.equal(panel.listenerCount(), 0)

  await panel.click()

  assert.equal(panel.sent.length, 2)
  assert.notEqual(panel.sent[0].requestId, panel.sent[1].requestId)

  // Settle the second request so its 5s timeout does not outlive the test.
  await panel.reply({ type: ACTION_RESULT, ok: true, value: null })
})

test('shows the error and re-enables the button when the host call fails', async () => {
  const panel = mountPanel()

  await panel.click()
  await panel.reply({
    type: ACTION_RESULT,
    ok: false,
    errorCode: 'capability-denied',
    error: 'workspace:read was not granted'
  })

  assert.match(panel.elements.error.textContent, /capability-denied/)
  assert.match(panel.elements.error.textContent, /workspace:read was not granted/)
  assert.equal(panel.elements.error.hidden, false)
  assert.equal(panel.elements.result.hidden, true)
  assert.equal(panel.elements['read-context'].disabled, false)
})

test('ignores replies that do not correlate to the pending request', async () => {
  const panel = mountPanel()

  await panel.click()
  await panel.reply({ type: 'unrelated-message', ok: true, value: null })

  assert.equal(panel.elements.result.hidden, true)
  assert.equal(panel.elements['read-context'].disabled, true)

  // Settle the still-pending request so its 5s timeout does not outlive the test.
  await panel.reply({ type: ACTION_RESULT, ok: true, value: null })

  assert.equal(panel.elements['read-context'].disabled, false)
})
