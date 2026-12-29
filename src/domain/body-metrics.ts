import type {
  MeasureMode,
  MeasurementKey,
  MeasurementValues,
  NutritionOverride,
  ProfileId,
} from "../types/models"

export interface KpiCardData {
  label: string
  value: string
  subLabel: string
  subHighlight: string
}

export interface ComparisonBarRow {
  key: MeasurementKey
  name: string
  cur: number
  target: number
  max: number
  diff: number
  cls: "hi" | "warn" | "ok" | "muted"
  tag: string
  isTrim: boolean
}

export interface BodyMetricsResult {
  kpis: KpiCardData[]
  subtitle: string
  rows: ComparisonBarRow[]
}

export interface NutritionResult {
  bmr: number
  maintenanceKcal: number
  baseTargetKcal: number
  targetKcal: number
  kcalDelta: number
  proteinG: number
  fatG: number
  carbsG: number
  subText: string
  kcalHint: string
  proteinHint: string
  fatHint: string
  carbsHint: string
  coachTip?: string
}

export function ageSuffix(age: number): string {
  const absAge = Math.abs(Math.trunc(age))
  const mod10 = absAge % 10
  const mod100 = absAge % 100
  if (mod10 === 1 && mod100 !== 11) return "год"
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "года"
  return "лет"
}

export function calculateDimaMetrics(
  m: MeasurementValues,
  mode: MeasureMode,
): BodyMetricsResult {
  const lbmMax =
    Math.pow(m.height, 1.5) *
    (Math.sqrt(m.wrist) / 322.4 + Math.sqrt(m.ankle) / 241.9) *
    (1 + 12 / 224)
  const ceiling95 = Math.round((lbmMax * 0.95) / 0.88)
  const vRatio = (m.shoulders / m.waist).toFixed(2)
  const chestDiff = Number((m.chest - m.waist).toFixed(1))
  const mcChest = Number((m.wrist * 6.5).toFixed(1))

  const kpis: KpiCardData[] = [
    {
      label: "Вес сейчас",
      value: `${m.weight} кг`,
      subLabel: "Цель:",
      subHighlight: "72–73 кг",
    },
    {
      label: "V-силуэт",
      value: vRatio,
      subLabel: "Идеал:",
      subHighlight: "1.58–1.62",
    },
    {
      label: "Грудь − Талия",
      value: `${chestDiff >= 0 ? "+" : ""}${chestDiff} см`,
      subLabel: "Цель:",
      subHighlight: "+24–30 см",
    },
    {
      label: "Потенциал",
      value: `~${ceiling95} кг`,
      subLabel: "Кейси Батт",
      subHighlight: "(12% ж.)",
    },
  ]

  const subtitle =
    mode === "stage1"
      ? "Этап 1 (9–12 мес): ~72–73 кг, чистая масса и рельеф (~12–13% жира)"
      : `Этап 2 (2–3 года): ~76–78 кг, ориентир МакКаллума (запястье ${m.wrist} см → грудь ${mcChest} см)`

  const defs: Array<{
    key: MeasurementKey
    name: string
    cur: number
    s1: number
    ideal: number
    max: number
    cls: "hi" | "warn" | "ok" | "muted"
    tag: string
  }> = [
    { key: "shoulders", name: "Плечи", cur: m.shoulders, s1: 117, ideal: Number((m.waist * 1.62).toFixed(1)), max: 130, cls: "hi", tag: "Ширина V" },
    { key: "chest", name: "Грудь", cur: m.chest, s1: 98, ideal: mcChest, max: 112, cls: "hi", tag: "Приоритет №1" },
    { key: "biceps", name: "Бицепс", cur: m.biceps, s1: 33, ideal: Number((mcChest * 0.36).toFixed(1)), max: 40, cls: "hi", tag: "Приоритет №1" },
    { key: "forearm", name: "Предплечье", cur: m.forearm, s1: 26.5, ideal: Number((mcChest * 0.29).toFixed(1)), max: 34, cls: "hi", tag: "Дефицит" },
    { key: "thigh", name: "Бедро", cur: m.thigh, s1: 53.5, ideal: Number((mcChest * 0.53).toFixed(1)), max: 62, cls: "hi", tag: "База массы" },
    { key: "glutes", name: "Ягодицы", cur: m.glutes, s1: 94, ideal: 96, max: 104, cls: "muted", tag: "Норма" },
    { key: "neck", name: "Шея", cur: m.neck, s1: 37, ideal: Number((mcChest * 0.37).toFixed(1)), max: 42, cls: "muted", tag: "Вырастет сама" },
    { key: "calf", name: "Голень", cur: m.calf, s1: 35, ideal: Number((mcChest * 0.34).toFixed(1)), max: 40, cls: "ok", tag: "Близко к норме" },
    { key: "waist", name: "Талия", cur: m.waist, s1: 74, ideal: Number((mcChest * 0.71).toFixed(1)), max: 90, cls: "ok", tag: "Держать" },
    { key: "sides", name: "Бока (живот)", cur: m.sides, s1: 76, ideal: 75, max: 90, cls: "warn", tag: "Подсушить" },
  ]

  const rows: ComparisonBarRow[] = defs.map((item) => {
    const target = mode === "stage1" ? item.s1 : item.ideal
    return {
      key: item.key,
      name: item.name,
      cur: item.cur,
      target,
      max: item.max,
      diff: Number((target - item.cur).toFixed(1)),
      cls: item.cls,
      tag: item.tag,
      isTrim: false,
    }
  })

  return { kpis, subtitle, rows }
}

