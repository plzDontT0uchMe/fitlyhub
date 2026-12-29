import { EQUIPMENT_LABELS_RU, getExerciseGuide } from "../data/exercise-guides"
import { MUSCLE_LABELS_RU, getExerciseMedia } from "../data/exercise-media"
import { PROFILES, getSlotOptions } from "../data/profiles"
import type {
  DayKey,
  ExerciseDef,
  ExerciseDifficulty,
  ExerciseGuide,
  ExerciseMedia,
  MuscleKey,
  ProfileConfig,
  ProfileId,
  ProfileState,
  WorkoutLog,
} from "../types/models"
import {
  calculateTonnage,
  computeEpley1RM,
  countCompletedSets,
  getWeightStep,
  parseRepRange,
  roundWeight,
} from "./progression"

const STANDARD_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const

export interface BarbellPlateCount {
  weight: number
  count: number
}

export interface BarbellPlatePlan {
  barKg: number
  targetKg: number
  achievableKg: number
  remainderKg: number
  platesPerSide: BarbellPlateCount[]
}

export function calculateBarbellPlates(
  targetKg: number,
  barKg = 20,
): BarbellPlatePlan | null {
  if (
    !Number.isFinite(targetKg) ||
    !Number.isFinite(barKg) ||
    barKg <= 0 ||
    targetKg < barKg
  ) {
    return null
  }

  let remainingPerSideCents = Math.round(((targetKg - barKg) / 2) * 100)
  const platesPerSide: BarbellPlateCount[] = []
  let loadedPerSideCents = 0

  for (const weight of STANDARD_PLATES_KG) {
    const plateCents = Math.round(weight * 100)
    const count = Math.floor(remainingPerSideCents / plateCents)
    if (count > 0) {
      platesPerSide.push({ weight, count })
      loadedPerSideCents += count * plateCents
      remainingPerSideCents -= count * plateCents
    }
  }

  const achievableKg = Math.round((barKg + (loadedPerSideCents * 2) / 100) * 100) / 100
  const remainderKg = Math.round((targetKg - achievableKg) * 100) / 100

  return {
    barKg,
    targetKg,
    achievableKg,
    remainderKg,
    platesPerSide,
  }
}

export type WarmupStepCategory = "cardio" | "mobility" | "ramp"

export interface WarmupStep {
  id: string
  label: string
  detail: string
  category: WarmupStepCategory
  weightKg?: number
  reps?: string
}

const DAY_MOBILITY_STEPS: Record<DayKey, Array<{ label: string; detail: string }>> = {
  A: [
    {
      label: "Тазобедренные суставы и таз (1.5 мин)",
      detail:
        "Круговые вращения тазом, махи ногой вперёд-назад и 8–10 плавных приседаний с собственным весом.",
    },
    {
      label: "Грудной отдел и плечи (1.5 мин)",
      detail:
        "Вращения плечами, сведение-разведение лопаток и раскрытие грудной клетки с резинкой или без веса.",
    },
  ],
  B: [
    {
      label: "Тазобедренный шарнир и задняя цепь (1.5 мин)",
      detail:
        "10–12 пустых наклонов тазом назад с ровной спиной и мягкими коленями для активации ягодиц и бёдер.",
    },
    {
      label: "Плечевой пояс и лопатки (1.5 мин)",
      detail:
        "Круговые вращения в плечах, подъёмы рук вверх у стены (wall slides) и разминка локтей.",
    },
  ],
  C: [
    {
      label: "Голеностоп, колени и ягодицы (1.5 мин)",
      detail:
        "Перекаты стопы, 8–10 мягких выпадов на месте и активация ягодиц в полуприседе.",
    },
    {
      label: "Верх спины и запястья (1.5 мин)",
      detail:
        "Разведения рук на заднюю дельту, вращения кистями и мягкие скручивания грудного отдела.",
    },
  ],
}

