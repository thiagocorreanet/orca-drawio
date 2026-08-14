import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

import { encodePayload } from '../build/payload.mjs'

/**
 * Executes the panel's inline scripts against a minimal DOM.
 *
 * The panel is a self-contained document mounted as the `srcDoc` of a sandboxed iframe, so
 * there is no module to import and nothing to mount in a real browser here. Extracting the
 * scripts and running them under a stub is the only way to exercise rendering without adding
 * a dependency, which the project forbids.
 *
 * The stub implements just enough of the DOM for the panel: element lookup, element creation
 * (including running an injected `<script>`'s text when it is appended, mirroring what a real
 * browser does), text content, `hidden`, and the message listener plumbing the bridge uses. It
 * also stubs `atob`, `Response`, and `DecompressionStream` with the real Node implementations
 * so the boot sequence's inflate path is genuinely exercised, never faked.
 */

const DEFAULT_TEMPLATE_PATH = fileURLToPath(new URL('../panel/template.html', import.meta.url))
const ACTION_RESULT = 'orca-panel-action-result'

// The three placeholders `build-panel.mjs` fills. Kept in sync with the names documented in
// task-5-brief.md; a real build derives them from `ARTIFACTS`, but that module is Task 4's
// and does not exist yet, so the strings are asserted against directly here.
const PLACEHOLDERS = {
  css: '__PAYLOAD_GRAPHEDITOR_CSS__',
  app: '__PAYLOAD_APP_MIN_JS__',
  shapes: '__PAYLOAD_SHAPES_14_6_5_MIN_JS__'
}

// Tiny stand-ins for the real artifacts. A unit test must never inflate the real 9.6 MB
// editor; encoding these through the same `encodePayload` the build uses proves the panel's
// inflate path end to end without paying that cost. The app fixture defines `window.Graph`
// so the default (no-override) boot path can run past the "editor failed to load" check.
const DEFAULT_SOURCES = {
  css: '/* fixture stylesheet */',
  app: 'window.Graph = function Graph() {}',
  shapes: '/* fixture shapes */'
}

function createElement(tagName, context) {
  const node = {
    tagName,
    childNodes: [],
    listeners: {},
    hidden: false,
    ownText: '',
    appendChild(child) {
      node.childNodes.push(child)
      // Mirrors browser behavior: inserting a `<script>` element runs its text.
      if (String(child.tagName).toLowerCase() === 'script') {
        vm.runInContext(child.ownText, context)
      }
      return child
    },
    addEventListener(type, handler) {
      node.listeners[type] = node.listeners[type] || []
      node.listeners[type].push(handler)
    },
    removeEventListener(type, handler) {
      const list = node.listeners[type] || []
      const index = list.indexOf(handler)
      if (index >= 0) list.splice(index, 1)
    }
  }

  Object.defineProperty(node, 'textContent', {
    get() {
      if (node.childNodes.length === 0) return node.ownText
      return node.childNodes.map((child) => child.textContent || '').join('')
    },
    set(value) {
      node.ownText = String(value)
      node.childNodes = []
    }
  })

  return node
}

// `configureOffline` runs before the "does the injected script define window.Graph?" check,
// and is still Task 6's stub, so it throws unconditionally and would shadow that check in
// every test. This neutralizes it in a copy of the template's source so a test can reach the
// check on its own merits, without touching the shipped template (which must keep throwing).
//
// Extracted by counting braces from the function's own opening brace, not by matching to the
// first `}`: Task 6 gives configureOffline a real body with nested blocks and object literals
// (per its plan, at minimum an `if` around a fifth loader flag), and a non-greedy
// first-`}` match would truncate mid-function the moment that lands. This does not parse
// strings, comments, or regex literals inside the body — brace counting alone is enough for
// what Task 6's plan describes, and is a strict improvement over matching the first `}`.
function withNoopConfigureOffline(source) {
  const marker = 'function configureOffline() {'
  const start = source.indexOf(marker)
  assert.ok(start >= 0, 'expected to find configureOffline() to neutralize')

  const openBrace = start + marker.length - 1
  let depth = 0
  let end = -1

  for (let i = openBrace; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    else if (source[i] === '}') {
      depth -= 1
      if (depth === 0) {
        end = i
        break
      }
    }
  }

  assert.ok(end >= 0, 'expected configureOffline() to have a matching closing brace')

  return source.slice(0, start) + 'function configureOffline() {}' + source.slice(end + 1)
}