export function calculateZhenyaMetrics(
  m: MeasurementValues,
  mode: MeasureMode,
): BodyMetricsResult {
  const bmi = (m.weight / Math.pow(m.height / 100, 2)).toFixed(1)
  const whr = (m.waist / m.glutes).toFixed(2)
  const bfNavyRaw =
    495 /
      (1.29579 -
        0.35004 * Math.log10(Math.max(10, m.waist + m.glutes - m.neck)) +
        0.221 * Math.log10(Math.max(100, m.height))) -
    450
  const bfNavy = Math.max(15, Math.min(45, Number(bfNavyRaw.toFixed(1))))
  const toLose = Math.max(0, Number((m.weight - (mode === "stage1" ? 53 : 50.5)).toFixed(1)))

  const kpis: KpiCardData[] = [
    {
      label: "Вес сейчас",
      value: `${m.weight} кг`,
      subLabel: "Осталось:",
      subHighlight: `−${toLose} кг`,
    },
    {
      label: "ИМТ (норма 18.5–25)",
      value: bmi,
      subLabel: "Цель:",
      subHighlight: "19.2–20.2",
    },
    {
      label: "Талия / Бедра",
      value: whr,
      subLabel: "Идеал:",
      subHighlight: "0.68–0.70",
    },
    {
      label: "Оценка % жира",
      value: `~${bfNavy}%`,
      subLabel: "Цель:",
      subHighlight: "20–22%",
    },
  ]

  const subtitle =
    mode === "stage1"
      ? "Этап 1 (4–5 мес): 53–54 кг — стройное, упругое тело без потери формы (~21–22% жира)"
      : "Этап 2 (6–7 мес): 50–51 кг — максимально легкая и сухая форма (~19–20% жира)"

  const defs: Array<{
    key: MeasurementKey
    name: string
    cur: number
    s1: number
    ideal: number
    max: number
    cls: "hi" | "warn" | "ok" | "muted"
    tag: string
  }> = [
    { key: "sides", name: "Бока (ниже пупка)", cur: m.sides, s1: 79, ideal: 75, max: 105, cls: "warn", tag: "Главный фокус" },
    { key: "waist", name: "Талия", cur: m.waist, s1: 65, ideal: 62, max: 90, cls: "warn", tag: "Главный фокус" },
    { key: "glutes", name: "Ягодицы", cur: m.glutes, s1: 92, ideal: 90, max: 108, cls: "hi", tag: "Держать форму" },
    { key: "thigh", name: "Бедро", cur: m.thigh, s1: 49, ideal: 47, max: 62, cls: "hi", tag: "Стройность" },
    { key: "shoulders", name: "Плечи", cur: m.shoulders, s1: 97, ideal: 95, max: 112, cls: "ok", tag: "Осанка" },
    { key: "chest", name: "Грудь", cur: m.chest, s1: 83, ideal: 81, max: 98, cls: "ok", tag: "Норма" },
    { key: "calf", name: "Голень", cur: m.calf, s1: 35, ideal: 34, max: 44, cls: "ok", tag: "Не качаем" },
    { key: "biceps", name: "Бицепс", cur: m.biceps, s1: 24, ideal: 23, max: 32, cls: "hi", tag: "Тонус рук" },
    { key: "forearm", name: "Предплечье", cur: m.forearm, s1: 18.5, ideal: 18, max: 26, cls: "muted", tag: "Норма" },
    { key: "neck", name: "Шея", cur: m.neck, s1: 31, ideal: 30.5, max: 38, cls: "muted", tag: "Норма" },
  ]

  const rows: ComparisonBarRow[] = defs.map((item) => {
    const target = mode === "stage1" ? item.s1 : item.ideal
    return {
      key: item.key,
      name: item.name,
      cur: item.cur,
      target,
      max: item.max,
      diff: Number((target - item.cur).toFixed(1)),
      cls: item.cls,
      tag: item.tag,
      isTrim: true,
    }
  })

  return { kpis, subtitle, rows }
}

