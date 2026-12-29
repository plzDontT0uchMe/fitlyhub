import { PROFILES, getDefaultSelectionsFor } from "../data/profiles"
import type {
  ActiveWorkoutDraft,
  ActiveWorkoutExercise,
  ActivityEntry,
  ActivityType,
  AppState,
  AppliedPatchRecord,
  CustomExerciseOverride,
  DayKey,
  LevelKey,
  MeasureMode,
  MeasurementEntry,
  MeasurementValues,
  MuscleKey,
  ProfileId,
  ProfileState,
  SetLog,
  ThemeMode,
  UserCustomExercise,
  WorkoutLog,
} from "../types/models"

const DB_NAME = "fullbody_pro_db"
const DB_VERSION = 1
const STORE_NAME = "app_state"
const ROOT_KEY = "root"

export const LEGACY_KEY_V2 = "fb_plan_v2"
export const LEGACY_KEY_V1 = "fb_plan_v1"
export const FALLBACK_STORAGE_KEY = "fb_pro_state_v3"

let memoryFallback: AppState | null = null

export function todayIsoDate(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function createDefaultProfileState(profileId: ProfileId): ProfileState {
  const defaults = { ...PROFILES[profileId].defaultMeasurements }
  const baseline: MeasurementEntry = {
    id: `baseline_${profileId}`,
    profileId,
    date: todayIsoDate(),
    isBaseline: true,
    note: "Исходные замеры",
    values: { ...defaults },
  }

  return {
    day: "A",
    level: "start",
    measureMode: "stage1",
    selections: getDefaultSelectionsFor(profileId),
    myWeights: {},
    overrides: {},
    customExercises: [],
    activeDraft: null,
    workoutLogs: [],
    measurements: defaults,
    measurementsHistory: [baseline],
    activities: [],
    nutritionOverride: undefined,
    weeklyFocus: [],
    appliedPatches: [],
  }
}

export function createDefaultAppState(initialProfile: ProfileId = "dima"): AppState {
  return {
    version: 3,
    theme: "dark",
    activeProfile: initialProfile,
    profiles: {
      dima: createDefaultProfileState("dima"),
      zhenya: createDefaultProfileState("zhenya"),
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function parseProfileId(value: unknown): ProfileId | null {
  if (value === "dima" || value === "me") return "dima"
  if (value === "zhenya") return "zhenya"
  return null
}

function parseTheme(value: unknown): ThemeMode {
  return value === "light" ? "light" : "dark"
}

function parseDay(value: unknown): DayKey {
  if (value === "A" || value === "B" || value === "C") return value
  return "A"
}

function parseLevel(value: unknown): LevelKey {
  if (value === "start" || value === "mid" || value === "goal") return value
  return "start"
}

function parseMeasureMode(value: unknown): MeasureMode {
  return value === "ideal" ? "ideal" : "stage1"
}

function sanitizeMeasurements(
  raw: unknown,
  fallback: MeasurementValues,
): MeasurementValues {
  if (!isRecord(raw)) return { ...fallback }
  const out: MeasurementValues = { ...fallback }
  const keys: Array<keyof MeasurementValues> = [
    "weight",
    "height",
    "age",
    "neck",
    "shoulders",
    "chest",
    "waist",
    "sides",
    "glutes",
    "biceps",
    "forearm",
    "wrist",
    "thigh",
    "calf",
    "ankle",
  ]
  for (const key of keys) {
    const val = raw[key]
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      out[key] = val
    }
  }
  return out
}

function sanitizeStringRecord(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") {
      out[k] = v
    } else if (typeof v === "number" && Number.isFinite(v)) {
      out[k] = String(v)
    }
  }
  return out
}

function sanitizeOverrides(raw: unknown): Record<string, CustomExerciseOverride> {
  if (!isRecord(raw)) return {}
  const out: Record<string, CustomExerciseOverride> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!isRecord(v)) continue
    const item: CustomExerciseOverride = {}
    if (typeof v.sets === "number" && Number.isInteger(v.sets) && v.sets >= 1 && v.sets <= 12) {
      item.sets = v.sets
    }
    if (typeof v.reps === "string" && v.reps.trim().length > 0) {
      item.reps = v.reps.trim()
    }
    if (typeof v.rest === "number" && Number.isFinite(v.rest) && v.rest >= 15 && v.rest <= 600) {
      item.rest = Math.round(v.rest)
    }
    if (typeof v.rir === "string" && v.rir.trim().length > 0) {
      item.rir = v.rir.trim()
    }
    if (typeof v.coachNote === "string" && v.coachNote.trim().length > 0) {
      item.coachNote = v.coachNote.trim()
    }
    if (Object.keys(item).length > 0) {
      out[k] = item
    }
  }
  return out
}

