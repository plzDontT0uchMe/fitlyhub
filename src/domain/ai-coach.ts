import { getResolvedExercise, getSlotOptions } from "../data/profiles"
import type {
  ActiveWorkoutDraft,
  AiCoachPatchV1,
  AiCoachSlotChange,
  AppliedPatchRecord,
  DayKey,
  PatchSnapshot,
  ProfileConfig,
  ProfileState,
  TouchedSlotSnapshot,
} from "../types/models"
import { calculateNutrition } from "./body-metrics"
import { computeEpley1RM, evaluateProgression, formatRest, getPreviousExerciseLog } from "./progression"

export type ReportPeriodDays = 14 | 30 | 90 | 0

export interface BuildReportInput {
  profileCfg: ProfileConfig
  profileState: ProfileState
  periodDays: ReportPeriodDays
  userNote: string
  now?: Date
}

export interface PatchDiffItem {
  category: "slot" | "nutrition" | "focus"
  title: string
  details: string[]
}

export type PatchParseResult =
  | { ok: true; patch: AiCoachPatchV1; diffs: PatchDiffItem[] }
  | { ok: false; errors: string[] }

function toIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function getCutoffDate(now: Date, periodDays: ReportPeriodDays): string | null {
  if (periodDays === 0) return null
  const copy = new Date(now.getTime())
  copy.setDate(copy.getDate() - periodDays)
  return toIsoDate(copy)
}

function formatDelta(before: number, after: number, unit: string): string {
  const diff = Number((after - before).toFixed(1))
  const sign = diff > 0 ? "+" : ""
  return `${before} → ${after} ${unit} (${sign}${diff})`
}