export function calculateNutrition(
  profileId: ProfileId,
  m: MeasurementValues,
  nutritionOverride?: NutritionOverride,
): NutritionResult {
  const delta = nutritionOverride?.kcalDelta ?? 0

  if (profileId === "dima") {
    const bmr = 10 * m.weight + 6.25 * m.height - 5 * m.age + 5
    const maintenanceKcal = Math.round(bmr * 1.46)
    const baseTargetKcal = Math.round((maintenanceKcal + 230) / 50) * 50
    const targetKcal = Math.max(1600, baseTargetKcal + delta)
    const proteinG = Math.round(m.weight * 2)
    const fatG = Math.round(m.weight * 1)
    const carbsG = Math.max(100, Math.round((targetKcal - proteinG * 4 - fatG * 9) / 4))
    const ageWord = ageSuffix(m.age)

    return {
      bmr: Math.round(bmr),
      maintenanceKcal,
      baseTargetKcal,
      targetKcal,
      kcalDelta: delta,
      proteinG,
      fatG,
      carbsG,
      subText: `Авторасчет под ${m.weight} кг · ${m.height} см · ${m.age} ${ageWord} (поддержка ~${maintenanceKcal} ккал + мягкий профицит ~230 ккал${delta !== 0 ? `, правка ИИ: ${delta > 0 ? "+" : ""}${delta} ккал` : ""})`,
      kcalHint: "ккал / день",
      proteinHint: "~2 г/кг",
      fatHint: "~1 г/кг",
      carbsHint: "топливо роста",
      coachTip: nutritionOverride?.coachTip,
    }
  }

  const bmr = 10 * m.weight + 6.25 * m.height - 5 * m.age - 161
  const maintenanceKcal = Math.round(bmr * 1.48)
  const baseTargetKcal = Math.max(1400, Math.round((maintenanceKcal - 400) / 50) * 50)
  const targetKcal = Math.max(1400, baseTargetKcal + delta)
  const proteinG = Math.round(Math.max(95, m.weight * 1.75))
  const fatG = Math.round(Math.max(48, m.weight * 0.85))
  const carbsG = Math.max(110, Math.round((targetKcal - proteinG * 4 - fatG * 9) / 4))
  const ageWord = ageSuffix(m.age)

  return {
    bmr: Math.round(bmr),
    maintenanceKcal,
    baseTargetKcal,
    targetKcal,
    kcalDelta: delta,
    proteinG,
    fatG,
    carbsG,
    subText: `Авторасчет под ${m.weight} кг · ${m.height} см · ${m.age} ${ageWord} (поддержка ~${maintenanceKcal} ккал → мягкий дефицит ~400 ккал${delta !== 0 ? `, правка ИИ: ${delta > 0 ? "+" : ""}${delta} ккал` : ""})`,
    kcalHint: "не ниже 1400!",
    proteinHint: "сытость + тонус",
    fatHint: "гормоны и цикл",
    carbsHint: "энергия дня",
    coachTip: nutritionOverride?.coachTip,
  }
}

export function getMeasurementTarget(
  profileId: ProfileId,
  m: MeasurementValues,
  mode: MeasureMode,
  key: MeasurementKey,
): number | null {
  if (key === "weight") {
    if (profileId === "dima") return mode === "stage1" ? 73 : 77
    return mode === "stage1" ? 53 : 50.5
  }
  const metrics =
    profileId === "dima"
      ? calculateDimaMetrics(m, mode)
      : calculateZhenyaMetrics(m, mode)
  const row = metrics.rows.find((r) => r.key === key)
  return row ? row.target : null
}
