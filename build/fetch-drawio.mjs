import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const pins = JSON.parse(
  readFileSync(fileURLToPath(new URL('./drawio-artifacts.json', import.meta.url)), 'utf8')
)

export const DRAWIO_VERSION = pins.version

export const ARTIFACTS = pins.artifacts.map((artifact) => ({
  name: artifact.name,
  url: `${pins.baseUrl}${artifact.path}`,
  sha256: artifact.sha256
}))

/**
 * The pin file records what we reviewed; the digest is what proves we got it.
 *
 * A pinned URL is not a guarantee of pinned bytes, so every download is checked before it
 * reaches the build.
 */
export function verifyArtifact(buffer, expectedSha256) {
  const actual = createHash('sha256').update(buffer).digest('hex')

  if (actual !== expectedSha256) {
    throw new Error(`checksum mismatch: expected ${expectedSha256}, got ${actual}`)
  }
}

export async function fetchArtifacts(targetDir) {
  mkdirSync(targetDir, { recursive: true })

  for (const artifact of ARTIFACTS) {
    const response = await fetch(artifact.url)

    if (!response.ok) {
      throw new Error(`${artifact.name}: ${response.status} ${response.statusText}`)
    }

    const buffer = Buffer.from(await response.arrayBuffer())

    verifyArtifact(buffer, artifact.sha256)
    writeFileSync(`${targetDir}/${artifact.name}`, buffer)

    console.log(`${artifact.name} ${buffer.length} bytes verified`)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await fetchArtifacts(fileURLToPath(new URL('../vendor', import.meta.url)))
}