export function buildWarmupPlan(
  day: DayKey,
  firstExercise: ExerciseDef,
  targetWeightKg: number | null,
): WarmupStep[] {
  const steps: WarmupStep[] = [
    {
      id: "warmup_cardio",
      label: "Лёгкий разогрев (4 мин)",
      detail:
        "Быстрая ходьба, эллипс, велотренажёр или динамичная ходьба на месте до лёгкого тепла.",
      category: "cardio",
    },
  ]

  const mobilityList = DAY_MOBILITY_STEPS[day]
  mobilityList.forEach((item, idx) => {
    steps.push({
      id: `warmup_mob_${day}_${idx + 1}`,
      label: item.label,
      detail: item.detail,
      category: "mobility",
    })
  })

  const repRange = parseRepRange(firstExercise.reps)
  const guide = getExerciseGuide(firstExercise.id)
  const isBodyweightOrCardio =
    repRange.isTime ||
    guide.mechanic === "cardio" ||
    (Boolean(firstExercise.bwText) && !firstExercise.w)

  if (
    !isBodyweightOrCardio &&
    targetWeightKg !== null &&
    Number.isFinite(targetWeightKg) &&
    targetWeightKg > 0
  ) {
    const step = getWeightStep(firstExercise)
    const unit = firstExercise.unit ?? "кг"
    const candidates: Array<{ pct: number; reps: string; mult: number }> = [
      { pct: 50, reps: "8", mult: 0.5 },
      { pct: 70, reps: "5", mult: 0.7 },
      { pct: 85, reps: "2–3", mult: 0.85 },
    ]

    const seenWeights = new Set<number>()
    const rampSteps: WarmupStep[] = []
    for (const c of candidates) {
      const w = roundWeight(targetWeightKg * c.mult, step)
      if (w < step || w >= targetWeightKg || seenWeights.has(w)) continue
      seenWeights.add(w)
      rampSteps.push({
        id: `warmup_ramp_${c.pct}`,
        label: `Подводящий подход ${rampSteps.length + 1}: ${w} ${unit} × ${c.reps}`,
        detail: `${firstExercise.name} (~${c.pct}% от рабочего веса ${targetWeightKg} ${unit}) — спокойно, без усталости.`,
        category: "ramp",
        weightKg: w,
        reps: c.reps,
      })
    }

    if (rampSteps.length > 0) {
      steps.push(...rampSteps)
    } else {
      steps.push({
        id: "warmup_ramp_light",
        label: "Подводящий подход: лёгкий вес × 8–10",
        detail: `${firstExercise.name} — 1–2 спокойных подхода на отработку траектории перед рабочим весом.`,
        category: "ramp",
        reps: "8–10",
      })
    }
  }

  return steps
}

export interface ExerciseStrengthRecord {
  exerciseId: string
  exerciseName: string
  unit: string
  bestWeight: number
  bestWeightDate: string
  best1RM: number
  best1RMDate: string
  sessionsCount: number
}

export interface StrengthSummary {
  totalWorkouts: number
  totalTonnageKg: number
  totalSets: number
  uniqueExercises: number
  records: ExerciseStrengthRecord[]
}

function compareLogsChrono(a: WorkoutLog, b: WorkoutLog): number {
  if (a.date !== b.date) return a.date.localeCompare(b.date)
  if (a.finishedAt !== b.finishedAt) return a.finishedAt.localeCompare(b.finishedAt)
  return a.id.localeCompare(b.id)
}

export function collectStrengthSummary(logs: WorkoutLog[]): StrengthSummary {
  const chronological = [...logs].sort(compareLogsChrono)
  let totalTonnageKg = 0
  let totalSets = 0

  const performedExerciseIds = new Set<string>()
  const recordMap = new Map<
    string,
    {
      exerciseId: string
      exerciseName: string
      unit: string
      bestWeight: number
      bestWeightDate: string
      best1RM: number
      best1RMDate: string
      sessionIds: Set<string>
    }
  >()

  for (const log of chronological) {
    const logTonnage =
      log.totalTonnageKg > 0 || log.exercises.length === 0
        ? log.totalTonnageKg
        : calculateTonnage(log.exercises)
    const logSets =
      log.totalSets > 0 || log.exercises.length === 0
        ? log.totalSets
        : countCompletedSets(log.exercises)

    totalTonnageKg += logTonnage
    totalSets += logSets

    for (const ex of log.exercises) {
      const workingSets = ex.sets.filter((set) => set.completed && !set.isWarmup)
      if (workingSets.length === 0) continue

      performedExerciseIds.add(ex.exerciseId)

      const weightedSets = workingSets.filter(
        (set) => set.weightKg !== null && set.weightKg > 0,
      )
      if (weightedSets.length === 0) continue

      const existing = recordMap.get(ex.exerciseId) ?? {
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        unit: ex.unit ?? "кг",
        bestWeight: 0,
        bestWeightDate: "",
        best1RM: 0,
        best1RMDate: "",
        sessionIds: new Set<string>(),
      }

      existing.exerciseName = ex.exerciseName
      if (ex.unit) existing.unit = ex.unit
      existing.sessionIds.add(log.id)

      for (const set of weightedSets) {
        const w = set.weightKg as number
        if (w > existing.bestWeight) {
          existing.bestWeight = w
          existing.bestWeightDate = log.date
        }
        if (set.reps !== null && set.reps > 0) {
          const e1rm = computeEpley1RM(w, set.reps)
          if (e1rm > existing.best1RM) {
            existing.best1RM = e1rm
            existing.best1RMDate = log.date
          }
        }
      }

      recordMap.set(ex.exerciseId, existing)
    }
  }

  const records: ExerciseStrengthRecord[] = Array.from(recordMap.values())
    .map((entry) => ({
      exerciseId: entry.exerciseId,
      exerciseName: entry.exerciseName,
      unit: entry.unit,
      bestWeight: entry.bestWeight,
      bestWeightDate: entry.bestWeightDate,
      best1RM: entry.best1RM,
      best1RMDate: entry.best1RMDate,
      sessionsCount: entry.sessionIds.size,
    }))
    .sort((a, b) => {
      if (b.best1RM !== a.best1RM) return b.best1RM - a.best1RM
      if (b.bestWeight !== a.bestWeight) return b.bestWeight - a.bestWeight
      return b.sessionsCount - a.sessionsCount
    })

  return {
    totalWorkouts: logs.length,
    totalTonnageKg: Math.round(totalTonnageKg * 10) / 10,
    totalSets,
    uniqueExercises: performedExerciseIds.size,
    records,
  }
}

