import { mkdirSync, existsSync, statSync } from "node:fs"
import { join } from "node:path"
import { deflateSync } from "node:zlib"
import { EXERCISE_MEDIA } from "../src/data/exercise-media"
import { PROFILES } from "../src/data/profiles"

const EXERCISES_JSON_URL =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json"
const IMAGE_BASE_URL =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises"

const ROOT_DIR = join(import.meta.dir, "..")
const EXERCISES_DIR = join(ROOT_DIR, "public", "exercises")
const ICONS_DIR = join(ROOT_DIR, "public", "icons")

interface RemoteExercise {
  id: string
  name: string
  images?: string[]
}

function isRemoteExerciseArray(value: unknown): value is RemoteExercise[] {
  if (!Array.isArray(value)) return false
  return value.every(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as Record<string, unknown>).id === "string",
  )
}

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

async function fetchWithRetry(url: string, attempts = 3): Promise<Response> {
  let lastError: unknown = null
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url)
      if (res.ok) return res
      lastError = new Error(`HTTP ${res.status} for ${url}`)
    } catch (err) {
      lastError = err
    }
    if (i < attempts) {
      await Bun.sleep(400 * i)
    }
  }
  throw lastError
}

function compressWithSips(filePath: string): void {
  if (process.platform !== "darwin") return
  const proc = Bun.spawnSync(["/usr/bin/sips", "-Z", "480", "-s", "formatOptions", "72", filePath], {
    stdout: "ignore",
    stderr: "pipe",
  })
  if (proc.exitCode !== 0) {
    throw new Error(`sips failed for ${filePath}: ${proc.stderr.toString()}`)
  }
}

async function downloadExercisePair(dbId: string, force: boolean): Promise<void> {
  const targetDir = join(EXERCISES_DIR, dbId)
  mkdirSync(targetDir, { recursive: true })

  for (const frame of [0, 1] as const) {
    const outPath = join(targetDir, `${frame}.jpg`)
    if (!force && existsSync(outPath) && statSync(outPath).size > 1000) {
      continue
    }
    const url = `${IMAGE_BASE_URL}/${dbId}/${frame}.jpg`
    const res = await fetchWithRetry(url, 3)
    const buffer = await res.arrayBuffer()
    await Bun.write(outPath, buffer)
    compressWithSips(outPath)
  }
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index]
      index += 1
      await worker(current)
    }
  })
  await Promise.all(runners)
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

  // 2. Fetch exercises.json and verify every mapped dbId exists
  console.log(`Fetching exercise catalog from ${EXERCISES_JSON_URL}...`)
  const catalogRes = await fetchWithRetry(EXERCISES_JSON_URL, 3)
  const catalogJson: unknown = await catalogRes.json()
  if (!isRemoteExerciseArray(catalogJson)) {
    console.error("Invalid exercises.json payload.")
    process.exit(1)
  }

  const validIds = new Set(catalogJson.map((item) => item.id))
  const uniqueDbIds = Array.from(new Set(Object.values(EXERCISE_MEDIA).map((m) => m.dbId))).sort()
  const invalidDbIds = uniqueDbIds.filter((dbId) => !validIds.has(dbId))

  if (invalidDbIds.length > 0) {
    console.error("Invalid free-exercise-db IDs found:")
    for (const bad of invalidDbIds) {
      const token = bad.toLowerCase().split("_")[0]
      const suggestions = catalogJson
        .map((c) => c.id)
        .filter((cid) => cid.toLowerCase().includes(token))
        .slice(0, 8)
      console.error(`  - ${bad} (suggestions: ${suggestions.join(", ")})`)
    }
    process.exit(1)
  }
  console.log(`All ${uniqueDbIds.length} unique free-exercise-db IDs verified in exercises.json.`)

  // 3. Download & compress 0.jpg and 1.jpg for every unique dbId
  mkdirSync(EXERCISES_DIR, { recursive: true })
  let doneCount = 0
  await runWithConcurrency(uniqueDbIds, 6, async (dbId) => {
    await downloadExercisePair(dbId, force)
    doneCount += 1
    if (doneCount % 15 === 0 || doneCount === uniqueDbIds.length) {
      console.log(`Downloaded & compressed ${doneCount}/${uniqueDbIds.length} exercises...`)
    }
  })

  // 4. Verify every single 0.jpg and 1.jpg exists and is > 1000 bytes
  let totalImageBytes = 0
  let verifiedCount = 0
  for (const dbId of uniqueDbIds) {
    for (const frame of [0, 1] as const) {
      const filePath = join(EXERCISES_DIR, dbId, `${frame}.jpg`)
      if (!existsSync(filePath)) {
        console.error(`Missing downloaded image: ${filePath}`)
        process.exit(1)
      }
      const size = statSync(filePath).size
      if (size <= 1000) {
        console.error(`Image too small (${size} bytes): ${filePath}`)
        process.exit(1)
      }
      totalImageBytes += size
      verifiedCount += 1
    }
  }
  console.log(
    `Verified ${verifiedCount} exercise photos (${(totalImageBytes / (1024 * 1024)).toFixed(2)} MB total).`,
  )

  // 5. Generate PNG PWA icons
  mkdirSync(ICONS_DIR, { recursive: true })
  const icons: Array<{ name: string; size: number }> = [
    { name: "icon-192.png", size: 192 },
    { name: "icon-512.png", size: 512 },
    { name: "apple-touch-icon.png", size: 180 },
  ]
  for (const icon of icons) {
    const outPath = join(ICONS_DIR, icon.name)
    await generateIconPng(icon.size, outPath)
    const size = statSync(outPath).size
    console.log(`Generated ${icon.name} (${icon.size}x${icon.size}, ${size} bytes)`)
  }
}

await main()