const VALID_MUSCLES = new Set<string>([
  "abdominals",
  "abductors",
  "adductors",
  "biceps",
  "calves",
  "chest",
  "forearms",
  "glutes",
  "hamstrings",
  "lats",
  "lower back",
  "middle back",
  "neck",
  "quadriceps",
  "shoulders",
  "traps",
  "triceps",
])

const VALID_ACTIVITY_TYPES = new Set<string>([
  "group_class",
  "posture",
  "steps",
  "cardio",
])

function sanitizeNullableNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value
  }
  return null
}

function sanitizeSetLog(raw: unknown, fallbackId: string): SetLog | null {
  if (!isRecord(raw)) return null
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : fallbackId,
    weightKg: sanitizeNullableNumber(raw.weightKg),
    reps: sanitizeNullableNumber(raw.reps),
    rir: sanitizeNullableNumber(raw.rir),
    completed: raw.completed === true,
    isWarmup: raw.isWarmup === true ? true : undefined,
    completedAt: typeof raw.completedAt === "string" ? raw.completedAt : undefined,
  }
}

function sanitizeActiveWorkoutExercise(raw: unknown): ActiveWorkoutExercise | null {
  if (!isRecord(raw)) return null
  if (typeof raw.slot !== "string" || typeof raw.exerciseId !== "string") return null
  const rawSets = Array.isArray(raw.sets) ? raw.sets : []
  const sets = rawSets
    .map((s, idx) => sanitizeSetLog(s, `set_${idx}`))
    .filter((s): s is SetLog => s !== null)

  return {
    slot: raw.slot,
    exerciseId: raw.exerciseId,
    exerciseName: typeof raw.exerciseName === "string" ? raw.exerciseName : raw.exerciseId,
    unit: typeof raw.unit === "string" ? raw.unit : undefined,
    sets,
    note: typeof raw.note === "string" ? raw.note : undefined,
  }
}

function sanitizeActiveDraft(raw: unknown): ActiveWorkoutDraft | null {
  if (!isRecord(raw)) return null
  const rawExercises = Array.isArray(raw.exercises) ? raw.exercises : []
  const exercises = rawExercises
    .map(sanitizeActiveWorkoutExercise)
    .filter((e): e is ActiveWorkoutExercise => e !== null)
  if (exercises.length === 0) return null

  return {
    day: parseDay(raw.day),
    startedAt: typeof raw.startedAt === "string" ? raw.startedAt : new Date().toISOString(),
    note: typeof raw.note === "string" ? raw.note : "",
    exercises,
  }
}

function sanitizeWorkoutLogs(raw: unknown, profileId: ProfileId): WorkoutLog[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item, idx): WorkoutLog | null => {
      const rawExercises = Array.isArray(item.exercises) ? item.exercises : []
      const exercises = rawExercises
        .map(sanitizeActiveWorkoutExercise)
        .filter((e): e is ActiveWorkoutExercise => e !== null)
      if (typeof item.date !== "string") return null
      return {
        id: typeof item.id === "string" && item.id ? item.id : `w_${profileId}_${idx}`,
        profileId,
        date: item.date,
        day: parseDay(item.day),
        startedAt: typeof item.startedAt === "string" ? item.startedAt : item.date,
        finishedAt: typeof item.finishedAt === "string" ? item.finishedAt : item.date,
        durationMin:
          typeof item.durationMin === "number" && Number.isFinite(item.durationMin)
            ? Math.max(1, Math.round(item.durationMin))
            : 45,
        totalTonnageKg:
          typeof item.totalTonnageKg === "number" && Number.isFinite(item.totalTonnageKg)
            ? Math.max(0, item.totalTonnageKg)
            : 0,
        totalSets:
          typeof item.totalSets === "number" && Number.isFinite(item.totalSets)
            ? Math.max(0, Math.round(item.totalSets))
            : 0,
        note: typeof item.note === "string" ? item.note : "",
        exercises,
        prs: Array.isArray(item.prs)
          ? item.prs.filter((p): p is string => typeof p === "string")
          : [],
      }
    })
    .filter((w): w is WorkoutLog => w !== null)
}

