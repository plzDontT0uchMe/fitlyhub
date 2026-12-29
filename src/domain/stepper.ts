import type {
  ActiveStepperSession,
  ActivityEntry,
  StepperPace,
} from "../types/models"
import { computeStreak } from "./progression"

export interface StepperPaceMeta {
  label: string
  spm: number
  met: number
  bpmRange: string
}

export const STEPPER_PACES: Record<StepperPace, StepperPaceMeta> = {
  easy: { label: "Спокойный", spm: 55, met: 4.2, bpmRange: "115–125" },
  normal: { label: "Средний", spm: 68, met: 5.0, bpmRange: "122–135" },
  brisk: { label: "Бодрый", spm: 80, met: 6.0, bpmRange: "135–148" },
}

export interface DailyStepperSummary {
  completedMin: number
  completedSteps: number
  completedKcal: number
  sessionsCount: number
  goalMin: number
  pct: number
  remainingMin: number
  goalReached: boolean
}

export interface WeekStepperDay {
  date: string
  weekdayShort: string
  minutes: number
  pct: number
  goalReached: boolean
  isToday: boolean
}

export interface StepperStreakStats {
  goalStreak: number
  activeStreak: number
}

const WEEKDAYS_SHORT_RU = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]

function formatLocalIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function getStepperElapsedSec(
  session: ActiveStepperSession | null,
  nowMs: number,
): number {
  if (!session) return 0
  const base = Math.max(0, session.accumulatedSec)
  if (session.status === "paused" || session.lastResumedAt === null) {
    return base
  }
  return Math.max(0, base + (nowMs - session.lastResumedAt) / 1000)
}

export function formatStepperClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec))
  const hours = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
}

export function estimateStepperCalories(
  durationSec: number,
  weightKg: number,
  pace: StepperPace,
): number {
  if (durationSec <= 0 || weightKg <= 0) return 0
  const met = STEPPER_PACES[pace].met
  return Math.round((((met - 1) * 3.5 * weightKg) / 200) * (durationSec / 60))
}

export function estimateStepperSteps(
  durationSec: number,
  pace: StepperPace,
): number {
  if (durationSec <= 0) return 0
  return Math.round((durationSec / 60) * STEPPER_PACES[pace].spm)
}

export function getDailyStepperSummary(
  activities: ActivityEntry[],
  dateIso: string,
  goalMin: number,
): DailyStepperSummary {
  const safeGoal = Math.max(1, Math.round(goalMin))
  const matching = activities.filter(
    (a) => a.type === "stepper" && a.date === dateIso,
  )
  const completedMin = Math.round(
    matching.reduce((sum, a) => sum + (a.durationMin ?? 0), 0),
  )
  const completedSteps = Math.round(
    matching.reduce((sum, a) => sum + (a.steps ?? 0), 0),
  )
  const completedKcal = Math.round(
    matching.reduce((sum, a) => sum + (a.caloriesEst ?? 0), 0),
  )
  const pct = Math.min(100, Math.round((completedMin / safeGoal) * 100))
  const remainingMin = Math.max(0, safeGoal - completedMin)
  const goalReached = completedMin >= safeGoal

  return {
    completedMin,
    completedSteps,
    completedKcal,
    sessionsCount: matching.length,
    goalMin: safeGoal,
    pct,
    remainingMin,
    goalReached,
  }
}

export function getWeekStepperDays(
  activities: ActivityEntry[],
  anchorDateIso: string,
  goalMin: number,
): WeekStepperDay[] {
  const safeGoal = Math.max(1, Math.round(goalMin))
  const anchor = new Date(`${anchorDateIso}T12:00:00`)
  const dow = (anchor.getDay() + 6) % 7 // Monday = 0
  const monday = new Date(anchor.getTime())
  monday.setDate(anchor.getDate() - dow)

  const minutesByDate = new Map<string, number>()
  for (const act of activities) {
    if (act.type !== "stepper") continue
    const prev = minutesByDate.get(act.date) ?? 0
    minutesByDate.set(act.date, prev + (act.durationMin ?? 0))
  }

  const days: WeekStepperDay[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getTime())
    d.setDate(monday.getDate() + i)
    const date = formatLocalIsoDate(d)
    const minutes = Math.round(minutesByDate.get(date) ?? 0)
    const pct = Math.min(100, Math.round((minutes / safeGoal) * 100))
    days.push({
      date,
      weekdayShort: WEEKDAYS_SHORT_RU[i],
      minutes,
      pct,
      goalReached: minutes >= safeGoal,
      isToday: date === anchorDateIso,
    })
  }
  return days
}

export function computeStepperStreak(
  activities: ActivityEntry[],
  goalMin: number,
  todayIso: string,
): StepperStreakStats {
  const safeGoal = Math.max(1, Math.round(goalMin))
  const activeThreshold = Math.min(15, safeGoal)

  const minutesByDate = new Map<string, number>()
  for (const act of activities) {
    if (act.type !== "stepper") continue
    if (act.date > todayIso) continue
    const prev = minutesByDate.get(act.date) ?? 0
    minutesByDate.set(act.date, prev + (act.durationMin ?? 0))
  }

  const goalDates = new Set<string>()
  const activeDates = new Set<string>()
  for (const [date, minutes] of minutesByDate.entries()) {
    if (minutes >= safeGoal) goalDates.add(date)
    if (minutes >= activeThreshold) activeDates.add(date)
  }

  return {
    goalStreak: computeStreak(goalDates, todayIso),
    activeStreak: computeStreak(activeDates, todayIso),
  }
}

export function getStepperMilestoneCue(totalDailyMin: number): string {
  if (totalDailyMin < 15) {
    return "Ставь стопу полностью и дави через ПЯТКУ — так работают ягодицы, а икры (голень) не забиваются."
  }
  if (totalDailyMin < 30) {
    return "Держи легкий наклон корпуса вперед с прямой спиной, не переноси вес на руки/опору."
  }
  if (totalDailyMin < 45) {
    return "Экватор позади! Делай глубокий плавный шаг без мелких прыжков на носочках."
  }
  if (totalDailyMin < 60) {
    return "Финишная прямая — дыши ровно, плечи опущены, жиросжигание на максимуме!"
  }
  return "Дневной план выполнен! Сделай 2 минуты спокойного шага и мягко потяни ягодицы и голень."
}