export interface ExerciseTrendPoint {
  date: string
  value: number
}

export interface ExerciseTrendSeries {
  weightPoints: ExerciseTrendPoint[]
  e1rmPoints: ExerciseTrendPoint[]
  unit: string
}

export function collectExerciseTrendSeries(
  logs: WorkoutLog[],
  exerciseId: string,
): ExerciseTrendSeries {
  const chronological = [...logs].sort(compareLogsChrono)
  const weightPoints: ExerciseTrendPoint[] = []
  const e1rmPoints: ExerciseTrendPoint[] = []
  let unit = "кг"

  for (const log of chronological) {
    const matching = log.exercises.filter((ex) => ex.exerciseId === exerciseId)
    if (matching.length === 0) continue

    let sessionMaxWeight = 0
    let sessionMax1RM = 0

    for (const ex of matching) {
      if (ex.unit) unit = ex.unit
      for (const set of ex.sets) {
        if (!set.completed || set.isWarmup) continue
        if (set.weightKg === null || set.weightKg <= 0) continue
        if (set.weightKg > sessionMaxWeight) {
          sessionMaxWeight = set.weightKg
        }
        if (set.reps !== null && set.reps > 0) {
          const e1rm = computeEpley1RM(set.weightKg, set.reps)
          if (e1rm > sessionMax1RM) {
            sessionMax1RM = e1rm
          }
        }
      }
    }

    if (sessionMaxWeight > 0) {
      weightPoints.push({ date: log.date, value: sessionMaxWeight })
    }
    if (sessionMax1RM > 0) {
      e1rmPoints.push({ date: log.date, value: sessionMax1RM })
    }
  }

  return {
    weightPoints,
    e1rmPoints,
    unit,
  }
}

export interface ExerciseLibraryFilters {
  query: string
  difficulty: ExerciseDifficulty | "all"
  muscle: MuscleKey | "all"
  includeOtherProfile?: boolean
}

export interface ExerciseLibraryItem {
  id: string
  name: string
  slotMuscle: string
  profileId: ProfileId
  exercise: ExerciseDef
  media: ExerciseMedia | null
  guide: ExerciseGuide
}

function normalizeRuSearch(value: string): string {
  return value.toLowerCase().replace(/ё/g, "е").trim()
}

export function filterExerciseLibrary(
  profileCfg: ProfileConfig,
  profileState: ProfileState,
  filters: ExerciseLibraryFilters,
): ExerciseLibraryItem[] {
  const seenDbIds = new Set<string>()
  const seenIds = new Set<string>()
  const items: ExerciseLibraryItem[] = []
  const queryNorm = normalizeRuSearch(filters.query)

  const addCandidate = (
    exercise: ExerciseDef,
    slotMuscle: string,
    profileId: ProfileId,
    stateForMedia?: ProfileState,
  ) => {
    const media = getExerciseMedia(exercise.id, stateForMedia)
    const guide = getExerciseGuide(exercise.id, stateForMedia)

    if (filters.difficulty !== "all" && guide.difficulty !== filters.difficulty) {
      return
    }

    if (filters.muscle !== "all") {
      const hasMuscle =
        media !== null &&
        (media.primaryMuscles.includes(filters.muscle) ||
          media.secondaryMuscles.includes(filters.muscle))
      if (!hasMuscle) return
    }

    if (queryNorm.length > 0) {
      const primaryLabels = media
        ? media.primaryMuscles.map((m) => MUSCLE_LABELS_RU[m]).join(" ")
        : ""
      const haystack = normalizeRuSearch(
        `${exercise.name} ${slotMuscle} ${EQUIPMENT_LABELS_RU[guide.equipment]} ${primaryLabels}`,
      )
      if (!haystack.includes(queryNorm)) return
    }

    const dbKey = media?.dbId ?? ""
    if (dbKey) {
      if (seenDbIds.has(dbKey)) return
      seenDbIds.add(dbKey)
    } else {
      if (seenIds.has(exercise.id)) return
      seenIds.add(exercise.id)
    }

    items.push({
      id: exercise.id,
      name: exercise.name,
      slotMuscle,
      profileId,
      exercise,
      media,
      guide,
    })
  }

  for (const [slot, pool] of Object.entries(profileCfg.pools)) {
    const options = getSlotOptions(profileCfg, profileState, slot)
    for (const exercise of options) {
      addCandidate(exercise, pool.muscle, profileCfg.id, profileState)
    }
  }

  if (filters.includeOtherProfile) {
    const otherId: ProfileId = profileCfg.id === "dima" ? "zhenya" : "dima"
    const otherCfg = PROFILES[otherId]
    for (const pool of Object.values(otherCfg.pools)) {
      for (const exercise of pool.options) {
        addCandidate(exercise, pool.muscle, otherId)
      }
    }
  }

  return items
}
