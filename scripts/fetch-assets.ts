import { existsSync, mkdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { deflateSync } from "node:zlib"
import { EXERCISE_MEDIA } from "../src/data/exercise-media"
import { PROFILES } from "../src/data/profiles"
import { runFetchAnimations } from "./fetch-animations"

const ROOT_DIR = join(import.meta.dir, "..")
const ICONS_DIR = join(ROOT_DIR, "public", "icons")

function collectAllExerciseIds(): string[] {
  const ids: string[] = []
  for (const profile of Object.values(PROFILES)) {
    for (const pool of Object.values(profile.pools)) {
      for (const option of pool.options) {
        ids.push(option.id)
      }
    }
  }
  return ids
}

// Pure PNG encoder with 2x supersampled geometric PWA icon renderer
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + 4 + data.length + 4)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length, false)
  for (let i = 0; i < 4; i++) {
    out[4 + i] = type.charCodeAt(i)
  }
  out.set(data, 8)
  const crc = crc32(out.subarray(4, 8 + data.length))
  view.setUint32(8 + data.length, crc, false)
  return out
}

function encodePngRgba(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const stride = width * 4
  const raw = new Uint8Array((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  }
  const compressed = new Uint8Array(deflateSync(raw, { level: 9 }))

  const ihdr = new Uint8Array(13)
  const ihdrView = new DataView(ihdr.buffer)
  ihdrView.setUint32(0, width, false)
  ihdrView.setUint32(4, height, false)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const chunks = [
    signature,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", new Uint8Array(0)),
  ]
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0)
  const out = new Uint8Array(totalLen)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

function insideRoundedRect(
  px: number,
  py: number,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  r: number,
): boolean {
  const dx = Math.max(Math.abs(px - cx) - (hw - r), 0)
  const dy = Math.max(Math.abs(py - cy) - (hh - r), 0)
  return dx * dx + dy * dy <= r * r
}

function sampleIconPixel(u: number, v: number): [number, number, number, number] {
  // Base background gradient (#0d1017 -> #161d2f)
  const bgR = 13 + v * 10
  const bgG = 16 + v * 13
  const bgB = 23 + v * 23

  // Subtle dual aura: blue (Dima) on left, rose (Zhenya) on right
  const dBlue = Math.hypot(u - 0.28, v - 0.42)
  const dRose = Math.hypot(u - 0.72, v - 0.58)
  const blueGlow = Math.max(0, 1 - dBlue / 0.56) ** 2 * 0.28
  const roseGlow = Math.max(0, 1 - dRose / 0.56) ** 2 * 0.24

  let r = bgR + blueGlow * (79 - bgR) + roseGlow * (236 - bgR)
  let g = bgG + blueGlow * (140 - bgG) + roseGlow * (72 - bgG)
  let b = bgB + blueGlow * (255 - bgB) + roseGlow * (153 - bgB)

  // Subtle outer squircle border ring
  const inOuter = insideRoundedRect(u, v, 0.5, 0.5, 0.45, 0.45, 0.14)
  const inInner = insideRoundedRect(u, v, 0.5, 0.5, 0.432, 0.432, 0.125)
  if (inOuter && !inInner) {
    const t = Math.min(1, Math.max(0, (u - 0.1) / 0.8))
    const br = 79 * (1 - t) + 236 * t
    const bg = 140 * (1 - t) + 72 * t
    const bb = 255 * (1 - t) + 153 * t
    r = r * 0.55 + br * 0.45
    g = g * 0.55 + bg * 0.45
    b = b * 0.55 + bb * 0.45
  }

  // Rotate dumbbell geometry by -28 degrees around center
  const angle = (28 * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const dx = u - 0.5
  const dy = v - 0.5
  const rx = dx * cos - dy * sin
  const ry = dx * sin + dy * cos

  // Dumbbell components: center bar, inner plates, outer plates, caps
  const inBar = insideRoundedRect(rx, ry, 0, 0, 0.16, 0.036, 0.018)
  const inLeftInner = insideRoundedRect(rx, ry, -0.175, 0, 0.042, 0.175, 0.022)
  const inLeftOuter = insideRoundedRect(rx, ry, -0.255, 0, 0.032, 0.125, 0.018)
  const inRightInner = insideRoundedRect(rx, ry, 0.175, 0, 0.042, 0.175, 0.022)
  const inRightOuter = insideRoundedRect(rx, ry, 0.255, 0, 0.032, 0.125, 0.018)
  const inLeftCap = insideRoundedRect(rx, ry, -0.305, 0, 0.018, 0.04, 0.012)
  const inRightCap = insideRoundedRect(rx, ry, 0.305, 0, 0.018, 0.04, 0.012)

  if (inLeftInner || inLeftOuter || inLeftCap) {
    // Blue plate (#4f8cff -> #2dd4bf highlight)
    const sheen = Math.max(0, 1 - Math.abs(ry + 0.06) * 4.5) * 0.22
    r = 79 + sheen * 90
    g = 140 + sheen * 95
    b = 255
  } else if (inRightInner || inRightOuter || inRightCap) {
    // Rose plate (#ec4899 -> #f472b6 highlight)
    const sheen = Math.max(0, 1 - Math.abs(ry + 0.06) * 4.5) * 0.22
    r = 236 + sheen * 19
    g = 72 + sheen * 110
    b = 153 + sheen * 60
  } else if (inBar) {
    // Metallic silver-white bar
    const sheen = Math.max(0, 1 - Math.abs(ry + 0.01) * 28) * 0.25
    r = 226 + sheen * 29
    g = 232 + sheen * 23
    b = 240 + sheen * 15
  }

  return [
    Math.min(255, Math.max(0, Math.round(r))),
    Math.min(255, Math.max(0, Math.round(g))),
    Math.min(255, Math.max(0, Math.round(b))),
    255,
  ]
}

async function generateIconPng(size: number, outPath: string): Promise<void> {
  const rgba = new Uint8Array(size * size * 4)
  const offsets = [0.25, 0.75]

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sr = 0
      let sg = 0
      let sb = 0
      for (const oy of offsets) {
        for (const ox of offsets) {
          const [pr, pg, pb] = sampleIconPixel((x + ox) / size, (y + oy) / size)
          sr += pr
          sg += pg
          sb += pb
        }
      }
      const idx = (y * size + x) * 4
      rgba[idx] = Math.round(sr / 4)
      rgba[idx + 1] = Math.round(sg / 4)
      rgba[idx + 2] = Math.round(sb / 4)
      rgba[idx + 3] = 255
    }
  }

  const png = encodePngRgba(size, size, rgba)
  await Bun.write(outPath, png)
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force")

  // 1. Validate every exercise option in PROFILES is mapped in EXERCISE_MEDIA
  const allExerciseIds = collectAllExerciseIds()
  const unmapped = allExerciseIds.filter((id) => !EXERCISE_MEDIA[id])
  if (unmapped.length > 0) {
    console.error(`Missing EXERCISE_MEDIA mappings for: ${unmapped.join(", ")}`)
    process.exit(1)
  }
  console.log(`Validated ${allExerciseIds.length} profile exercise options against EXERCISE_MEDIA.`)

  // 2. Fetch and encode animated WebP + thumbnail WebP exercise media
  await runFetchAnimations(force)

  // 3. Ensure PNG PWA icons exist (regenerate on --force)
  mkdirSync(ICONS_DIR, { recursive: true })
  const icons: Array<{ name: string; size: number }> = [
    { name: "icon-192.png", size: 192 },
    { name: "icon-512.png", size: 512 },
    { name: "apple-touch-icon.png", size: 180 },
  ]
  for (const icon of icons) {
    const outPath = join(ICONS_DIR, icon.name)
    if (force || !existsSync(outPath) || statSync(outPath).size <= 100) {
      await generateIconPng(icon.size, outPath)
    }
    const size = statSync(outPath).size
    console.log(`Verified ${icon.name} (${icon.size}x${icon.size}, ${size} bytes)`)
  }
}

await main()
