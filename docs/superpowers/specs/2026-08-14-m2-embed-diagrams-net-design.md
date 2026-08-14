# M2 — Embed diagrams.net: Design

**Status:** Approved
**Date:** 2026-08-14
**Milestone:** M2 — Embed diagrams.net
**Target Orca version:** 1.4.179 (`engines.orca: ">=1.4.0"`, unchanged from M1)
**Target diagrams.net version:** pinned at implementation time; measurements below are from v31.1.8

## Goal

Put a working diagrams.net editor inside the Orca panel M1 established. The panel must
render the editor, let a user draw, and survive the host content security policy without
reaching the network even once.

File persistence is out of scope and stays in M3. M2 ends with an editor that works on an
in-memory diagram.

## Why this needs a design at all

The panel CSP forbids the two things an embedding normally relies on: loading the editor
from a URL, and framing a hosted editor. `docs/architecture/drawio-embedding-constraints.md`
recorded that in M1. What it left open was whether inlining is even possible, and at what
cost. This document closes that with measurements.

## Verified constraints

Every number here was measured, not estimated.

### The panel entry has a hard 10 MB ceiling

```js
PLUGIN_PANEL_ENTRY_MAX_BYTES = 10 * 1024 * 1024
```

The host reads the panel entry with `readContainedPluginArtifactText`, which streams the
file and throws `exceeds the ${maxBytes}-byte artifact limit` the moment the running total
passes the cap. The limit applies to the bytes of `panel.html` on disk, before the host
prepends its shell. There is no configuration that raises it.

### The editor does not fit uncompressed

diagrams.net v31.1.8, measured from the `dev` branch of `jgraph/drawio`:

| Artifact                 |       Raw |   gzip -9 | base64(gzip) | Share of the 10 MB cap |
| ------------------------ | --------: | --------: | -----------: | ---------------------: |
| `app.min.js`             | 9,603,258 | 2,142,474 |    2,856,632 |       27.2% compressed |
| `stencils.min.js`        | 7,585,374 | 5,723,498 |    7,631,332 |       72.8% compressed |
| `shapes-14-6-5.min.js`   | 1,476,066 |   187,915 |      250,556 |        2.4% compressed |
| `styles/grapheditor.css` |    75,762 |    14,896 |       19,864 |        0.2% compressed |

`app.min.js` alone is 91.6% of the cap raw, leaving 882,502 bytes for the panel's own
markup, the editor stylesheet, every icon, and every font — all of which must also be
inlined, with binary assets base64-encoded at a 33% expansion. Uncompressed embedding is
not viable.

Compressed, the same editor is 27.2%. The selected set — editor, shapes, stylesheet — is
**3,127,052 bytes, 29.8% of the cap**, leaving roughly 7.3 MB of headroom for assets.

`stencils.min.js` is excluded. It compresses to only 75% of its raw size, so it would
consume 72.8% of the cap by itself and cannot coexist with the editor. The exclusion is
convenient on a second axis: `jgraph/drawio` states the source is Apache 2.0 but that icon
sets and stencil libraries carry additional restrictions, so the artifact that does not fit
is also the one whose terms need the most scrutiny.

### The CSP cannot be loosened from inside

The shell prepends the policy as a `<meta>` element before any plugin markup parses. From
the host's own source comment:

> a CSP `<meta>` applies from the moment it parses and cannot be un-applied by later markup
> or DOM removal, and a second CSP meta from the plugin can only intersect (tighten), never
> loosen.

So the policy below is fixed for the life of the document:

```
default-src 'none'; connect-src 'none'; script-src 'unsafe-inline';
style-src 'unsafe-inline'; img-src data:; font-src data:;
base-uri 'none'; form-action 'none'
```

### The panel is watched for liveness

The shell installs a ping responder and the renderer demotes a panel that stops answering.
M1's troubleshooting table records the threshold as five seconds. Parsing and executing 9.6
MB of JavaScript is precisely the kind of work that blocks a main thread long enough to
matter, so the boot sequence must yield between phases rather than run straight through.

## Approach

Embed the editor gzip-compressed and base64-encoded, inflate it at runtime with
`DecompressionStream`, and hand the source to the document as a dynamically created inline
`<script>` element.

`script-src 'unsafe-inline'` admits inline script regardless of how the element reached the
DOM, which is what makes this legal where `<script src>` is not. It requires no
`'unsafe-eval'`, because the code is never passed to `eval` or `new Function`.

The inflate path was verified end to end in Node against the real 2.86 MB payload: it
reconstructs the source in 70 ms, at the same 9,603,031 characters the original decodes to.
That is a character-length and content check, not a byte comparison — the raw file is
9,603,258 bytes because some characters are multi-byte UTF-8.

### Alternatives rejected

**Uncompressed inline, editor only.** 9,603,258 of 10,485,760 bytes leaves 8.4% for
everything else, and any diagrams.net release that grows 9% breaks the build with no
recourse. Rejected for having no margin.

**Viewer only.** `viewer.min.js` is 2.54 MB raw and fits without any of this machinery, but
delivers a milestone that cannot edit. Held as the fallback if the runtime probe
invalidates the approach above, not as the plan.