function sanitizeActivities(raw: unknown, profileId: ProfileId): ActivityEntry[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item, idx): ActivityEntry | null => {
      if (typeof item.date !== "string" || typeof item.label !== "string") return null
      const type =
        typeof item.type === "string" && VALID_ACTIVITY_TYPES.has(item.type)
          ? (item.type as ActivityType)
          : "cardio"
      return {
        id: typeof item.id === "string" && item.id ? item.id : `act_${profileId}_${idx}`,
        profileId,
        date: item.date,
        type,
        label: item.label,
        durationMin:
          typeof item.durationMin === "number" && Number.isFinite(item.durationMin)
            ? item.durationMin
            : undefined,
        steps:
          typeof item.steps === "number" && Number.isFinite(item.steps)
            ? Math.round(item.steps)
            : undefined,
        caloriesEst:
          typeof item.caloriesEst === "number" && Number.isFinite(item.caloriesEst)
            ? Math.round(item.caloriesEst)
            : undefined,
        note: typeof item.note === "string" ? item.note : undefined,
      }
    })
    .filter((a): a is ActivityEntry => a !== null)
}

function sanitizeCustomExercises(raw: unknown): UserCustomExercise[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item): UserCustomExercise | null => {
      if (
        typeof item.id !== "string" ||
        typeof item.slot !== "string" ||
        typeof item.name !== "string"
      ) {
        return null
      }
      const primaryMuscles = Array.isArray(item.primaryMuscles)
        ? item.primaryMuscles.filter(
            (m): m is MuscleKey => typeof m === "string" && VALID_MUSCLES.has(m),
          )
        : []
      const secondaryMuscles = Array.isArray(item.secondaryMuscles)
        ? item.secondaryMuscles.filter(
            (m): m is MuscleKey => typeof m === "string" && VALID_MUSCLES.has(m),
          )
        : []
      return {
        id: item.id,
        slot: item.slot,
        name: item.name,
        sets:
          typeof item.sets === "number" && Number.isInteger(item.sets) && item.sets >= 1 && item.sets <= 12
            ? item.sets
            : 3,
        reps: typeof item.reps === "string" && item.reps ? item.reps : "10–12",
        rest:
          typeof item.rest === "number" && Number.isFinite(item.rest) && item.rest >= 30 && item.rest <= 300
            ? Math.round(item.rest)
            : 90,
        rir: typeof item.rir === "string" && item.rir ? item.rir : "1–2",
        unit: typeof item.unit === "string" ? item.unit : undefined,
        cue: typeof item.cue === "string" ? item.cue : "",
        primaryMuscles,
        secondaryMuscles,
      }
    })
    .filter((c): c is UserCustomExercise => c !== null)
}

function sanitizeAppliedPatches(raw: unknown): AppliedPatchRecord[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item): AppliedPatchRecord | null => {
      if (
        typeof item.id !== "string" ||
        typeof item.appliedAt !== "string" ||
        !isRecord(item.patch) ||
        !isRecord(item.previousSnapshot)
      ) {
        return null
      }
      const snap = item.previousSnapshot
      const patchObj = item.patch
      if (patchObj.version !== 1 || typeof patchObj.summary !== "string") return null
      const patchProfile = parseProfileId(patchObj.profileId)
      if (!patchProfile) return null

      return {
        id: item.id,
        appliedAt: item.appliedAt,
        patch: {
          version: 1,
          profileId: patchProfile,
          summary: patchObj.summary,
          slotChanges: Array.isArray(patchObj.slotChanges)
            ? (patchObj.slotChanges as AppliedPatchRecord["patch"]["slotChanges"])
            : undefined,
          nutrition: isRecord(patchObj.nutrition)
            ? {
                kcalDelta:
                  typeof patchObj.nutrition.kcalDelta === "number"
                    ? patchObj.nutrition.kcalDelta
                    : undefined,
                coachTip:
                  typeof patchObj.nutrition.coachTip === "string"
                    ? patchObj.nutrition.coachTip
                    : undefined,
              }
            : undefined,
          weeklyFocus: Array.isArray(patchObj.weeklyFocus)
            ? patchObj.weeklyFocus.filter((x): x is string => typeof x === "string")
            : undefined,
        },
        previousSnapshot: {
          selections: sanitizeStringRecord(snap.selections),
          overrides: sanitizeOverrides(snap.overrides),
          myWeights: sanitizeStringRecord(snap.myWeights),
          nutritionOverride: isRecord(snap.nutritionOverride)
            ? {
                kcalDelta:
                  typeof snap.nutritionOverride.kcalDelta === "number"
                    ? snap.nutritionOverride.kcalDelta
                    : undefined,
                coachTip:
                  typeof snap.nutritionOverride.coachTip === "string"
                    ? snap.nutritionOverride.coachTip
                    : undefined,
                updatedAt:
                  typeof snap.nutritionOverride.updatedAt === "string"
                    ? snap.nutritionOverride.updatedAt
                    : undefined,
              }
            : undefined,
          weeklyFocus: Array.isArray(snap.weeklyFocus)
            ? snap.weeklyFocus.filter((x): x is string => typeof x === "string")
            : [],
        },
      }
    })
    .filter((rec): rec is AppliedPatchRecord => rec !== null)
}