function mountPanel(options = {}) {
  const { html, payload, sources = {}, decompressionStream = true } = options

  let source = html ?? readFileSync(DEFAULT_TEMPLATE_PATH, 'utf8')

  // The stub `elements` table below is fabricated, not parsed from `source` — nothing else
  // ties it to the template's actual markup. Without this, the loading-copy and hidden-by-
  // default facts the tests assert on would only ever be checking the harness's own fixture,
  // never the document it claims to describe.
  assert.match(
    source,
    /<p[^>]*\bid="status"[^>]*>Loading the editor…<\/p>/,
    'template must render the loading copy in the #status element before boot starts'
  )
  assert.match(
    source,
    /<section[^>]*\bid="error"[^>]*\bhidden\b[^>]*><\/section>/,
    'template must render the #error section hidden by default'
  )

  for (const [key, placeholder] of Object.entries(PLACEHOLDERS)) {
    assert.ok(source.includes(placeholder), `fixture is missing the ${placeholder} placeholder`)
    const value =
      payload !== undefined
        ? payload
        : encodePayload(Buffer.from(sources[key] ?? DEFAULT_SOURCES[key], 'utf8'))
    source = source.split(placeholder).join(value)
  }

  const scripts = [...source.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1])
  assert.ok(scripts.length > 0, 'template must carry at least one inline script')

  // These mirror the facts just verified against the real markup above — the stub still has
  // to seed *some* initial DOM state for the boot script to read and overwrite, but now that
  // state is provably a match for the document, not an independent assumption.
  const elements = {
    status: createElement('p'),
    error: createElement('section')
  }
  elements.error.hidden = true
  elements.status.textContent = 'Loading the editor…'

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

  // Tracks every timer the panel schedules so the harness can tell whether the boot yielded
  // (registered a timer) before doing any decoding work, and so `settled()` can wait out the
  // whole chain without needing the panel to expose an internal promise for tests to grab.
  // `timeoutCallCount` additionally counts every call across the whole run (not just whether
  // one is outstanding at a given moment), which is what distinguishes real per-phase
  // yielding from a single yield at the head of the chain.
  const timerHandles = new Set()
  let heavyWorkCalled = false
  let timeoutCallCount = 0

  function trackedSetTimeout(fn, ms) {
    timeoutCallCount += 1
    const handle = setTimeout(() => {
      timerHandles.delete(handle)
      fn()
    }, ms)
    timerHandles.add(handle)
    return handle
  }

  function trackedClearTimeout(handle) {
    timerHandles.delete(handle)
    clearTimeout(handle)
  }

  function trackedAtob(value) {
    heavyWorkCalled = true
    return atob(value)
  }

  const document = {
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => createElement(tag, context)
  }

  const sandbox = {
    window,
    document,
    setTimeout: trackedSetTimeout,
    clearTimeout: trackedClearTimeout,
    atob: trackedAtob,
    Response
  }

  if (decompressionStream) {
    sandbox.DecompressionStream = DecompressionStream
  }

  const context = vm.createContext(sandbox)

  document.body = createElement('body', context)
  document.head = createElement('head', context)

  for (const script of scripts) {
    vm.runInContext(script, context)
  }

  // Computed once, synchronously, right after the scripts finish running: a timer got
  // scheduled (the boot yielded) and no decoding work has started yet.
  const yieldsBeforeHeavyWork = timerHandles.size > 0 && !heavyWorkCalled

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

  // Waits for the boot chain to reach a terminal, observable state. This deliberately does
  // not infer completion from the tracked timers going quiet: `inflate()` reads a real
  // DecompressionStream, whose internal stream pulls resolve purely through microtasks with
  // no timer of their own, so there can be a real gap between one step's timer clearing and
  // the next step's timer being scheduled. Polling the DOM outcome the boot itself produces —
  // the error card becoming visible, or the ready status landing — has no such gap.
  async function settled() {
    for (let i = 0; i < 200; i += 1) {
      if (elements.error.hidden === false || elements.status.textContent === 'Editor ready.') {
        return
      }
      await flush()
    }
  }

  return {
    elements,
    window,
    sent,
    yieldsBeforeHeavyWork,
    settled,
    get timeoutCallCount() {
      return timeoutCallCount
    },
    listenerCount: () => messageListeners.length,
    reply: async (payload, { requestId } = {}) => {
      const targetId = requestId ?? sent[sent.length - 1].requestId
      const message = { source: window.parent, data: { ...payload, requestId: targetId } }

      for (const handler of [...messageListeners]) handler(message)
      await flush()
    }
  }
}

