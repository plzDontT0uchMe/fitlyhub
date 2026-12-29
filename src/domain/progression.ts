import type {
  ActiveWorkoutExercise,
  ExerciseDef,
  LevelKey,
  ProfileId,
  WorkoutLog,
} from "../types/models"

export interface RepRangeInfo {
  min: number
  max: number
  perSide: boolean
  isTime: boolean
}

export interface ProgressionTip {
  kind: "upgrade" | "focus" | "start"
  badge: string
  detail: string
  suggestedWeightKg?: number
}

export function formatRest(sec: number): string {
  if (sec < 100) return `${sec} сек`
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return s === 0 ? `${m} мин` : `${m}:${String(s).padStart(2, "0")}`
}

export function roundWeight(val: number, step: number): number {
  return Math.round(val / step) * step
}

export function getWeightStep(ex: Pick<ExerciseDef, "unit">): number {
  if (ex.unit && ex.unit.includes("×2")) return 1
  return 2.5
}

export function parseRepRange(reps: string): RepRangeInfo {
  const lower = reps.toLowerCase()
  const perSide = lower.includes("нога") || lower.includes("рука")
  const isTime = lower.includes("сек") || lower.includes("мин")
  const matches = reps.match(/\d+/g)
  if (!matches || matches.length === 0) {
    return { min: 10, max: 12, perSide, isTime }
  }
  const first = Number(matches[0])
  const second = matches.length >= 2 ? Number(matches[1]) : first
  return {
    min: Math.min(first, second),
    max: Math.max(first, second),
    perSide,
    isTime,
  }
}

export function computeEpley1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0
  if (reps === 1) return Math.round(weightKg * 10) / 10
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10
}

export function getScaledWeightText(
  ex: ExerciseDef,
  level: LevelKey,
  profileId: ProfileId,
  currentWeight: number,
  baseWeight: number,
): string {
  if (ex.bwText) return ex.bwText[level]
  if (!ex.w) return ex.unit ? `Рабочий вес (${ex.unit})` : "Свой вес"

  const factor =
    profileId === "dima"
      ? Math.max(0.85, Math.min(1.25, currentWeight / baseWeight))
      : 1
  const step = getWeightStep(ex)
  const range = ex.w[level]
  const rLo = Math.max(step, roundWeight(range[0] * factor, step))
  const rHi = Math.max(rLo + step, roundWeight(range[1] * factor, step))
  const unit = ex.unit ?? "кг"
  return `${rLo}–${rHi} ${unit}`
}

/**
 * Calculates total tonnage across completed working (non-warmup) sets.
 * For bilateral dumbbell entries ("кг ×2"), weightKg represents one dumbbell, so load is doubled.
 */
export function calculateTonnage(exercises: ActiveWorkoutExercise[]): number {
  const raw = exercises.reduce((total, ex) => {
    const multiplier = ex.unit && ex.unit.includes("×2") ? 2 : 1
    const exSum = ex.sets.reduce((sum, set) => {
      if (!set.completed || set.isWarmup) return sum
      if (set.weightKg === null || set.weightKg <= 0) return sum
      if (set.reps === null || set.reps <= 0) return sum
      return sum + set.weightKg * multiplier * set.reps
    }, 0)
    return total + exSum
  }, 0)
  return Math.round(raw * 10) / 10
}

export function countCompletedSets(exercises: ActiveWorkoutExercise[]): number {
  return exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((set) => set.completed && !set.isWarmup).length,
    0,
  )
}

export function getPreviousExerciseLog(
  workoutLogs: WorkoutLog[],
  exerciseId: string,
): { date: string; exercise: ActiveWorkoutExercise } | null {
  const sorted = [...workoutLogs].sort((a, b) =>
    b.date !== a.date ? b.date.localeCompare(a.date) : b.finishedAt.localeCompare(a.finishedAt),
  )
  for (const log of sorted) {
    const found = log.exercises.find(
      (ex) =>
        ex.exerciseId === exerciseId &&
        ex.sets.some((set) => set.completed && !set.isWarmup),
    )
    if (found) {
      return { date: log.date, exercise: found }
    }
  }
  return null
}

