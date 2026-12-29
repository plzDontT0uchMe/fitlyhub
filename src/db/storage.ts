import { PROFILES, getDefaultSelectionsFor } from "../data/profiles"
import type {
  AccentPreset,
  ActiveStepperSession,
  ActiveWorkoutDraft,
  ActiveWorkoutExercise,
  ActivityEntry,
  ActivityType,
  AiCoachSlotChange,
  AppState,
  AppliedPatchRecord,
  CustomExerciseOverride,
  DayKey,
  LevelKey,
  MeasureMode,
  MeasurementEntry,
  MeasurementValues,
  MuscleKey,
  NutritionOverride,
  PatchSnapshot,
  ProfileId,
  ProfileState,
  SetLog,
  StepperPace,
  ThemeMode,
  TouchedSlotSnapshot,
  UserCustomExercise,
  WorkoutLog,
} from "../types/models"

const DB_NAME = "fullbody_pro_db"
const DB_VERSION = 1
const STORE_NAME = "app_state"
const ROOT_KEY = "root"

export const DEFAULT_BASELINE_DATE = "2026-12-05"
export const LEGACY_KEY_V2 = "fb_plan_v2"
export const LEGACY_KEY_V1 = "fb_plan_v1"
export const FALLBACK_STORAGE_KEY = "fb_pro_state_v3"

let memoryFallback: AppState | null = null
let pendingSaveState: AppState | null = null
let saveDrainPromise: Promise<void> | null = null