test('withNoopConfigureOffline neutralizes a body containing nested braces', () => {
  // Simulates the shape Task 6's real configureOffline will have — nested blocks and object
  // literals, not a single bare throw. A non-greedy match to the FIRST `}` (the bug this
  // extraction replaces) stops at the object literal's closing brace, well short of the
  // function's own, and truncates the template mid-function.
  const nestedBody =
    'function configureOffline() {\n' +
    '        window.mxLoadResources = false\n' +
    '        if (window.location) {\n' +
    "          window.urlParams = { foo: 'bar' }\n" +
    '        }\n' +
    '      }'

  const original = readFileSync(DEFAULT_TEMPLATE_PATH, 'utf8')
  const source = original.replace(
    "function configureOffline() {\n        throw new Error('not implemented')\n      }",
    nestedBody
  )
  assert.notEqual(source, original, 'expected to install the nested-brace fixture body')

  const patched = withNoopConfigureOffline(source)

  assert.match(patched, /function configureOffline\(\) \{\}/)

  // A non-greedy first-`}` match truncates mid-function, leaving the nested `if` block's and
  // the function's own closing braces orphaned right after the replacement — which is not a
  // string-content difference a substring check reliably catches (the swallowed portion still
  // contains "mxLoadResources" either way), but it is a SyntaxError the moment the resulting
  // script actually runs. Compiling every extracted <script> catches exactly that.
  const scripts = [...patched.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1])
  assert.ok(scripts.length >= 2, 'expected both inline scripts to still be present')

  for (const script of scripts) {
    assert.doesNotThrow(() => new Function(script), 'patched script must remain valid JavaScript')
  }
})

test('shows a loading state before the editor is inflated', async () => {
  const panel = mountPanel()

  assert.equal(panel.elements.status.textContent, 'Loading the editor…')
})

test('reports a clear message when DecompressionStream is missing', async () => {
  const panel = mountPanel({ decompressionStream: false })

  await panel.settled()

  assert.match(panel.elements.error.textContent, /cannot run the embedded editor/i)
  assert.equal(panel.elements.error.hidden, false)
})

// Per the design spec's error table, only two failures get a fixed, generic message: a
// missing DecompressionStream (covered above) and "the injected script defined no editor
// globals" (covered below). Every other failure — an inflate exception, a mount exception —
// keeps its own message, because that message is the only debugging signal a contributor has
// for a panel that failed to load.

test('surfaces the underlying error when the payload fails to inflate', async () => {
  const panel = mountPanel({ payload: 'not-valid-base64-gzip' })

  await panel.settled()

  // atob() rejects this input with a DOMException named InvalidCharacterError; its own
  // message ("Invalid character") is what must reach the error card, not a generic string.
  assert.match(panel.elements.error.textContent, /invalid character/i)
  assert.equal(panel.elements.error.hidden, false)
})