## Architecture

Three units, each independently testable.

### `build/fetch-drawio.mjs`

Downloads the pinned diagrams.net artifacts and verifies each against a recorded SHA-256
before writing it into an ignored working directory.

- **Depends on:** the network, at build time only. Never at runtime, and never on a
  contributor's machine unless they are rebuilding.
- **Produces:** verified copies of `app.min.js`, `shapes-14-6-5.min.js`, and
  `grapheditor.css`.
- **Fails when:** a checksum does not match, which is the only defense against the pinned
  URL serving different bytes later.

### `build/build-panel.mjs`

Composes `panel.html` from the template and the compressed payloads.

- **Consumes:** `panel/template.html` and the fetched artifacts.
- **Produces:** `panel.html` at the repository root — a generated file, committed, because
  Orca loads the committed tree and never runs a build.
- **Enforces:** the 10 MB ceiling, failing the build rather than shipping an artifact the
  host will refuse to read.

### `panel/template.html`

The panel source: the M1 bridge client, the boot sequence, the error surface, and a
`__PAYLOAD__`-style placeholder per embedded artifact. This is the file a contributor
edits; `panel.html` is not.

The split matters because M1's `panel.html` was hand-maintained. After M2 it becomes
generated output, and editing it directly would be silently discarded by the next build.

## Boot sequence

Each phase yields to the event loop before the next begins, so the host ping is never
starved:

1. Render the panel chrome immediately, with a loading state. The panel is visibly alive
   before any heavy work starts.
2. Decode base64 to bytes and inflate through `DecompressionStream('gzip')`.
3. Append the editor source as an inline `<script>`.
4. Configure diagrams.net for offline operation before it attempts any load of its own.
5. Mount the editor into its container.

Step 4 is the least understood and is called out under Risks.

## Error handling

Every failure resolves to a visible message in the panel, never a blank frame:

| Failure                                   | Surface                                           |
| ----------------------------------------- | ------------------------------------------------- |
| `DecompressionStream` missing             | "This Orca build cannot run the embedded editor." |
| Inflate throws                            | The error message, in the M1 error card           |
| Injected script defines no editor globals | "The editor failed to load."                      |
| Editor throws during mount                | The error message, in the M1 error card           |

The panel keeps its M1 behavior of never letting an error escape into the host.

## Testing

Existing M1 coverage that must keep passing:

- `tests/panel-csp.test.mjs` — the generated `panel.html` must remain self-contained: no
  external reference, no network call, no nested frame.
- `tests/panel-render.test.mjs` — the bridge and rendering paths, extended to cover the new
  boot states.

New coverage:

- **Size guard.** `panel.html` stays under the 10 MB ceiling, asserted with the margin
  stated explicitly so a future diagrams.net bump fails a test instead of failing in Orca.
- **Build reproducibility.** Building twice from the same inputs produces identical bytes.
- **Checksum enforcement.** `fetch-drawio.mjs` rejects an artifact whose hash does not
  match.
- **Payload integrity.** The embedded payload inflates to exactly the bytes that were
  fetched.

## Licensing

diagrams.net source is Apache License 2.0. That is compatible with this project's MIT
license, and it obliges us to ship the license text and preserve attribution. Before any
diagrams.net bytes are committed:

- Record the Apache 2.0 terms and the pinned version in `THIRD_PARTY_NOTICES.md`, replacing
  the placeholder M1 left.
- Confirm the terms covering any icon or image asset that ends up embedded, separately from
  the source license, because the upstream repository restricts icon sets and stencil
  libraries beyond Apache 2.0.
- Keep `stencils.min.js` out, which is both a size decision and the simplest way to stay
  clear of those restrictions.

## Risks

**The runtime asset problem is the real risk, and it is not about size.** diagrams.net
expects to load shapes, icons, and fonts from relative URLs and XHR. Under `connect-src
'none'` and `img-src data:` every one of those fails. The editor can load and still be
unusable the moment a shape palette opens. Mapping exactly what it reaches for, and
configuring it not to, is the substance of the implementation.

**The CSP technique is assumed, not verified.** Injected inline script should be admitted by
`'unsafe-inline'`. The specification says so; Orca's panel has not been asked.

Both are resolved by the same probe, which is why the implementation plan opens with it
rather than closing with it. The probe is a throwaway plugin, loaded through a development
path and never committed: it reports whether injected script executes, whether the payload
inflates, whether the editor globals appear, and — through `securitypolicyviolation` events
and patched `fetch` and `XMLHttpRequest` — every load diagrams.net attempts on its own. The
violation listener matters more than the patches, because it catches blocked loads whatever
API produced them.

A working copy was built during design and lives in this session's scratchpad; the plan
rebuilds it from scratch rather than depending on that copy surviving.

If the probe invalidates the approach, the fallback is the viewer-only milestone described
under Alternatives, chosen on evidence rather than caution.

## Non-goals

- Opening or saving `.drawio` files. That is M3, and it depends on a host capability that
  `pluginApi` 1 does not expose: no host method returns a worktree or repository path.
- Stencil libraries.
- Real-time collaboration, which upstream does not support either.
- Raising or working around the 10 MB panel ceiling.
