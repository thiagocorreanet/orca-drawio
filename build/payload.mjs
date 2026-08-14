import { gunzipSync, gzipSync } from 'node:zlib'

/**
 * The panel embeds diagrams.net as gzip+base64 text.
 *
 * Raw embedding is not an option: `app.min.js` alone is 91.6% of the 10 MB panel entry
 * ceiling, leaving nothing for the editor stylesheet, icons, or the panel's own markup.
 * Compressed, the same file is 27.2%.
 *
 * `zlib.gzipSync` writes no timestamp, so identical input yields identical output and the
 * generated panel stays byte-reproducible.
 */
export function encodePayload(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('encodePayload expects a Buffer')
  }

  return gzipSync(buffer, { level: 9 }).toString('base64')
}

export function decodePayload(text) {
  return gunzipSync(Buffer.from(text, 'base64'))
}