export function buildAiCoachReport(input: BuildReportInput): string {
  const now = input.now ?? new Date()
  const todayStr = toIsoDate(now)
  const cutoff = getCutoffDate(now, input.periodDays)
  const periodLabel = input.periodDays === 0 ? "всё время" : `последние ${input.periodDays} дней`

  const cfg = input.profileCfg
  const ps = input.profileState
  const nutrition = calculateNutrition(cfg.id, ps.measurements, ps.nutritionOverride)

  const workouts = [...ps.workoutLogs]
    .filter((w) => !cutoff || w.date >= cutoff)
    .sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : a.finishedAt.localeCompare(b.finishedAt),
    )

  const activities = [...ps.activities]
    .filter((a) => !cutoff || a.date >= cutoff)
    .sort((a, b) => a.date.localeCompare(b.date))

  const history = [...ps.measurementsHistory].sort((a, b) => a.date.localeCompare(b.date))
  const baseline = history.find((e) => e.isBaseline) ?? history[0]
  const periodStartEntry = cutoff
    ? history.find((e) => e.date >= cutoff) ?? baseline
    : baseline
  const latestEntry = history[history.length - 1]
  const curM = ps.measurements

  const countsByDay: Record<DayKey, number> = { A: 0, B: 0, C: 0 }
  let totalTonnage = 0
  let totalSets = 0
  for (const w of workouts) {
    countsByDay[w.day] += 1
    totalTonnage += w.totalTonnageKg
    totalSets += w.totalSets
  }

  const groupClasses = activities.filter((a) => a.type === "group_class").length
  const postureSessions = activities.filter((a) => a.type === "posture").length
  const stepperActivities = activities.filter((a) => a.type === "stepper")
  const stepperSessions = stepperActivities.length
  const stepperTotalMin = Math.round(
    stepperActivities.reduce((sum, a) => sum + (a.durationMin ?? 0), 0),
  )
  const stepperTotalKcal = Math.round(
    stepperActivities.reduce((sum, a) => sum + (a.caloriesEst ?? 0), 0),
  )
  const stepperMinByDate = new Map<string, number>()
  for (const act of stepperActivities) {
    stepperMinByDate.set(
      act.date,
      (stepperMinByDate.get(act.date) ?? 0) + (act.durationMin ?? 0),
    )
  }
  const stepperGoalDays = Array.from(stepperMinByDate.values()).filter(
    (mins) => mins >= ps.stepperGoalMin,
  ).length
  const stepsEntries = activities.filter((a) => a.type === "steps" && typeof a.steps === "number")
  const avgSteps =
    stepsEntries.length > 0
      ? Math.round(
          stepsEntries.reduce((acc, a) => acc + (a.steps ?? 0), 0) / stepsEntries.length,
        )
      : null

  const lines: string[] = []
  lines.push(`# Запрос ИИ-тренеру — ${cfg.displayName} (${cfg.title})`)
  lines.push(`- **Дата отчёта:** ${todayStr}`)
  lines.push(`- **Период анализа:** ${periodLabel}${cutoff ? ` (с ${cutoff})` : ""}`)
  lines.push(`- **Профиль ID:** \`${cfg.id}\``)
  lines.push(`- **Цель:** ${cfg.shortGoal} (целевой вес: ${cfg.goalWeightLabel})`)
  lines.push("")

  if (input.userNote.trim().length > 0) {
    lines.push("## Вопрос / комментарий клиента")
    lines.push(input.userNote.trim())
    lines.push("")
  }

  lines.push("## 1. Антропометрия и питание")
  const baseM = baseline ? baseline.values : curM
  const startM = periodStartEntry ? periodStartEntry.values : baseM
  lines.push(
    `- **Вес:** старт ${baseM.weight} кг | начало периода ${startM.weight} кг | сейчас ${curM.weight} кг (всего: ${formatDelta(baseM.weight, curM.weight, "кг")})`,
  )
  lines.push(
    `- **Ключевые обхваты:** грудь ${formatDelta(baseM.chest, curM.chest, "см")}, плечи ${formatDelta(baseM.shoulders, curM.shoulders, "см")}, талия ${formatDelta(baseM.waist, curM.waist, "см")}, бока ${formatDelta(baseM.sides, curM.sides, "см")}, ягодицы ${formatDelta(baseM.glutes, curM.glutes, "см")}`,
  )
  lines.push(
    `- **Руки и ноги:** бицепс ${formatDelta(baseM.biceps, curM.biceps, "см")}, предплечье ${formatDelta(baseM.forearm, curM.forearm, "см")}, бедро ${formatDelta(baseM.thigh, curM.thigh, "см")}, голень ${formatDelta(baseM.calf, curM.calf, "см")}`,
  )
  if (latestEntry) {
    lines.push(`- **Последний замер:** ${latestEntry.date}${latestEntry.note ? ` (${latestEntry.note})` : ""}`)
  }
  lines.push(
    `- **Текущий расчёт КБЖУ:** ${nutrition.targetKcal} ккал (поддержка ~${nutrition.maintenanceKcal}, правка ИИ: ${nutrition.kcalDelta >= 0 ? "+" : ""}${nutrition.kcalDelta}) · Б ${nutrition.proteinG} г / Ж ${nutrition.fatG} г / У ${nutrition.carbsG} г`,
  )
  if (nutrition.coachTip) {
    lines.push(`- **Активный совет по питанию:** ${nutrition.coachTip}`)
  }
  lines.push("")

  lines.push("## 2. Регулярность и активность за период")
  lines.push(
    `- **Силовые тренировки:** ${workouts.length} (День A: ${countsByDay.A}, День B: ${countsByDay.B}, День C: ${countsByDay.C})`,
  )
  lines.push(`- **Суммарный тоннаж / подходы:** ${Math.round(totalTonnage)} кг · ${totalSets} рабочих подх.`)
  lines.push(
    `- **Доп. активность:** групповые ${groupClasses}, утренняя осанка ${postureSessions}${avgSteps !== null ? `, средние шаги ${avgSteps}/день` : ""}`,
  )
  lines.push(
    `- **Степпер (план ${ps.stepperGoalMin} мин/день):** ${stepperSessions} сессий, суммарно ${stepperTotalMin} мин (${(stepperTotalMin / 60).toFixed(1)} ч), план дня закрыт в ${stepperGoalDays} дн., ~${stepperTotalKcal} ккал`,
  )
  lines.push("")

  lines.push("## 3. Текущая программа и слоты")
  const days: DayKey[] = ["A", "B", "C"]
  for (const day of days) {
    lines.push(`### День ${day} (${cfg.dayLabels[day]})`)
    for (const slot of cfg.daySlots[day]) {
      const ex = getResolvedExercise(cfg, ps, slot)
      const savedW = ps.myWeights[ex.id]
      const poolIds = getSlotOptions(cfg, ps, slot).map((o) => o.id).join(", ")
      lines.push(
        `- slot \`${slot}\` | active \`${ex.id}\` (${ex.name}, единица: ${ex.unit ?? "кг"}): ${ex.sets}×${ex.reps}, отдых ${formatRest(ex.rest)}, RIR ${ex.rir}${savedW ? `, мой вес ${savedW} ${ex.unit ?? "кг"}` : ""}${ex.coachNote ? `, заметка: "${ex.coachNote}"` : ""} | доступные ID: [${poolIds}]`,
      )
    }
  }
  lines.push("")

  lines.push("## 4. Прогрессия по активным упражнениям")
  lines.push("| Упражнение | Первая запись | Последняя запись | Лучший e1RM | Статус |")
  lines.push("| --- | --- | --- | --- | --- |")
  for (const day of days) {
    for (const slot of cfg.daySlots[day]) {
      const ex = getResolvedExercise(cfg, ps, slot)
      const exLogs = workouts
        .map((w) => ({
          date: w.date,
          entry: w.exercises.find(
            (item) =>
              item.exerciseId === ex.id &&
              item.sets.some((s) => s.completed && !s.isWarmup),
          ),
        }))
        .filter((x): x is { date: string; entry: NonNullable<typeof x.entry> } => Boolean(x.entry))

      const formatTopSet = (sets: Array<{ weightKg: number | null; reps: number | null; completed: boolean; isWarmup?: boolean }>) => {
        const done = sets.filter((s) => s.completed && !s.isWarmup)
        if (done.length === 0) return "—"
        return done
          .map((s) => `${s.weightKg === null ? "BW" : s.weightKg}×${s.reps ?? 0}`)
          .join(", ")
      }

      const firstStr = exLogs.length > 0 ? `${exLogs[0].date}: ${formatTopSet(exLogs[0].entry.sets)}` : "—"
      const lastEntry = exLogs.length > 0 ? exLogs[exLogs.length - 1] : null
      const lastStr = lastEntry ? `${lastEntry.date}: ${formatTopSet(lastEntry.entry.sets)}` : "—"
      const best1RM = exLogs.reduce((best, row) => {
        const rowMax = row.entry.sets.reduce((m, s) => {
          if (!s.completed || s.isWarmup) return m
          return Math.max(m, computeEpley1RM(s.weightKg ?? 0, s.reps ?? 0))
        }, 0)
        return Math.max(best, rowMax)
      }, 0)
      const prevAny = getPreviousExerciseLog(ps.workoutLogs, ex.id)
      const tip = evaluateProgression(ex, prevAny ? prevAny.exercise : null, ex.sets)
      const safeName = ex.name.replace(/\|/g, "\\|")

      lines.push(
        `| ${safeName} (\`${ex.id}\`) | ${firstStr} | ${lastStr} | ${best1RM > 0 ? `${best1RM} ${ex.unit ?? "кг"}` : "—"} | ${tip.badge} |`,
      )
    }
  }
  lines.push("")

  lines.push("## 5. Хронология тренировок и активностей")
  if (workouts.length === 0) {
    lines.push("- Силовых тренировок за выбранный период ещё не записано.")
  } else {
    for (const w of workouts) {
      lines.push(
        `### ${w.date} · День ${w.day} (${w.durationMin} мин, тоннаж ${Math.round(w.totalTonnageKg)} кг, ${w.totalSets} подх.)${w.note ? ` — ${w.note}` : ""}`,
      )
      for (const ex of w.exercises) {
        const setsStr = ex.sets
          .filter((s) => s.completed && !s.isWarmup)
          .map((s) => {
            const wPart = s.weightKg !== null ? `${s.weightKg}` : "BW"
            const rPart = s.reps !== null ? `${s.reps}` : "?"
            const rirPart = s.rir !== null ? ` (RIR ${s.rir})` : ""
            return `${wPart}×${rPart}${rirPart}`
          })
          .join("; ")
        if (setsStr) {
          lines.push(`- ${ex.exerciseName}: ${setsStr}${ex.note ? ` [${ex.note}]` : ""}`)
        }
      }
      if (w.prs.length > 0) {
        lines.push(`- 🏆 PR: ${w.prs.join(" | ")}`)
      }
    }
  }

  if (activities.length > 0) {
    lines.push("")
    lines.push("### Прочие активности")
    for (const a of activities) {
      const details = [
        a.durationMin ? `${a.durationMin} мин` : null,
        a.steps ? `${a.steps} шагов` : null,
        a.caloriesEst ? `~${a.caloriesEst} ккал` : null,
        a.note ? a.note : null,
      ]
        .filter((x): x is string => Boolean(x))
        .join(", ")
      lines.push(`- ${a.date} · ${a.label}${details ? ` (${details})` : ""}`)
    }
  }
  lines.push("")

  lines.push("## 6. Задача для ИИ-тренера и формат ответа")
  lines.push(
    "Проанализируй динамику замеров, регулярность, рабочие веса и RIR. Дай краткий, практичный разбор на русском (что идёт отлично, где плато или перегруз, конкретные корректировки на ближайшие 2–4 недели).",
  )
  lines.push(
    "В КОНЦЕ ответа обязательно добавь ровно один валидный JSON-блок в формате ` ```json ... ``` ` строго по схеме `AiCoachPatchV1` ниже, чтобы приложение смогло автоматически применить изменения к плану (оставляй только те слоты, которые действительно нужно изменить; используй строго существующие `slot` и `selectExerciseId` из раздела 3).",
  )
  lines.push(
    "Важно: для упражнений с единицей `кг ×2` (гантели) поле `recommendedWeightKg` означает **вес ОДНОЙ гантели**.",
  )
  lines.push("")
  lines.push("```json")
  lines.push(
    JSON.stringify(
      {
        version: 1,
        profileId: cfg.id,
        summary: "Краткое резюме корректировок (1-2 предложения)",
        slotChanges: [
          {
            slot: cfg.daySlots.A[0],
            selectExerciseId: getResolvedExercise(cfg, ps, cfg.daySlots.A[0]).id,
            sets: 3,
            reps: "8–10",
            restSec: 150,
            rir: "1–2",
            recommendedWeightKg: 40,
            coachNote: "Короткая подсказка тренера по технике или прогрессии",
          },
        ],
        nutrition: {
          kcalDelta: 0,
          coachTip: "Короткая рекомендация по питанию на 2–4 недели",
        },
        weeklyFocus: [
          "Фокус 1 на ближайшие 2 недели",
          "Фокус 2 на ближайшие 2 недели",
        ],
      },
      null,
      2,
    ),
  )
  lines.push("```")

  return lines.join("\n")
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function extractCandidateJsonStrings(rawText: string): string[] {
  const trimmed = rawText.trim()
  if (!trimmed) return []

  const fenced: string[] = []
  const fencedRegex = /```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)```/g
  let match = fencedRegex.exec(trimmed)
  while (match !== null) {
    if (match[1] && match[1].trim().length > 0) {
      fenced.push(match[1].trim())
    }
    match = fencedRegex.exec(trimmed)
  }

  const candidates = fenced.reverse()

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    candidates.push(trimmed)
  } else {
    const firstBrace = trimmed.indexOf("{")
    const lastBrace = trimmed.lastIndexOf("}")
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      candidates.push(trimmed.slice(firstBrace, lastBrace + 1))
    }
  }

  if (candidates.length === 0) {
    candidates.push(trimmed)
  }

  return candidates
}