export function sanitizeProfileState(
  profileId: ProfileId,
  raw: unknown,
): ProfileState {
  const def = createDefaultProfileState(profileId)
  if (!isRecord(raw)) return def

  const measurements = sanitizeMeasurements(raw.measurements, def.measurements)
  const rawHistory = Array.isArray(raw.measurementsHistory) ? raw.measurementsHistory : []
  const history: MeasurementEntry[] = rawHistory
    .filter((entry): entry is Record<string, unknown> => isRecord(entry))
    .map((entry, idx) => ({
      id: typeof entry.id === "string" ? entry.id : `m_${profileId}_${idx}`,
      profileId,
      date: typeof entry.date === "string" ? entry.date : todayIsoDate(),
      isBaseline: entry.isBaseline === true,
      note: typeof entry.note === "string" ? entry.note : undefined,
      values: sanitizeMeasurements(entry.values, measurements),
    }))

  const finalHistory: MeasurementEntry[] =
    history.length > 0
      ? history
      : [
          {
            id: `baseline_${profileId}`,
            profileId,
            date: todayIsoDate(),
            isBaseline: true,
            note: "Исходные замеры",
            values: { ...measurements },
          },
        ]

  const selections = {
    ...def.selections,
    ...sanitizeStringRecord(raw.selections),
  }

  const nutritionOverride = isRecord(raw.nutritionOverride)
    ? {
        kcalDelta:
          typeof raw.nutritionOverride.kcalDelta === "number" &&
          Number.isFinite(raw.nutritionOverride.kcalDelta)
            ? raw.nutritionOverride.kcalDelta
            : undefined,
        coachTip:
          typeof raw.nutritionOverride.coachTip === "string"
            ? raw.nutritionOverride.coachTip
            : undefined,
        updatedAt:
          typeof raw.nutritionOverride.updatedAt === "string"
            ? raw.nutritionOverride.updatedAt
            : undefined,
      }
    : undefined

  return {
    day: parseDay(raw.day),
    level: parseLevel(raw.level),
    measureMode: parseMeasureMode(raw.measureMode),
    selections,
    myWeights: sanitizeStringRecord(raw.myWeights),
    overrides: sanitizeOverrides(raw.overrides),
    customExercises: sanitizeCustomExercises(raw.customExercises),
    activeDraft: sanitizeActiveDraft(raw.activeDraft),
    workoutLogs: sanitizeWorkoutLogs(raw.workoutLogs, profileId),
    measurements,
    measurementsHistory: finalHistory,
    activities: sanitizeActivities(raw.activities, profileId),
    nutritionOverride,
    weeklyFocus: Array.isArray(raw.weeklyFocus)
      ? raw.weeklyFocus.filter((item): item is string => typeof item === "string")
      : [],
    appliedPatches: sanitizeAppliedPatches(raw.appliedPatches),
  }
}