test('shows the fixed message when the injected script defines no editor globals', async () => {
  const html = withNoopConfigureOffline(readFileSync(DEFAULT_TEMPLATE_PATH, 'utf8'))
  const panel = mountPanel({ html, sources: { app: '/* does not define window.Graph */' } })

  await panel.settled()

  assert.equal(panel.elements.error.textContent, 'The editor failed to load.')
  assert.equal(panel.elements.error.hidden, false)
})

test('surfaces the underlying error when mounting throws', async () => {
  // With configureOffline neutralized and the default app fixture (which does define
  // window.Graph), the chain reaches the real, still-unimplemented mountEditor() — Task 6's
  // stub — and its own message ("not implemented") must reach the error card unchanged.
  const html = withNoopConfigureOffline(readFileSync(DEFAULT_TEMPLATE_PATH, 'utf8'))
  const panel = mountPanel({ html })

  await panel.settled()

  assert.equal(panel.elements.error.textContent, 'not implemented')
  assert.equal(panel.elements.error.hidden, false)
})

test('yields between boot phases so the host ping is not starved', async () => {
  const panel = mountPanel()

  assert.ok(panel.yieldsBeforeHeavyWork, 'the boot ran straight through without yielding')
})

test('yields on every phase of the boot chain, not only the first', async () => {
  // `yieldsBeforeHeavyWork` above only ever observes the FIRST step() call, so it cannot tell
  // a real per-phase yield apart from a single yield at the head of the chain followed by
  // every later phase running synchronously — which is exactly the phase 3 script injection
  // (parsing what will be 9.6 MB of JavaScript) most needs protecting against. Running the
  // chain to completion and counting every setTimeout call closes that gap: the chain is five
  // step() phases (css, app, configureOffline+inject+check, shapes, mountEditor), so anything
  // less than 5 means at least one phase ran without yielding.
  const html = withNoopConfigureOffline(readFileSync(DEFAULT_TEMPLATE_PATH, 'utf8'))
  const panel = mountPanel({ html })

  await panel.settled()

  assert.ok(
    panel.timeoutCallCount >= 5,
    `expected at least 5 yields across the boot chain, saw ${panel.timeoutCallCount}`
  )
})

test('never lets a failure inside the error handler escape as an unhandled rejection', async () => {
  // The design spec requires the panel to never let an error escape into the host. Breaking
  // showError itself (by making the status element's `hidden` setter throw, which is the
  // first thing showError touches) proves the terminal `.catch` on the boot chain, not just
  // the ordinary showError(error) path already covered by every other error-state test above.
  const panel = mountPanel({ decompressionStream: false })

  Object.defineProperty(panel.elements.status, 'hidden', {
    get: () => false,
    set: () => {
      throw new Error('simulated DOM failure inside the error handler')
    }
  })

  const rejections = []
  const onUnhandledRejection = (reason) => rejections.push(reason)
  process.on('unhandledRejection', onUnhandledRejection)

  try {
    // No settled(): the terminal .catch is only reachable if showError throws, which leaves
    // the error card exactly as it started (hidden), so settled()'s DOM-based wait would spin
    // for its full budget. A fixed real-time wait is enough for a rejection to surface if the
    // boot chain were going to let one escape.
    await new Promise((resolve) => setTimeout(resolve, 20))
  } finally {
    process.off('unhandledRejection', onUnhandledRejection)
  }

  assert.deepEqual(rejections, [])
})

// The M1 diagnostic card (workspace/branch/terminal rows, the "Read workspace context"
// button) is retired along with its DOM in this milestone — the template renders the editor
// surface instead. `callHost` itself is kept verbatim because M3 needs it, and stays exposed
// on `window` so both this milestone's tests and a future milestone's code can reach it
// without a button to click. These tests exercise the bridge protocol directly through that
// entry point: request/reply correlation by `requestId`, the error path, and that the
// message listener is removed on every exit path (resolve, reject, and timeout).

