# Draw.io Embedding Constraints

## Why this exists

M2 embeds diagrams.net in the panel. The panel content security policy documented in
[`orca-plugin-integration.md`](orca-plugin-integration.md) rules out the two approaches
anyone would try first, so the constraint is recorded here before M2 design begins.

## What is blocked

The panel shell injects this CSP before any plugin markup parses:

```
default-src 'none'; connect-src 'none'; script-src 'unsafe-inline';
style-src 'unsafe-inline'; img-src data:; font-src data:;
base-uri 'none'; form-action 'none'
```

Under this policy:

- **An iframe pointing at `embed.diagrams.net`** — blocked. `frame-src` is not set, so it
  falls back to `default-src 'none'`, and the panel cannot nest any iframe at all.
- **Loading the editor from a CDN, or from a relative path on disk** — blocked.
  `script-src` permits only `'unsafe-inline'`; no `<script src>`, whether remote or
  relative, is allowed to load.
- **Any runtime `fetch`, `XMLHttpRequest`, `WebSocket`, or `EventSource`** — blocked.
  `connect-src 'none'` forbids all of them.
- **Any image or font that is not a `data:` URI** — blocked. `img-src` and `font-src` each
  allow only `data:`.

## What that implies

The editor must be inlined into a single document. Every script, stylesheet, image, and
font the editor needs has to ship as part of the panel's own markup, because nothing
external can be fetched or loaded at runtime.

Producing that single inlined document requires a build step and a committed artifact,
because Orca never runs a build on an installed plugin folder — whatever is committed is
exactly what Orca loads.

The panel bridge's 64 KB per-message budget applies to bridge traffic between the panel
and the host, not to the size of the panel document itself.

## Open prerequisites

No license terms are asserted in this document. The following must be verified, not
assumed, before M2 adds any diagrams.net code or assets:

- [ ] Verify the diagrams.net license from its source repository.
- [ ] Determine its notice and attribution requirements.
- [ ] Record both in `THIRD_PARTY_NOTICES.md`.
- [ ] Verify the `vscode-drawio` license before reusing anything from it beyond
      behavioral inspiration.

## Unresolved questions

- How large does the inlined document become, and does panel load time stay acceptable?
- How does file persistence work, given `workspace.readContext` exposes no paths?