export function todayIsoDate(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function defaultStepperGoalMin(profileId: ProfileId): number {
  return profileId === "zhenya" ? 60 : 30
}

export function createDefaultProfileState(profileId: ProfileId): ProfileState {
  const defaults = { ...PROFILES[profileId].defaultMeasurements }
  const baseline: MeasurementEntry = {
    id: `baseline_${profileId}`,
    profileId,
    date: DEFAULT_BASELINE_DATE,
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
    activeDrafts: {},
    workoutLogs: [],
    measurements: defaults,
    measurementsHistory: [baseline],
    activities: [],
    stepperGoalMin: defaultStepperGoalMin(profileId),
    activeStepper: null,
    nutritionOverride: undefined,
    weeklyFocus: [],
    appliedPatches: [],
  }
}

export function createDefaultAppState(initialProfile: ProfileId = "dima"): AppState {
  return {
    version: 3,
    theme: "dark",
    accentPreset: "auto",
    beginnerMode: false,
    soundEnabled: true,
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

export function parseAccentPreset(value: unknown): AccentPreset {
  if (
    value === "auto" ||
    value === "cobalt" ||
    value === "coral" ||
    value === "emerald" ||
    value === "amber"
  ) {
    return value
  }
  return "auto"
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

function sanitizeSingleOverride(raw: unknown): CustomExerciseOverride | null {
  if (!isRecord(raw)) return null
  const item: CustomExerciseOverride = {}
  if (typeof raw.sets === "number" && Number.isInteger(raw.sets) && raw.sets >= 1 && raw.sets <= 12) {
    item.sets = raw.sets
  }
  if (typeof raw.reps === "string" && raw.reps.trim().length > 0) {
    item.reps = raw.reps.trim()
  }
  if (typeof raw.rest === "number" && Number.isFinite(raw.rest) && raw.rest >= 15 && raw.rest <= 600) {
    item.rest = Math.round(raw.rest)
  }
  if (typeof raw.rir === "string" && raw.rir.trim().length > 0) {
    item.rir = raw.rir.trim()
  }
  if (typeof raw.coachNote === "string" && raw.coachNote.trim().length > 0) {
    item.coachNote = raw.coachNote.trim()
  }
  return Object.keys(item).length > 0 ? item : null
}

function sanitizeOverrides(raw: unknown): Record<string, CustomExerciseOverride> {
  if (!isRecord(raw)) return {}
  const out: Record<string, CustomExerciseOverride> = {}
  for (const [k, v] of Object.entries(raw)) {
    const item = sanitizeSingleOverride(v)
    if (item) {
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

const VALID_ACTIVITY_TYPES = new Set<ActivityType>([
  "stepper",
  "group_class",
  "posture",
  "steps",
  "cardio",
])

function parseActivityType(raw: unknown): ActivityType {
  if (
    raw === "stepper" ||
    raw === "group_class" ||
    raw === "posture" ||
    raw === "steps" ||
    raw === "cardio"
  ) {
    return VALID_ACTIVITY_TYPES.has(raw) ? raw : "cardio"
  }
  return "cardio"
}

function parseStepperPace(raw: unknown): StepperPace | null {
  if (raw === "easy" || raw === "normal" || raw === "brisk") return raw
  return null
}

function sanitizeStepperGoalMin(raw: unknown, profileId: ProfileId): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.min(180, Math.max(10, Math.round(raw)))
  }
  return defaultStepperGoalMin(profileId)
}

export function sanitizeStepperSession(raw: unknown): ActiveStepperSession | null {
  if (!isRecord(raw)) return null
  if (raw.status !== "running" && raw.status !== "paused") return null
  if (typeof raw.startedAt !== "string" || raw.startedAt.trim().length === 0) return null
  if (
    typeof raw.accumulatedSec !== "number" ||
    !Number.isFinite(raw.accumulatedSec) ||
    raw.accumulatedSec < 0
  ) {
    return null
  }
  const pace = parseStepperPace(raw.pace)
  if (!pace) return null

  if (raw.status === "running") {
    if (
      typeof raw.lastResumedAt !== "number" ||
      !Number.isFinite(raw.lastResumedAt) ||
      raw.lastResumedAt <= 0
    ) {
      return null
    }
    return {
      status: "running",
      startedAt: raw.startedAt,
      lastResumedAt: raw.lastResumedAt,
      accumulatedSec: raw.accumulatedSec,
      pace,
    }
  }

  if (
    raw.lastResumedAt !== null &&
    raw.lastResumedAt !== undefined &&
    (typeof raw.lastResumedAt !== "number" || !Number.isFinite(raw.lastResumedAt))
  ) {
    return null
  }

  return {
    status: "paused",
    startedAt: raw.startedAt,
    lastResumedAt: null,
    accumulatedSec: raw.accumulatedSec,
    pace,
  }
}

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
      const type = parseActivityType(item.type)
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

function sanitizeActiveDrafts(
  rawDrafts: unknown,
  rawLegacyDraft: unknown,
): Partial<Record<DayKey, ActiveWorkoutDraft>> {
  const out: Partial<Record<DayKey, ActiveWorkoutDraft>> = {}
  if (isRecord(rawDrafts)) {
    for (const day of ["A", "B", "C"] as DayKey[]) {
      const sanitized = sanitizeActiveDraft(rawDrafts[day])
      if (sanitized) {
        out[day] = { ...sanitized, day }
      }
    }
  }
  const legacy = sanitizeActiveDraft(rawLegacyDraft)
  if (legacy && !out[legacy.day]) {
    out[legacy.day] = legacy
  }
  return out
}

function sanitizeNutritionOverride(raw: unknown): NutritionOverride | undefined {
  if (!isRecord(raw)) return undefined
  const kcalDelta =
    typeof raw.kcalDelta === "number" && Number.isFinite(raw.kcalDelta)
      ? Math.round(raw.kcalDelta)
      : undefined
  const coachTip = typeof raw.coachTip === "string" ? raw.coachTip : undefined
  const updatedAt = typeof raw.updatedAt === "string" ? raw.updatedAt : undefined
  if (kcalDelta === undefined && coachTip === undefined && updatedAt === undefined) {
    return undefined
  }
  return { kcalDelta, coachTip, updatedAt }
}

function sanitizeSlotChanges(raw: unknown): AiCoachSlotChange[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: AiCoachSlotChange[] = []
  for (const el of raw) {
    if (!isRecord(el)) continue
    if (typeof el.slot !== "string" || el.slot.trim().length === 0) continue
    const ch: AiCoachSlotChange = { slot: el.slot.trim() }
    if (typeof el.selectExerciseId === "string" && el.selectExerciseId.trim().length > 0) {
      ch.selectExerciseId = el.selectExerciseId.trim()
    }
    if (
      typeof el.sets === "number" &&
      Number.isInteger(el.sets) &&
      el.sets >= 1 &&
      el.sets <= 12
    ) {
      ch.sets = el.sets
    }
    if (typeof el.reps === "string" && el.reps.trim().length > 0) {
      ch.reps = el.reps.trim()
    }
    if (
      typeof el.restSec === "number" &&
      Number.isFinite(el.restSec) &&
      el.restSec >= 15 &&
      el.restSec <= 600
    ) {
      ch.restSec = Math.round(el.restSec)
    }
    if (typeof el.rir === "string" && el.rir.trim().length > 0) {
      ch.rir = el.rir.trim()
    }
    if (
      typeof el.recommendedWeightKg === "number" &&
      Number.isFinite(el.recommendedWeightKg) &&
      el.recommendedWeightKg >= 0 &&
      el.recommendedWeightKg <= 500
    ) {
      ch.recommendedWeightKg = Math.round(el.recommendedWeightKg * 10) / 10
    }
    if (typeof el.coachNote === "string") {
      ch.coachNote = el.coachNote.trim()
    }
    out.push(ch)
  }
  return out.length > 0 ? out : undefined
}

function sanitizeTouchedSlots(raw: unknown): TouchedSlotSnapshot[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: TouchedSlotSnapshot[] = []
  for (const el of raw) {
    if (!isRecord(el)) continue
    if (typeof el.slot !== "string" || typeof el.prevTargetId !== "string") continue
    const prevOverrideExisted = el.prevOverrideExisted === true
    const prevOverride = prevOverrideExisted
      ? sanitizeSingleOverride(el.prevOverride) ?? undefined
      : undefined
    const prevMyWeightExisted = el.prevMyWeightExisted === true
    const prevMyWeight =
      prevMyWeightExisted && typeof el.prevMyWeight === "string"
        ? el.prevMyWeight
        : undefined
    out.push({
      slot: el.slot,
      prevSelection: typeof el.prevSelection === "string" ? el.prevSelection : undefined,
      prevTargetId: el.prevTargetId,
      prevOverrideExisted,
      prevOverride,
      prevMyWeightExisted,
      prevMyWeight,
    })
  }
  return out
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

      const nutritionRaw = isRecord(patchObj.nutrition) ? patchObj.nutrition : null
      const nutrition = nutritionRaw
        ? {
            kcalDelta:
              typeof nutritionRaw.kcalDelta === "number" &&
              Number.isFinite(nutritionRaw.kcalDelta)
                ? Math.round(nutritionRaw.kcalDelta)
                : undefined,
            coachTip:
              typeof nutritionRaw.coachTip === "string"
                ? nutritionRaw.coachTip
                : undefined,
          }
        : undefined

      const touchedSlots = sanitizeTouchedSlots(snap.touchedSlots)
      const previousSnapshot: PatchSnapshot = {
        touchedSlots,
        prevNutritionOverride: sanitizeNutritionOverride(
          snap.prevNutritionOverride ?? snap.nutritionOverride,
        ),
        prevWeeklyFocus: Array.isArray(snap.prevWeeklyFocus)
          ? snap.prevWeeklyFocus.filter((x): x is string => typeof x === "string")
          : Array.isArray(snap.weeklyFocus)
            ? snap.weeklyFocus.filter((x): x is string => typeof x === "string")
            : [],
        selections: isRecord(snap.selections) ? sanitizeStringRecord(snap.selections) : undefined,
        overrides: isRecord(snap.overrides) ? sanitizeOverrides(snap.overrides) : undefined,
        myWeights: isRecord(snap.myWeights) ? sanitizeStringRecord(snap.myWeights) : undefined,
        nutritionOverride: sanitizeNutritionOverride(snap.nutritionOverride),
        weeklyFocus: Array.isArray(snap.weeklyFocus)
          ? snap.weeklyFocus.filter((x): x is string => typeof x === "string")
          : undefined,
      }

      return {
        id: item.id,
        appliedAt: item.appliedAt,
        patch: {
          version: 1,
          profileId: patchProfile,
          summary: patchObj.summary,
          slotChanges: sanitizeSlotChanges(patchObj.slotChanges),
          nutrition,
          weeklyFocus: Array.isArray(patchObj.weeklyFocus)
            ? patchObj.weeklyFocus.filter((x): x is string => typeof x === "string")
            : undefined,
        },
        previousSnapshot,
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
            date: DEFAULT_BASELINE_DATE,
            isBaseline: true,
            note: "Исходные замеры",
            values: { ...measurements },
          },
        ]

  const selections = {
    ...def.selections,
    ...sanitizeStringRecord(raw.selections),
  }

  return {
    day: parseDay(raw.day),
    level: parseLevel(raw.level),
    measureMode: parseMeasureMode(raw.measureMode),
    selections,
    myWeights: sanitizeStringRecord(raw.myWeights),
    overrides: sanitizeOverrides(raw.overrides),
    customExercises: sanitizeCustomExercises(raw.customExercises),
    activeDrafts: sanitizeActiveDrafts(raw.activeDrafts, raw.activeDraft),
    workoutLogs: sanitizeWorkoutLogs(raw.workoutLogs, profileId),
    measurements,
    measurementsHistory: finalHistory,
    activities: sanitizeActivities(raw.activities, profileId),
    stepperGoalMin: sanitizeStepperGoalMin(raw.stepperGoalMin, profileId),
    activeStepper: sanitizeStepperSession(raw.activeStepper),
    nutritionOverride: sanitizeNutritionOverride(raw.nutritionOverride),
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
          accentPreset: parseAccentPreset(parsed.accentPreset),
          beginnerMode: parsed.beginnerMode === true,
          soundEnabled: typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : true,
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
          accentPreset: parseAccentPreset(parsed.accentPreset),
          beginnerMode: parsed.beginnerMode === true,
          soundEnabled: typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : true,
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
    accentPreset: parseAccentPreset(raw.accentPreset),
    beginnerMode: raw.beginnerMode === true,
    soundEnabled: typeof raw.soundEnabled === "boolean" ? raw.soundEnabled : true,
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
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error("IndexedDB open timed out"))
    }, 1500)

    const finish = (cb: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      cb()
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => {
      if (settled) {
        req.result.close()
        return
      }
      finish(() => resolve(req.result))
    }
    req.onerror = () =>
      finish(() => reject(req.error ?? new Error("Failed to open IndexedDB")))
    req.onblocked = () =>
      finish(() => reject(new Error("IndexedDB open blocked")))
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
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error("Failed to write IndexedDB"))
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write aborted"))
      store.put(state, ROOT_KEY)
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
  try {
    const idbData = await readIdbRoot()
    if (idbData !== null) {
      const hashProfile = getHashProfile()
      const state = sanitizeAppState(idbData, hashProfile)
      memoryFallback = state
      return state
    }
  } catch {
    // fall through to localStorage / memory
  }

  const hashProfile = getHashProfile()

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

export function saveAppState(state: AppState): Promise<void> {
  memoryFallback = state
  safeLocalSet(FALLBACK_STORAGE_KEY, JSON.stringify(state))
  pendingSaveState = state

  if (!saveDrainPromise) {
    saveDrainPromise = (async () => {
      while (pendingSaveState !== null) {
        const nextToWrite = pendingSaveState
        pendingSaveState = null
        try {
          await writeIdbRoot(nextToWrite)
        } catch {
          // localStorage and memoryFallback already updated
        }
      }
    })().finally(() => {
      saveDrainPromise = null
      if (pendingSaveState !== null) {
        void saveAppState(pendingSaveState)
      }
    })
  }

  return saveDrainPromise
}