test('sends a correlated request to the host', async () => {
  const panel = mountPanel()

  const promise = panel.window.callHost('workspace.readContext', undefined, 5000)

  assert.equal(panel.sent.length, 1)
  assert.equal(panel.sent[0].action, 'workspace.readContext')
  assert.equal(typeof panel.sent[0].requestId, 'string')

  // Settle the request so its timer does not outlive the test.
  await panel.reply({ type: ACTION_RESULT, ok: true, value: null })
  await promise
})

test('assigns a distinct requestId to each request', async () => {
  const panel = mountPanel()

  const first = panel.window.callHost('workspace.readContext', undefined, 5000)
  const second = panel.window.callHost('workspace.readContext', undefined, 5000)

  assert.equal(panel.sent.length, 2)
  assert.notEqual(panel.sent[0].requestId, panel.sent[1].requestId)

  await panel.reply(
    { type: ACTION_RESULT, ok: true, value: null },
    { requestId: panel.sent[0].requestId }
  )
  await panel.reply(
    { type: ACTION_RESULT, ok: true, value: null },
    { requestId: panel.sent[1].requestId }
  )
  await Promise.all([first, second])
})

test('resolves with the reply value on a correlated success reply', async () => {
  const panel = mountPanel()

  const promise = panel.window.callHost('workspace.readContext', undefined, 5000)

  await panel.reply({ type: ACTION_RESULT, ok: true, value: { branch: 'main' } })

  assert.deepEqual(await promise, { branch: 'main' })
  assert.equal(panel.listenerCount(), 0)
})

test('rejects with the host error code and message composed together', async () => {
  const panel = mountPanel()

  const promise = panel.window.callHost('workspace.readContext', undefined, 5000)
  // Attach the rejection handler before triggering it, or Node flags the interim window as
  // an unhandled rejection. Asserting the exact composed string — not just a substring match
  // on the code — means dropping either the code or the detail changes the message and fails
  // this test, rather than one half silently going uncovered.
  const assertion = assert.rejects(promise, (error) => {
    assert.equal(error.message, 'capability-denied: workspace:read was not granted')
    return true
  })

  await panel.reply({
    type: ACTION_RESULT,
    ok: false,
    errorCode: 'capability-denied',
    error: 'workspace:read was not granted'
  })

  await assertion
  assert.equal(panel.listenerCount(), 0)
})

test('ignores replies that do not correlate to the pending request', async () => {
  const panel = mountPanel()

  const promise = panel.window.callHost('workspace.readContext', undefined, 5000)

  await panel.reply({ type: 'unrelated-message', ok: true, value: null })

  assert.equal(
    panel.listenerCount(),
    1,
    'the listener must stay registered for the pending request'
  )

  await panel.reply({ type: ACTION_RESULT, ok: true, value: null })

  assert.equal(await promise, null)
  assert.equal(panel.listenerCount(), 0)
})

test('ignores a reply whose requestId does not match the pending request', async () => {
  // The test above discriminates on `data.type`; this one discriminates on `data.requestId`
  // specifically, with a `type` that DOES match — the correlation guard's own reason to
  // exist, and otherwise uncovered.
  const panel = mountPanel()

  const promise = panel.window.callHost('workspace.readContext', undefined, 5000)
  let settledCount = 0
  promise.then(
    () => (settledCount += 1),
    () => (settledCount += 1)
  )

  await panel.reply(
    { type: ACTION_RESULT, ok: true, value: 'wrong request' },
    { requestId: 'some-other-pending-requestId' }
  )

  assert.equal(settledCount, 0, 'a reply for a foreign requestId must not settle this request')
  assert.equal(
    panel.listenerCount(),
    1,
    'the listener must stay registered for the still-pending request'
  )

  // Settle the real request so its timer does not outlive the test.
  await panel.reply({ type: ACTION_RESULT, ok: true, value: null })

  assert.equal(await promise, null)
  assert.equal(panel.listenerCount(), 0)
})

test('removes the message listener when the request times out', async () => {
  const panel = mountPanel()

  const promise = panel.window.callHost('workspace.readContext', undefined, 5)

  await assert.rejects(promise, /timeout/)
  assert.equal(panel.listenerCount(), 0)
})
