import { gunzipSync, gzipSync } from 'node:zlib'

/**
 * The panel embeds diagrams.net as gzip+base64 text.
 *
 * Raw embedding is not an option: `app.min.js` alone is 91.6% of the 10 MB panel entry
 * ceiling, leaving nothing for the editor stylesheet, icons, or the panel's own markup.
 * Compressed, the same file is 27.2%.
 *
 * Builds are byte-reproducible across platforms: `zlib.gzipSync` writes no timestamp
 * (mtime is zero), and we normalize the OS byte (byte 9) to 0xff (unknown) so the output
 * does not encode the build platform, ensuring identical input yields identical output
 * regardless of whether the build ran on Linux, macOS, or Windows.
 */
export function encodePayload(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('encodePayload expects a Buffer')
  }

  const compressed = gzipSync(buffer, { level: 9 })
  compressed[9] = 0xff
  return compressed.toString('base64')
}

export function decodePayload(text) {
  return gunzipSync(Buffer.from(text, 'base64'))
}