export function evaluateProgression(
  ex: ExerciseDef,
  previousLog: ActiveWorkoutExercise | null,
  targetSets?: number,
): ProgressionTip {
  const range = parseRepRange(ex.reps)
  if (!previousLog) {
    return {
      kind: "start",
      badge: "Первая запись",
      detail: `Ориентир: ${targetSets ?? ex.sets} × ${ex.reps}`,
    }
  }

  const workingSets = previousLog.sets.filter((set) => set.completed && !set.isWarmup)
  if (workingSets.length === 0) {
    return {
      kind: "start",
      badge: "Нет рабочих подх.",
      detail: `Ориентир: ${targetSets ?? ex.sets} × ${ex.reps}`,
    }
  }

  if (range.isTime) {
    return {
      kind: "focus",
      badge: "Контроль времени",
      detail: `Цель: ${ex.reps}`,
    }
  }

  const requiredSets = Math.max(1, targetSets ?? ex.sets)
  const weights = workingSets
    .map((set) => set.weightKg)
    .filter((w): w is number => w !== null && w > 0)
  const topWeight = weights.length > 0 ? Math.max(...weights) : 0
  const step = getWeightStep(ex)

  const qualifyingSets =
    topWeight > 0
      ? workingSets.filter(
          (set) =>
            (set.weightKg ?? 0) >= topWeight &&
            set.reps !== null &&
            set.reps >= range.max &&
            (set.rir === null || set.rir >= 0),
        )
      : workingSets.filter(
          (set) =>
            set.reps !== null &&
            set.reps >= range.max &&
            (set.rir === null || set.rir >= 0),
        )

  if (qualifyingSets.length >= requiredSets) {
    const stepText = step === 1 ? "+1 кг" : "+2.5 кг"
    const suggested = topWeight > 0 ? Math.round((topWeight + step) * 10) / 10 : undefined
    return {
      kind: "upgrade",
      badge: topWeight > 0 ? `🔥 Пора ${stepText}` : "🔥 Можно усложнить",
      detail:
        suggested !== undefined
          ? `Все ${qualifyingSets.length} подх. с ${topWeight} ${ex.unit ?? "кг"} ≥ ${range.max} повт. Пробуй ${suggested} ${ex.unit ?? "кг"}`
          : `Все ${qualifyingSets.length} подх. ≥ ${range.max} повт. — добавь нагрузку`,
      suggestedWeightKg: suggested,
    }
  }

  const allDoneHitMax = workingSets.every(
    (set) => set.reps !== null && set.reps >= range.max,
  )
  if (workingSets.length < requiredSets && allDoneHitMax) {
    return {
      kind: "focus",
      badge: `Цель: ${requiredSets}×${range.max}`,
      detail: `Выполнено ${workingSets.length}/${requiredSets} подх. на макс. повторах`,
    }
  }

  const minRepsDone = Math.min(
    ...workingSets.map((set) => set.reps ?? 0),
  )
  const nextTarget = Math.min(range.max, Math.max(range.min, minRepsDone + 1))
  return {
    kind: "focus",
    badge: `Цель: ${nextTarget} повт.`,
    detail:
      topWeight > 0
        ? `Держи ${topWeight} ${ex.unit ?? "кг"} и доведи все подходы до ${range.max}`
        : `Доведи все подходы до ${range.max} повторов`,
  }
}

export function detectWorkoutPRs(
  workout: Pick<WorkoutLog, "exercises">,
  previousWorkouts: WorkoutLog[],
): string[] {
  const prs: string[] = []

  for (const ex of workout.exercises) {
    const curSets = ex.sets.filter(
      (set) =>
        set.completed &&
        !set.isWarmup &&
        set.weightKg !== null &&
        set.weightKg > 0 &&
        set.reps !== null &&
        set.reps > 0,
    )
    if (curSets.length === 0) continue

    const prevSets = previousWorkouts.flatMap((log) =>
      log.exercises
        .filter((item) => item.exerciseId === ex.exerciseId)
        .flatMap((item) =>
          item.sets.filter(
            (set) =>
              set.completed &&
              !set.isWarmup &&
              set.weightKg !== null &&
              set.weightKg > 0 &&
              set.reps !== null &&
              set.reps > 0,
          ),
        ),
    )
    if (prevSets.length === 0) continue

    const curMaxWeight = Math.max(...curSets.map((s) => s.weightKg ?? 0))
    const prevMaxWeight = Math.max(...prevSets.map((s) => s.weightKg ?? 0))

    const curMax1RM = Math.max(...curSets.map((s) => computeEpley1RM(s.weightKg ?? 0, s.reps ?? 0)))
    const prevMax1RM = Math.max(...prevSets.map((s) => computeEpley1RM(s.weightKg ?? 0, s.reps ?? 0)))

    const curBestVol = Math.max(...curSets.map((s) => (s.weightKg ?? 0) * (s.reps ?? 0)))
    const prevBestVol = Math.max(...prevSets.map((s) => (s.weightKg ?? 0) * (s.reps ?? 0)))

    if (curMaxWeight > prevMaxWeight) {
      prs.push(`${ex.exerciseName}: рекорд веса ${curMaxWeight} ${ex.unit ?? "кг"}`)
    } else if (curMax1RM > prevMax1RM + 0.4) {
      prs.push(`${ex.exerciseName}: рекорд e1RM ${curMax1RM} ${ex.unit ?? "кг"}`)
    } else if (curBestVol > prevBestVol) {
      prs.push(`${ex.exerciseName}: рекорд объема подхода`)
    }
  }

  return prs
}

