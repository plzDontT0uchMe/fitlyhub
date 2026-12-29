import { mkdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { deflateSync } from "node:zlib"

const ROOT_DIR = join(import.meta.dir, "..")
const ICONS_DIR = join(ROOT_DIR, "public", "icons")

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

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax
  const vy = by - ay
  const wx = px - ax
  const wy = py - ay
  const lenSq = vx * vx + vy * vy
  if (lenSq === 0) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq))
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy))
}

function insideCapsule(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius: number,
): boolean {
  return distToSegment(px, py, ax, ay, bx, by) <= radius
}

function lerpColor(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number,
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t))
  return [
    c1[0] + (c2[0] - c1[0]) * k,
    c1[1] + (c2[1] - c1[1]) * k,
    c1[2] + (c2[2] - c1[2]) * k,
  ]
}

function brandGradient(t: number): [number, number, number] {
  // Blue (#4f8cff) -> Violet (#8b5cf6) -> Rose (#ec4899)
  const clamped = Math.max(0, Math.min(1, t))
  if (clamped < 0.5) {
    return lerpColor([79, 140, 255], [139, 92, 246], clamped * 2)
  }
  return lerpColor([139, 92, 246], [236, 72, 153], (clamped - 0.5) * 2)
}

function sampleFitlyHubPixel(u: number, v: number): [number, number, number, number] {
  // Sleek dark base (#0d1017 -> #141a29)
  const bgR = 13 + v * 7
  const bgG = 16 + v * 10
  const bgB = 23 + v * 18

  // Dual radial aura: cool blue top-left, warm rose bottom-right
  const dBlue = Math.hypot(u - 0.25, v - 0.28)
  const dRose = Math.hypot(u - 0.76, v - 0.72)
  const blueGlow = Math.max(0, 1 - dBlue / 0.62) ** 2 * 0.32
  const roseGlow = Math.max(0, 1 - dRose / 0.62) ** 2 * 0.28

  let r = bgR + blueGlow * (79 - bgR) + roseGlow * (236 - bgR)
  let g = bgG + blueGlow * (140 - bgG) + roseGlow * (72 - bgG)
  let b = bgB + blueGlow * (255 - bgB) + roseGlow * (153 - bgB)

  // Inner rounded-square card surface + luminous gradient frame
  const inOuterFrame = insideRoundedRect(u, v, 0.5, 0.5, 0.445, 0.445, 0.14)
  const inInnerCard = insideRoundedRect(u, v, 0.5, 0.5, 0.422, 0.422, 0.12)
  if (inOuterFrame && !inInnerCard) {
    const [gr, gg, gb] = brandGradient((u + v * 0.5 - 0.2) / 1.1)
    r = r * 0.32 + gr * 0.68
    g = g * 0.32 + gg * 0.68
    b = b * 0.32 + gb * 0.68
  } else if (inInnerCard) {
    // Subtle glossy top highlight inside dark rounded card
    const topSheen = Math.max(0, 1 - v / 0.45) * 0.06
    r += topSheen * 255
    g += topSheen * 255
    b += topSheen * 255
  }

  // Stylized FH monogram (inside safe zone: x in [0.22, 0.78], y in [0.24, 0.64])
  const strokeR = 0.033
  const inFStem = insideCapsule(u, v, 0.255, 0.275, 0.255, 0.605, strokeR)
  const inFTop = insideCapsule(u, v, 0.255, 0.275, 0.435, 0.275, strokeR)
  const inFMid = insideCapsule(u, v, 0.255, 0.435, 0.405, 0.435, strokeR * 0.92)

  const inHLeft = insideCapsule(u, v, 0.535, 0.275, 0.535, 0.605, strokeR)
  const inHRight = insideCapsule(u, v, 0.745, 0.275, 0.745, 0.605, strokeR)
  const inHBar = insideCapsule(u, v, 0.535, 0.44, 0.745, 0.44, strokeR * 0.92)

  // Ascending 3-step bolt-step emblem beneath FH (y around 0.70..0.78)
  const inStep1 = insideRoundedRect(u, v, 0.315, 0.745, 0.09, 0.022, 0.015)
  const inStep2 = insideRoundedRect(u, v, 0.5, 0.715, 0.09, 0.022, 0.015)
  const inStep3 = insideRoundedRect(u, v, 0.685, 0.685, 0.09, 0.022, 0.015)

  // Diagonal dynamic lightning accent connecting steps
  const inBolt1 = insideCapsule(u, v, 0.385, 0.745, 0.425, 0.715, 0.014)
  const inBolt2 = insideCapsule(u, v, 0.57, 0.715, 0.61, 0.685, 0.014)

  const inMonogram = inFStem || inFTop || inFMid || inHLeft || inHRight || inHBar
  const inSteps = inStep1 || inStep2 || inStep3 || inBolt1 || inBolt2

  if (inMonogram) {
    // Crisp luminous white-tinted gradient for FH monogram
    const t = (u - 0.22) / 0.56
    const [gr, gg, gb] = brandGradient(t)
    const sheen = Math.max(0, 1 - Math.abs(v - 0.32) * 2.2) * 0.18
    r = gr * 0.35 + 245 * 0.65 + sheen * 25
    g = gg * 0.35 + 248 * 0.65 + sheen * 25
    b = gb * 0.35 + 255 * 0.65 + sheen * 20
  } else if (inSteps) {
    // Vivid saturated blue -> violet -> rose gradient for the step-bolt bar
    const t = (u - 0.22) / 0.56
    const [gr, gg, gb] = brandGradient(t)
    const lift = Math.max(0, 1 - Math.abs(v - 0.71) * 8) * 0.15
    r = gr + lift * (255 - gr)
    g = gg + lift * (255 - gg)
    b = gb + lift * (255 - gb)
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
  // 3x3 supersampling for razor-sharp anti-aliasing
  const offsets = [1 / 6, 3 / 6, 5 / 6]

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sr = 0
      let sg = 0
      let sb = 0
      for (const oy of offsets) {
        for (const ox of offsets) {
          const [pr, pg, pb] = sampleFitlyHubPixel((x + ox) / size, (y + oy) / size)
          sr += pr
          sg += pg
          sb += pb
        }
      }
      const idx = (y * size + x) * 4
      rgba[idx] = Math.round(sr / 9)
      rgba[idx + 1] = Math.round(sg / 9)
      rgba[idx + 2] = Math.round(sb / 9)
      rgba[idx + 3] = 255
    }
  }

  const png = encodePngRgba(size, size, rgba)
  await Bun.write(outPath, png)
}

async function main(): Promise<void> {
  mkdirSync(ICONS_DIR, { recursive: true })
  const icons: Array<{ name: string; size: number }> = [
    { name: "icon-192.png", size: 192 },
    { name: "icon-512.png", size: 512 },
    { name: "apple-touch-icon.png", size: 180 },
  ]
  for (const icon of icons) {
    const outPath = join(ICONS_DIR, icon.name)
    await generateIconPng(icon.size, outPath)
    const bytes = statSync(outPath).size
    console.log(`Generated ${icon.name} (${icon.size}x${icon.size}, ${bytes} bytes)`)
  }
}

await main()