export function parseAndValidateAiPatch(
  rawText: string,
  profileCfg: ProfileConfig,
  profileState: ProfileState,
): PatchParseResult {
  const candidates = extractCandidateJsonStrings(rawText)
  if (candidates.length === 0) {
    return { ok: false, errors: ["Вставьте ответ ИИ или JSON-блок для проверки."] }
  }

  let parsed: Record<string, unknown> | null = null
  for (const candidate of candidates) {
    try {
      const attempt: unknown = JSON.parse(candidate)
      if (isRecord(attempt)) {
        parsed = attempt
        break
      }
    } catch {
      // try next candidate
    }
  }

  if (!parsed) {
    return {
      ok: false,
      errors: [
        "Не удалось найти корректный JSON-объект. Убедитесь, что ответ ИИ содержит блок ```json ... ```.",
      ],
    }
  }

  const errors: string[] = []

  if (parsed.version !== 1) {
    errors.push(`Неподдерживаемая версия патча: ожидается version = 1.`)
  }

  if (parsed.profileId !== profileCfg.id) {
    errors.push(
      `Патч предназначен для профиля "${String(parsed.profileId ?? "не указан")}", а сейчас открыт "${profileCfg.id}" (${profileCfg.displayName}). Переключите профиль или попросите ИИ указать profileId: "${profileCfg.id}".`,
    )
  }

  if (typeof parsed.summary !== "string" || parsed.summary.trim().length === 0) {
    errors.push("Поле summary должно быть непустой строкой.")
  }

  const rawSlotChanges = parsed.slotChanges ?? parsed.programChanges
  const validatedSlotChanges: AiCoachSlotChange[] = []
  const seenSlots = new Set<string>()
  if (rawSlotChanges !== undefined) {
    if (!Array.isArray(rawSlotChanges)) {
      errors.push("Поле slotChanges должно быть массивом.")
    } else {
      for (let i = 0; i < rawSlotChanges.length; i++) {
        const item: unknown = rawSlotChanges[i]
        if (!isRecord(item)) {
          errors.push(`slotChanges[${i}] должен быть объектом.`)
          continue
        }
        const slot = item.slot
        if (typeof slot !== "string" || !profileCfg.pools[slot]) {
          errors.push(`Неизвестный слот "${String(slot ?? "")}" в slotChanges[${i}].`)
          continue
        }
        if (seenSlots.has(slot)) {
          errors.push(`Дублируется слот "${slot}".`)
          continue
        }
        seenSlots.add(slot)

        const slotChange: AiCoachSlotChange = { slot }
        const validOptions = getSlotOptions(profileCfg, profileState, slot)

        if (item.selectExerciseId !== undefined) {
          if (
            typeof item.selectExerciseId !== "string" ||
            !validOptions.some((o) => o.id === item.selectExerciseId)
          ) {
            errors.push(
              `Упражнение "${String(item.selectExerciseId)}" не найдено в слоте "${slot}".`,
            )
          } else {
            slotChange.selectExerciseId = item.selectExerciseId
          }
        }

        if (item.sets !== undefined) {
          if (
            typeof item.sets !== "number" ||
            !Number.isInteger(item.sets) ||
            item.sets < 1 ||
            item.sets > 8
          ) {
            errors.push(`Слот "${slot}": sets должно быть целым числом от 1 до 8.`)
          } else {
            slotChange.sets = item.sets
          }
        }

        if (item.reps !== undefined) {
          if (typeof item.reps !== "string" || item.reps.trim().length === 0 || item.reps.length > 32) {
            errors.push(`Слот "${slot}": некорректное значение reps.`)
          } else {
            slotChange.reps = item.reps.trim()
          }
        }

        const rawRest = item.restSec !== undefined ? item.restSec : item.rest
        if (rawRest !== undefined) {
          if (
            typeof rawRest !== "number" ||
            !Number.isFinite(rawRest) ||
            rawRest < 30 ||
            rawRest > 300
          ) {
            errors.push(`Слот "${slot}": restSec должно быть числом от 30 до 300 сек.`)
          } else {
            slotChange.restSec = Math.round(rawRest)
          }
        }

        if (item.rir !== undefined) {
          if (typeof item.rir !== "string" || item.rir.trim().length === 0 || item.rir.length > 24) {
            errors.push(`Слот "${slot}": некорректное значение rir.`)
          } else {
            slotChange.rir = item.rir.trim()
          }
        }

        if (item.recommendedWeightKg !== undefined) {
          if (
            typeof item.recommendedWeightKg !== "number" ||
            !Number.isFinite(item.recommendedWeightKg) ||
            item.recommendedWeightKg < 0 ||
            item.recommendedWeightKg > 500
          ) {
            errors.push(`Слот "${slot}": recommendedWeightKg должно быть от 0 до 500 кг.`)
          } else {
            slotChange.recommendedWeightKg = Math.round(item.recommendedWeightKg * 10) / 10
          }
        }

        if (item.coachNote !== undefined) {
          if (typeof item.coachNote !== "string" || item.coachNote.length > 280) {
            errors.push(`Слот "${slot}": coachNote должно быть строкой до 280 символов.`)
          } else {
            slotChange.coachNote = item.coachNote.trim()
          }
        }

        validatedSlotChanges.push(slotChange)
      }
    }
  }

  const rawNutrition = parsed.nutrition ?? parsed.nutritionOverride
  let validatedNutrition: AiCoachPatchV1["nutrition"]
  if (rawNutrition !== undefined) {
    if (!isRecord(rawNutrition)) {
      errors.push("Поле nutrition должно быть объектом.")
    } else {
      validatedNutrition = {}
      if (rawNutrition.kcalDelta !== undefined) {
        if (
          typeof rawNutrition.kcalDelta !== "number" ||
          !Number.isFinite(rawNutrition.kcalDelta) ||
          rawNutrition.kcalDelta < -600 ||
          rawNutrition.kcalDelta > 600
        ) {
          errors.push("nutrition.kcalDelta должно быть числом от -600 до +600 ккал.")
        } else {
          validatedNutrition.kcalDelta = Math.round(rawNutrition.kcalDelta)
        }
      }
      if (rawNutrition.coachTip !== undefined) {
        if (typeof rawNutrition.coachTip !== "string" || rawNutrition.coachTip.length > 400) {
          errors.push("nutrition.coachTip должно быть строкой до 400 символов.")
        } else {
          validatedNutrition.coachTip = rawNutrition.coachTip.trim()
        }
      }
    }
  }

  let validatedFocus: string[] | undefined
  if (parsed.weeklyFocus !== undefined) {
    if (
      !Array.isArray(parsed.weeklyFocus) ||
      !parsed.weeklyFocus.every((f) => typeof f === "string" && f.trim().length > 0)
    ) {
      errors.push("Поле weeklyFocus должно быть массивом непустых строк.")
    } else {
      validatedFocus = parsed.weeklyFocus.map((f) => f.trim()).slice(0, 8)
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  const patch: AiCoachPatchV1 = {
    version: 1,
    profileId: profileCfg.id,
    summary: String(parsed.summary).trim(),
    slotChanges: validatedSlotChanges.length > 0 ? validatedSlotChanges : undefined,
    nutrition: validatedNutrition,
    weeklyFocus: validatedFocus,
  }

  const diffs = computePatchDiffs(patch, profileCfg, profileState)
  return { ok: true, patch, diffs }
}

function computePatchDiffs(
  patch: AiCoachPatchV1,
  profileCfg: ProfileConfig,
  profileState: ProfileState,
): PatchDiffItem[] {
  const diffs: PatchDiffItem[] = []

  for (const ch of patch.slotChanges ?? []) {
    const pool = profileCfg.pools[ch.slot]
    const currentEx = getResolvedExercise(profileCfg, profileState, ch.slot)
    const options = getSlotOptions(profileCfg, profileState, ch.slot)
    const targetEx = ch.selectExerciseId
      ? options.find((o) => o.id === ch.selectExerciseId) ?? currentEx
      : currentEx
    const details: string[] = []

    if (ch.selectExerciseId && ch.selectExerciseId !== currentEx.id) {
      details.push(`Замена: ${currentEx.name} → ${targetEx.name}`)
    }
    if (ch.sets !== undefined && ch.sets !== currentEx.sets) {
      details.push(`Подходы: ${currentEx.sets} → ${ch.sets}`)
    }
    if (ch.reps !== undefined && ch.reps !== currentEx.reps) {
      details.push(`Повторы: ${currentEx.reps} → ${ch.reps}`)
    }
    if (ch.restSec !== undefined && ch.restSec !== currentEx.rest) {
      details.push(`Отдых: ${formatRest(currentEx.rest)} → ${formatRest(ch.restSec)}`)
    }
    if (ch.rir !== undefined && ch.rir !== currentEx.rir) {
      details.push(`RIR: ${currentEx.rir} → ${ch.rir}`)
    }
    if (ch.recommendedWeightKg !== undefined) {
      const oldW = profileState.myWeights[targetEx.id] || "не задан"
      details.push(`Рабочий вес: ${oldW} → ${ch.recommendedWeightKg} ${targetEx.unit ?? "кг"}`)
    }
    if (ch.coachNote !== undefined) {
      details.push(`Заметка ИИ: «${ch.coachNote}»`)
    }

    if (details.length > 0) {
      diffs.push({
        category: "slot",
        title: `${pool.muscle} (${targetEx.name})`,
        details,
      })
    }
  }

  if (patch.nutrition) {
    const details: string[] = []
    if (patch.nutrition.kcalDelta !== undefined) {
      const oldDelta = profileState.nutritionOverride?.kcalDelta ?? 0
      const oldStr = `${oldDelta >= 0 ? "+" : ""}${oldDelta} ккал`
      const newStr = `${patch.nutrition.kcalDelta >= 0 ? "+" : ""}${patch.nutrition.kcalDelta} ккал`
      details.push(`Поправка калорий: ${oldStr} → ${newStr}`)
    }
    if (patch.nutrition.coachTip) {
      details.push(`Совет: ${patch.nutrition.coachTip}`)
    }
    if (details.length > 0) {
      diffs.push({
        category: "nutrition",
        title: "Питание и КБЖУ",
        details,
      })
    }
  }

  if (patch.weeklyFocus && patch.weeklyFocus.length > 0) {
    diffs.push({
      category: "focus",
      title: "Фокус на ближайшие недели",
      details: patch.weeklyFocus,
    })
  }

  return diffs
}

function hasOverrideChange(ch: AiCoachSlotChange): boolean {
  return (
    ch.sets !== undefined ||
    ch.reps !== undefined ||
    ch.restSec !== undefined ||
    ch.rir !== undefined ||
    ch.coachNote !== undefined
  )
}

function makeDraftSetId(slot: string, index: number): string {
  return `s_${slot}_${index}`
}

export function applyAiPatch(
  profileState: ProfileState,
  patch: AiCoachPatchV1,
  profileCfg?: ProfileConfig,
): { nextState: ProfileState; record: AppliedPatchRecord } {
  const nextSelections = { ...profileState.selections }
  const nextOverrides = structuredClone(profileState.overrides)
  const nextMyWeights = { ...profileState.myWeights }
  const touchedSlots: TouchedSlotSnapshot[] = []
  const resolvedTargets: Array<{ change: AiCoachSlotChange; targetId: string }> = []

  for (const ch of patch.slotChanges ?? []) {
    const prevSelection = profileState.selections[ch.slot]
    const slotOptions = profileCfg ? getSlotOptions(profileCfg, profileState, ch.slot) : []
    const currentSelectionValid =
      profileCfg && prevSelection
        ? slotOptions.some((o) => o.id === prevSelection)
        : Boolean(prevSelection)
    const fallbackId = slotOptions[0]?.id
    const targetId =
      ch.selectExerciseId ??
      (currentSelectionValid ? prevSelection : undefined) ??
      fallbackId

    if (!targetId) continue

    const prevOverrideExisted = Object.prototype.hasOwnProperty.call(
      profileState.overrides,
      targetId,
    )
    const prevMyWeightExisted = Object.prototype.hasOwnProperty.call(
      profileState.myWeights,
      targetId,
    )

    touchedSlots.push({
      slot: ch.slot,
      prevSelection,
      prevTargetId: targetId,
      prevOverrideExisted,
      prevOverride: prevOverrideExisted
        ? structuredClone(profileState.overrides[targetId])
        : undefined,
      prevMyWeightExisted,
      prevMyWeight: prevMyWeightExisted ? profileState.myWeights[targetId] : undefined,
    })

    if (ch.selectExerciseId) {
      nextSelections[ch.slot] = ch.selectExerciseId
    } else if (!currentSelectionValid && fallbackId) {
      nextSelections[ch.slot] = fallbackId
    }

    if (hasOverrideChange(ch)) {
      const curOverride = nextOverrides[targetId] ?? {}
      const updatedOverride = {
        ...curOverride,
        ...(ch.sets !== undefined ? { sets: ch.sets } : {}),
        ...(ch.reps !== undefined ? { reps: ch.reps } : {}),
        ...(ch.restSec !== undefined ? { rest: ch.restSec } : {}),
        ...(ch.rir !== undefined ? { rir: ch.rir } : {}),
        ...(ch.coachNote !== undefined ? { coachNote: ch.coachNote } : {}),
      }
      if (Object.keys(updatedOverride).length > 0) {
        nextOverrides[targetId] = updatedOverride
      }
    }

    if (ch.recommendedWeightKg !== undefined) {
      nextMyWeights[targetId] = String(ch.recommendedWeightKg)
    }

    resolvedTargets.push({ change: ch, targetId })
  }

  const nowIso = new Date().toISOString()
  const nextNutritionOverride = patch.nutrition
    ? {
        kcalDelta:
          patch.nutrition.kcalDelta !== undefined
            ? patch.nutrition.kcalDelta
            : profileState.nutritionOverride?.kcalDelta,
        coachTip:
          patch.nutrition.coachTip !== undefined
            ? patch.nutrition.coachTip
            : profileState.nutritionOverride?.coachTip,
        updatedAt: nowIso,
      }
    : profileState.nutritionOverride

  const nextWeeklyFocus =
    patch.weeklyFocus && patch.weeklyFocus.length > 0
      ? [...patch.weeklyFocus]
      : [...profileState.weeklyFocus]

  const interimState: ProfileState = {
    ...profileState,
    selections: nextSelections,
    overrides: nextOverrides,
    myWeights: nextMyWeights,
  }

  const nextActiveDrafts: Partial<Record<DayKey, ActiveWorkoutDraft>> = {}
  for (const dayKey of ["A", "B", "C"] as DayKey[]) {
    const existingDraft = profileState.activeDrafts[dayKey]
    if (!existingDraft) continue
    nextActiveDrafts[dayKey] = structuredClone(existingDraft)
  }

  for (const { change, targetId } of resolvedTargets) {
    const resolvedEx =
      profileCfg && profileCfg.pools[change.slot]
        ? getResolvedExercise(profileCfg, interimState, change.slot)
        : null

    for (const dayKey of ["A", "B", "C"] as DayKey[]) {
      const draft = nextActiveDrafts[dayKey]
      if (!draft) continue
      const exIdx = draft.exercises.findIndex((e) => e.slot === change.slot)
      if (exIdx === -1) continue
      const draftEx = draft.exercises[exIdx]

      if (change.selectExerciseId && draftEx.exerciseId !== targetId) {
        const targetSetCount = Math.max(
          1,
          change.sets ?? resolvedEx?.sets ?? draftEx.sets.length,
        )
        const rawWeight =
          change.recommendedWeightKg ??
          (nextMyWeights[targetId] ? Number(nextMyWeights[targetId]) : null)
        const validWeight =
          rawWeight !== null && Number.isFinite(rawWeight) ? rawWeight : null

        draft.exercises[exIdx] = {
          slot: change.slot,
          exerciseId: targetId,
          exerciseName: resolvedEx?.name ?? targetId,
          unit: resolvedEx?.unit,
          sets: Array.from({ length: targetSetCount }, (_, i) => ({
            id: makeDraftSetId(change.slot, i),
            weightKg: validWeight,
            reps: null,
            rir: null,
            completed: false,
          })),
        }
        continue
      }

      let sets = [...draftEx.sets]
      const targetSets = change.sets ?? resolvedEx?.sets
      if (targetSets !== undefined) {
        while (sets.length < targetSets) {
          const last = sets[sets.length - 1]
          sets.push({
            id: makeDraftSetId(change.slot, sets.length),
            weightKg: change.recommendedWeightKg ?? (last ? last.weightKg : null),
            reps: last ? last.reps : null,
            rir: null,
            completed: false,
          })
        }
        while (sets.length > targetSets && !sets[sets.length - 1].completed) {
          sets.pop()
        }
      }

      if (change.recommendedWeightKg !== undefined) {
        const nextW = change.recommendedWeightKg
        sets = sets.map((s) => (s.completed ? s : { ...s, weightKg: nextW }))
      }

      draft.exercises[exIdx] = {
        ...draftEx,
        exerciseName: resolvedEx?.name ?? draftEx.exerciseName,
        unit: resolvedEx?.unit ?? draftEx.unit,
        sets,
      }
    }
  }

  const previousSnapshot: PatchSnapshot = {
    touchedSlots,
    prevNutritionOverride: profileState.nutritionOverride
      ? { ...profileState.nutritionOverride }
      : undefined,
    prevWeeklyFocus: [...profileState.weeklyFocus],
  }

  const record: AppliedPatchRecord = {
    id: `patch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    appliedAt: nowIso,
    patch,
    previousSnapshot,
  }

  const nextState: ProfileState = {
    ...profileState,
    selections: nextSelections,
    overrides: nextOverrides,
    myWeights: nextMyWeights,
    activeDrafts: nextActiveDrafts,
    nutritionOverride: nextNutritionOverride,
    weeklyFocus: nextWeeklyFocus,
    appliedPatches: [record, ...profileState.appliedPatches].slice(0, 20),
  }

  return { nextState, record }
}

function resolveRestorableSelection(
  slot: string,
  prevSelection: string | undefined,
  profileState: ProfileState,
  profileCfg?: ProfileConfig,
): string | undefined {
  if (!profileCfg || !profileCfg.pools[slot]) return prevSelection
  const validOptions = getSlotOptions(profileCfg, profileState, slot)
  if (prevSelection && validOptions.some((o) => o.id === prevSelection)) {
    return prevSelection
  }
  return validOptions[0]?.id
}

export function undoAiPatch(
  profileState: ProfileState,
  recordId: string,
  profileCfg?: ProfileConfig,
): ProfileState {
  const latest = profileState.appliedPatches[0]
  if (!latest || latest.id !== recordId) return profileState

  const snap = latest.previousSnapshot
  const nextSelections = { ...profileState.selections }
  const nextOverrides = structuredClone(profileState.overrides)
  const nextMyWeights = { ...profileState.myWeights }

  if (snap.touchedSlots) {
    for (const ts of snap.touchedSlots) {
      const matchingChange = latest.patch.slotChanges?.find((c) => c.slot === ts.slot)
      const restoredSel = resolveRestorableSelection(
        ts.slot,
        ts.prevSelection,
        profileState,
        profileCfg,
      )
      if (restoredSel !== undefined) {
        nextSelections[ts.slot] = restoredSel
      }

      if (!matchingChange || hasOverrideChange(matchingChange)) {
        if (ts.prevOverrideExisted && ts.prevOverride) {
          nextOverrides[ts.prevTargetId] = structuredClone(ts.prevOverride)
        } else {
          delete nextOverrides[ts.prevTargetId]
        }
      }

      if (!matchingChange || matchingChange.recommendedWeightKg !== undefined) {
        if (ts.prevMyWeightExisted && ts.prevMyWeight !== undefined) {
          nextMyWeights[ts.prevTargetId] = ts.prevMyWeight
        } else {
          delete nextMyWeights[ts.prevTargetId]
        }
      }
    }
  } else {
    // Legacy snapshot fallback: revert only slots touched by this patch
    for (const ch of latest.patch.slotChanges ?? []) {
      const legacyPrevSel = snap.selections?.[ch.slot]
      const restoredSel = resolveRestorableSelection(
        ch.slot,
        legacyPrevSel,
        profileState,
        profileCfg,
      )
      if (restoredSel !== undefined) {
        nextSelections[ch.slot] = restoredSel
      }
      const targetId = ch.selectExerciseId ?? legacyPrevSel
      if (!targetId) continue

      if (hasOverrideChange(ch)) {
        if (snap.overrides && Object.prototype.hasOwnProperty.call(snap.overrides, targetId)) {
          nextOverrides[targetId] = structuredClone(snap.overrides[targetId])
        } else {
          delete nextOverrides[targetId]
        }
      }

      if (ch.recommendedWeightKg !== undefined) {
        if (snap.myWeights && Object.prototype.hasOwnProperty.call(snap.myWeights, targetId)) {
          nextMyWeights[targetId] = snap.myWeights[targetId]
        } else {
          delete nextMyWeights[targetId]
        }
      }
    }
  }

  const prevNut = snap.prevNutritionOverride ?? snap.nutritionOverride
  const nextNutritionOverride =
    latest.patch.nutrition !== undefined
      ? prevNut
        ? { ...prevNut }
        : undefined
      : profileState.nutritionOverride

  const prevFocus = snap.prevWeeklyFocus ?? snap.weeklyFocus ?? []
  const nextWeeklyFocus =
    latest.patch.weeklyFocus && latest.patch.weeklyFocus.length > 0
      ? [...prevFocus]
      : [...profileState.weeklyFocus]

  return {
    ...profileState,
    selections: nextSelections,
    overrides: nextOverrides,
    myWeights: nextMyWeights,
    nutritionOverride: nextNutritionOverride,
    weeklyFocus: nextWeeklyFocus,
    appliedPatches: profileState.appliedPatches.slice(1),
  }
}