export function migrateLegacyState(
  rawV2: string | null,
  rawV1: string | null,
  hashProfile: ProfileId | null = null,
): AppState | null {
  if (rawV2) {
    try {
      const parsed: unknown = JSON.parse(rawV2)
      if (isRecord(parsed)) {
        const rawProfiles = isRecord(parsed.profiles) ? parsed.profiles : {}
        const dimaRaw = rawProfiles.dima ?? rawProfiles.me
        const zhenyaRaw = rawProfiles.zhenya
        const activeFromData = parseProfileId(parsed.activeProfile) ?? "dima"
        return {
          version: 3,
          theme: parseTheme(parsed.theme),
          activeProfile: hashProfile ?? activeFromData,
          profiles: {
            dima: sanitizeProfileState("dima", dimaRaw),
            zhenya: sanitizeProfileState("zhenya", zhenyaRaw),
          },
        }
      }
    } catch {
      // ignore corrupt legacy v2
    }
  }

  if (rawV1) {
    try {
      const parsed: unknown = JSON.parse(rawV1)
      if (isRecord(parsed)) {
        return {
          version: 3,
          theme: parseTheme(parsed.theme),
          activeProfile: hashProfile ?? "dima",
          profiles: {
            dima: sanitizeProfileState("dima", parsed),
            zhenya: createDefaultProfileState("zhenya"),
          },
        }
      }
    } catch {
      // ignore corrupt legacy v1
    }
  }

  return null
}

export function sanitizeAppState(
  raw: unknown,
  hashProfile: ProfileId | null = null,
): AppState {
  if (!isRecord(raw)) {
    return createDefaultAppState(hashProfile ?? "dima")
  }
  const rawProfiles = isRecord(raw.profiles) ? raw.profiles : {}
  const dimaRaw = rawProfiles.dima ?? rawProfiles.me
  const zhenyaRaw = rawProfiles.zhenya
  const activeFromData = parseProfileId(raw.activeProfile) ?? "dima"

  return {
    version: 3,
    theme: parseTheme(raw.theme),
    activeProfile: hashProfile ?? activeFromData,
    profiles: {
      dima: sanitizeProfileState("dima", dimaRaw),
      zhenya: sanitizeProfileState("zhenya", zhenyaRaw),
    },
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"))
  })
}

async function readIdbRoot(): Promise<unknown | null> {
  const db = await openDb()
  try {
    return await new Promise<unknown | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly")
      const store = tx.objectStore(STORE_NAME)
      const req = store.get(ROOT_KEY)
      req.onsuccess = () => resolve(req.result ?? null)
      req.onerror = () => reject(req.error ?? new Error("Failed to read IndexedDB"))
    })
  } finally {
    db.close()
  }
}

async function writeIdbRoot(state: AppState): Promise<void> {
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite")
      const store = tx.objectStore(STORE_NAME)
      const req = store.put(state, ROOT_KEY)
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error ?? new Error("Failed to write IndexedDB"))
    })
  } finally {
    db.close()
  }
}

function safeLocalGet(key: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeLocalSet(key: string, value: string): void {
  try {
    if (typeof localStorage === "undefined") return
    localStorage.setItem(key, value)
  } catch {
    // ignore quota / restricted Safari errors
  }
}

export function getHashProfile(): ProfileId | null {
  if (typeof window === "undefined") return null
  const clean = window.location.hash.replace("#", "").trim().toLowerCase()
  return parseProfileId(clean)
}

export async function loadAppState(): Promise<AppState> {
  const hashProfile = getHashProfile()

  try {
    const idbData = await readIdbRoot()
    if (idbData !== null) {
      const state = sanitizeAppState(idbData, hashProfile)
      memoryFallback = state
      return state
    }
  } catch {
    // fall through to localStorage / memory
  }

  const fallbackRaw = safeLocalGet(FALLBACK_STORAGE_KEY)
  if (fallbackRaw) {
    try {
      const parsed: unknown = JSON.parse(fallbackRaw)
      const state = sanitizeAppState(parsed, hashProfile)
      memoryFallback = state
      await saveAppState(state)
      return state
    } catch {
      // ignore corrupt fallback
    }
  }

  const migrated = migrateLegacyState(
    safeLocalGet(LEGACY_KEY_V2),
    safeLocalGet(LEGACY_KEY_V1),
    hashProfile,
  )
  if (migrated) {
    memoryFallback = migrated
    await saveAppState(migrated)
    return migrated
  }

  if (memoryFallback) {
    return hashProfile
      ? { ...memoryFallback, activeProfile: hashProfile }
      : memoryFallback
  }

  const fresh = createDefaultAppState(hashProfile ?? "dima")
  memoryFallback = fresh
  await saveAppState(fresh)
  return fresh
}

export async function saveAppState(state: AppState): Promise<void> {
  memoryFallback = state
  try {
    await writeIdbRoot(state)
  } catch {
    // fallback handled below
  }
  safeLocalSet(FALLBACK_STORAGE_KEY, JSON.stringify(state))
}