export function getExerciseHistory(
  workoutLogs: WorkoutLog[],
  exerciseId: string,
  limit = 5,
): Array<{
  date: string
  day: string
  sets: ActiveWorkoutExercise["sets"]
  bestWeight: number
  best1RM: number
}> {
  const sorted = [...workoutLogs].sort((a, b) =>
    b.date !== a.date ? b.date.localeCompare(a.date) : b.finishedAt.localeCompare(a.finishedAt),
  )
  const items: Array<{
    date: string
    day: string
    sets: ActiveWorkoutExercise["sets"]
    bestWeight: number
    best1RM: number
  }> = []

  for (const log of sorted) {
    const match = log.exercises.find(
      (ex) =>
        ex.exerciseId === exerciseId &&
        ex.sets.some((set) => set.completed && !set.isWarmup),
    )
    if (!match) continue
    const completed = match.sets.filter((set) => set.completed && !set.isWarmup)
    const bestWeight = completed.reduce((max, s) => Math.max(max, s.weightKg ?? 0), 0)
    const best1RM = completed.reduce(
      (max, s) => Math.max(max, computeEpley1RM(s.weightKg ?? 0, s.reps ?? 0)),
      0,
    )
    items.push({
      date: log.date,
      day: log.day,
      sets: completed,
      bestWeight,
      best1RM,
    })
    if (items.length >= limit) break
  }

  return items
}

function formatLocalIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function computeStreak(activeDates: Set<string>, todayStr?: string): number {
  const today = todayStr ?? formatLocalIsoDate(new Date())
  const sorted = Array.from(activeDates)
    .filter((d) => d <= today)
    .sort()
    .reverse()
  if (sorted.length === 0) return 0

  const yesterdayDate = new Date(`${today}T12:00:00`)
  yesterdayDate.setDate(yesterdayDate.getDate() - 1)
  const yesterday = formatLocalIsoDate(yesterdayDate)

  if (sorted[0] !== today && sorted[0] !== yesterday) return 0

  let streak = 1
  const cursor = new Date(`${sorted[0]}T12:00:00`)
  for (let i = 1; i < sorted.length; i++) {
    cursor.setDate(cursor.getDate() - 1)
    const expected = formatLocalIsoDate(cursor)
    if (sorted[i] === expected) {
      streak += 1
    } else {
      break
    }
  }
  return streak
}

export function recomputeWorkoutsPRs(logs: WorkoutLog[]): WorkoutLog[] {
  const chronological = [...logs].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date)
    if (a.finishedAt !== b.finishedAt) return a.finishedAt.localeCompare(b.finishedAt)
    return a.id.localeCompare(b.id)
  })
  const prById = new Map<string, string[]>()
  for (let i = 0; i < chronological.length; i++) {
    const current = chronological[i]
    const previous = chronological.slice(0, i)
    prById.set(current.id, detectWorkoutPRs(current, previous))
  }
  return logs.map((w) => ({
    ...w,
    prs: prById.get(w.id) ?? [],
  }))
}

export function syncMyWeightsFromLogs(
  logs: WorkoutLog[],
  existingWeights: Record<string, string>,
  affectedExerciseIds?: Set<string>,
): Record<string, string> {
  const sortedDesc = [...logs].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date)
    return b.finishedAt.localeCompare(a.finishedAt)
  })

  const latestWeightByEx = new Map<string, number>()
  for (const log of sortedDesc) {
    for (const ex of log.exercises) {
      if (latestWeightByEx.has(ex.exerciseId)) continue
      const weights = ex.sets
        .filter(
          (s) =>
            s.completed &&
            !s.isWarmup &&
            s.weightKg !== null &&
            s.weightKg > 0 &&
            (s.reps === null || s.reps > 0),
        )
        .map((s) => s.weightKg as number)
      if (weights.length > 0) {
        latestWeightByEx.set(ex.exerciseId, Math.max(...weights))
      }
    }
  }

  const nextWeights = { ...existingWeights }
  if (affectedExerciseIds) {
    for (const exId of affectedExerciseIds) {
      const latest = latestWeightByEx.get(exId)
      if (latest !== undefined) {
        nextWeights[exId] = String(latest)
      } else {
        delete nextWeights[exId]
      }
    }
    return nextWeights
  }

  for (const [exId, weight] of latestWeightByEx.entries()) {
    nextWeights[exId] = String(weight)
  }
  return nextWeights
}
