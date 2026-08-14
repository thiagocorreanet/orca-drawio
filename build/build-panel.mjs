import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { ARTIFACTS } from './fetch-drawio.mjs'
import { encodePayload } from './payload.mjs'

/** The host streams the panel entry and throws past this. There is no way to raise it. */
export const PANEL_ENTRY_MAX_BYTES = 10 * 1024 * 1024

const resolve = (relative) => fileURLToPath(new URL(relative, import.meta.url))

const placeholderFor = (name) => `__PAYLOAD_${name.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}__`

export function buildPanel({
  templatePath = resolve('../panel/template.html'),
  vendorDir = resolve('../vendor')
} = {}) {
  let html = readFileSync(templatePath, 'utf8')

  for (const artifact of ARTIFACTS) {
    const placeholder = placeholderFor(artifact.name)

    if (!html.includes(placeholder)) {
      throw new Error(`template has no ${placeholder} placeholder for ${artifact.name}`)
    }

    html = html
      .split(placeholder)
      .join(encodePayload(readFileSync(`${vendorDir}/${artifact.name}`)))
  }

  const bytes = Buffer.byteLength(html)

  if (bytes > PANEL_ENTRY_MAX_BYTES) {
    throw new Error(`panel.html would be ${bytes} bytes, over the ${PANEL_ENTRY_MAX_BYTES} ceiling`)
  }

  return html
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const html = buildPanel()

  writeFileSync(resolve('../panel.html'), html)

  const bytes = Buffer.byteLength(html)

  console.log(
    `panel.html ${bytes} bytes (${((bytes / PANEL_ENTRY_MAX_BYTES) * 100).toFixed(1)}% of the ceiling)`
  )
}
