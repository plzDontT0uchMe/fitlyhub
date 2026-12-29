import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { EXERCISE_ANIMATIONS } from "../src/data/exercise-animations"
import { EXERCISE_MEDIA } from "../src/data/exercise-media"

const GIF_BASE_URL =
  "https://raw.githubusercontent.com/omercotkd/exercises-gifs/main/assets"

const ROOT_DIR = join(import.meta.dir, "..")
const EXERCISES_DIR = join(ROOT_DIR, "public", "exercises")
const TMP_GIFS_DIR = join(ROOT_DIR, ".tmp-gifs")

const MIN_ANIM_BYTES = 3000
const MIN_THUMB_BYTES = 800
const CONCURRENCY = 6
const SIZE_SOFT_LIMIT_BYTES = 15 * 1024 * 1024
const SIZE_HARD_LIMIT_BYTES = 18 * 1024 * 1024

interface EncodeProfile {
  animQuality: number
  animScale: number
  animFps?: number
  thumbQuality: number
  thumbScale: number
}

const DEFAULT_PROFILE: EncodeProfile = {
  animQuality: 72,
  animScale: 320,
  thumbQuality: 80,
  thumbScale: 160,
}

const COMPACT_PROFILE: EncodeProfile = {
  animQuality: 60,
  animScale: 280,
  animFps: 12,
  thumbQuality: 75,
  thumbScale: 160,
}

function resolveFfmpegBin(): string {
  const homebrew = "/opt/homebrew/bin/ffmpeg"
  if (existsSync(homebrew)) return homebrew
  const found = Bun.which("ffmpeg")
  if (found) return found
  throw new Error("ffmpeg binary not found at /opt/homebrew/bin/ffmpeg or on PATH")
}

async function fetchWithRetry(url: string, attempts = 3): Promise<ArrayBuffer> {
  let lastError: unknown = null
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url)
      if (res.ok) return await res.arrayBuffer()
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

function encodeWebp(ffmpeg: string, args: string[], label: string): void {
  const proc = Bun.spawnSync([ffmpeg, ...args], {
    stdout: "ignore",
    stderr: "pipe",
  })
  if (proc.exitCode !== 0) {
    throw new Error(`ffmpeg failed for ${label}: ${proc.stderr.toString().slice(-500)}`)
  }
}

function buildAnimVf(profile: EncodeProfile): string {
  const scale = `scale=${profile.animScale}:${profile.animScale}:flags=lanczos`
  return profile.animFps ? `fps=${profile.animFps},${scale}` : scale
}

function isValidOutput(filePath: string, minBytes: number): boolean {
  return existsSync(filePath) && statSync(filePath).size > minBytes
}

function collectFilesRecursive(dir: string): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      out.push(...collectFilesRecursive(full))
      continue
    }
    if (st.isFile() && !entry.startsWith(".")) {
      out.push(full)
    }
  }
  return out
}

function measureExercisesDir(): { totalBytes: number; largest: Array<{ rel: string; bytes: number }> } {
  const files = collectFilesRecursive(EXERCISES_DIR)
  const sized = files.map((absPath) => ({
    rel: relative(ROOT_DIR, absPath).split("\\").join("/"),
    bytes: statSync(absPath).size,
  }))
  const totalBytes = sized.reduce((acc, item) => acc + item.bytes, 0)
  const largest = [...sized].sort((a, b) => b.bytes - a.bytes).slice(0, 3)
  return { totalBytes, largest }
}

function validateUniqueDbIds(): string[] {
  const uniqueDbIds = Array.from(
    new Set(Object.values(EXERCISE_MEDIA).map((item) => item.dbId)),
  ).sort()

  const missing = uniqueDbIds.filter((dbId) => !EXERCISE_ANIMATIONS[dbId])
  if (missing.length > 0) {
    throw new Error(`Missing EXERCISE_ANIMATIONS mappings for: ${missing.join(", ")}`)
  }
  return uniqueDbIds
}

async function ensureGif(gifId: string): Promise<string> {
  const gifPath = join(TMP_GIFS_DIR, `${gifId}.gif`)
  if (existsSync(gifPath) && statSync(gifPath).size > 1000) {
    return gifPath
  }
  const url = `${GIF_BASE_URL}/${gifId}.gif`
  const bytes = await fetchWithRetry(url, 3)
  if (bytes.byteLength <= 1000) {
    throw new Error(`Downloaded GIF too small (${bytes.byteLength} bytes): ${url}`)
  }
  await Bun.write(gifPath, bytes)
  return gifPath
}

async function convertExercise(
  ffmpeg: string,
  dbId: string,
  profile: EncodeProfile,
  force: boolean,
): Promise<void> {
  const entry = EXERCISE_ANIMATIONS[dbId]
  const targetDir = join(EXERCISES_DIR, dbId)
  mkdirSync(targetDir, { recursive: true })

  const animPath = join(targetDir, "anim.webp")
  const thumbPath = join(targetDir, "thumb.webp")
  const needAnim = force || !isValidOutput(animPath, MIN_ANIM_BYTES)
  const needThumb = force || !isValidOutput(thumbPath, MIN_THUMB_BYTES)

  if (needAnim || needThumb) {
    const gifPath = await ensureGif(entry.gifId)
    if (needAnim) {
      encodeWebp(
        ffmpeg,
        [
          "-y",
          "-i",
          gifPath,
          "-vcodec",
          "libwebp",
          "-loop",
          "0",
          "-lossless",
          "0",
          "-compression_level",
          "4",
          "-q:v",
          String(profile.animQuality),
          "-vf",
          buildAnimVf(profile),
          animPath,
        ],
        `${dbId}/anim.webp`,
      )
    }
    if (needThumb) {
      encodeWebp(
        ffmpeg,
        [
          "-y",
          "-i",
          gifPath,
          "-vframes",
          "1",
          "-vcodec",
          "libwebp",
          "-lossless",
          "0",
          "-q:v",
          String(profile.thumbQuality),
          "-vf",
          `scale=${profile.thumbScale}:${profile.thumbScale}:flags=lanczos`,
          thumbPath,
        ],
        `${dbId}/thumb.webp`,
      )
    }
  }

  if (!isValidOutput(animPath, MIN_ANIM_BYTES)) {
    throw new Error(`Invalid anim.webp for ${dbId}`)
  }
  if (!isValidOutput(thumbPath, MIN_THUMB_BYTES)) {
    throw new Error(`Invalid thumb.webp for ${dbId}`)
  }

  // Remove legacy static JPG frames only after both WebP outputs are verified
  for (const legacy of ["0.jpg", "1.jpg"]) {
    const legacyPath = join(targetDir, legacy)
    if (existsSync(legacyPath)) {
      rmSync(legacyPath)
    }
  }
}

export async function runFetchAnimations(force = false): Promise<void> {
  const ffmpeg = resolveFfmpegBin()
  const uniqueDbIds = validateUniqueDbIds()
  console.log(
    `Validated ${uniqueDbIds.length} unique dbId entries in EXERCISE_MEDIA against EXERCISE_ANIMATIONS.`,
  )

  mkdirSync(EXERCISES_DIR, { recursive: true })
  mkdirSync(TMP_GIFS_DIR, { recursive: true })

  try {
    let done = 0
    await runWithConcurrency(uniqueDbIds, CONCURRENCY, async (dbId) => {
      await convertExercise(ffmpeg, dbId, DEFAULT_PROFILE, force)
      done += 1
      if (done % 15 === 0 || done === uniqueDbIds.length) {
        console.log(`Processed ${done}/${uniqueDbIds.length} exercise animations...`)
      }
    })

    let stats = measureExercisesDir()
    if (stats.totalBytes > SIZE_SOFT_LIMIT_BYTES) {
      console.log(
        `Total payload ${(stats.totalBytes / (1024 * 1024)).toFixed(2)} MB exceeds 15 MB target — re-encoding with compact settings (q=${COMPACT_PROFILE.animQuality}, scale=${COMPACT_PROFILE.animScale}, fps=${COMPACT_PROFILE.animFps})...`,
      )
      done = 0
      await runWithConcurrency(uniqueDbIds, CONCURRENCY, async (dbId) => {
        await convertExercise(ffmpeg, dbId, COMPACT_PROFILE, true)
        done += 1
        if (done % 15 === 0 || done === uniqueDbIds.length) {
          console.log(`Compact re-encoded ${done}/${uniqueDbIds.length} exercises...`)
        }
      })
      stats = measureExercisesDir()
    }

    // Final strict verification across all unique dbIds
    let verifiedCount = 0
    for (const dbId of uniqueDbIds) {
      const animPath = join(EXERCISES_DIR, dbId, "anim.webp")
      const thumbPath = join(EXERCISES_DIR, dbId, "thumb.webp")
      if (!isValidOutput(animPath, MIN_ANIM_BYTES)) {
        throw new Error(`Missing or undersized anim.webp: ${animPath}`)
      }
      if (!isValidOutput(thumbPath, MIN_THUMB_BYTES)) {
        throw new Error(`Missing or undersized thumb.webp: ${thumbPath}`)
      }
      verifiedCount += 1
    }

    const totalMb = stats.totalBytes / (1024 * 1024)
    console.log(
      `Verified ${verifiedCount}/${uniqueDbIds.length} exercises (${verifiedCount * 2} WebP files, ${totalMb.toFixed(2)} MB total).`,
    )
    console.log("Largest 3 files:")
    for (const item of stats.largest) {
      console.log(`  - ${item.rel}: ${(item.bytes / 1024).toFixed(1)} KB`)
    }

    if (stats.totalBytes > SIZE_HARD_LIMIT_BYTES) {
      throw new Error(
        `Total public/exercises/ payload (${totalMb.toFixed(2)} MB) still exceeds 18 MB limit!`,
      )
    }
  } finally {
    rmSync(TMP_GIFS_DIR, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const force = process.argv.includes("--force")
  await runFetchAnimations(force)
}
