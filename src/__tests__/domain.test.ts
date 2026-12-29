import { describe, expect, test } from "bun:test"
import { EXERCISE_MEDIA } from "../data/exercise-media"
import { PROFILES } from "../data/profiles"
import { parseBackupJson, serializeBackup } from "../db/backup"
import { createDefaultAppState, createDefaultProfileState, migrateLegacyState } from "../db/storage"
import {
  applyAiPatch,
  buildAiCoachReport,
  parseAndValidateAiPatch,
  undoAiPatch,
} from "../domain/ai-coach"
import {
  calculateDimaMetrics,
  calculateNutrition,
  calculateZhenyaMetrics,
} from "../domain/body-metrics"
import {
  calculateTonnage,
  computeEpley1RM,
  detectWorkoutPRs,
  evaluateProgression,
  parseRepRange,
} from "../domain/progression"
import type { WorkoutLog } from "../types/models"

describe("Exercise media coverage", () => {
  test("every built-in exercise option for Dima and Zhenya has a media mapping", () => {
    const missing: string[] = []
    for (const profile of Object.values(PROFILES)) {
      for (const pool of Object.values(profile.pools)) {
        for (const opt of pool.options) {
          const media = EXERCISE_MEDIA[opt.id]
          if (!media || !media.dbId || media.primaryMuscles.length === 0) {
            missing.push(`${profile.id}:${opt.id}`)
          }
        }
      }
    }
    expect(missing).toEqual([])
  })
})

describe("Legacy storage migration (fb_plan_v2 and fb_plan_v1)", () => {
  test("migrates fb_plan_v2 mapping 'me' -> 'dima' and creating baseline measurement entry", () => {
    const legacyV2 = JSON.stringify({
      theme: "light",
      activeProfile: "me",
      profiles: {
        me: {
          day: "B",
          level: "mid",
          measureMode: "ideal",
          selections: { chest_flat: "bench_db" },
          myWeights: { bench_db: "18" },
          measurements: { weight: 68.2, chest: 90, waist: 75 },
        },
        zhenya: {
          day: "C",
          level: "goal",
          selections: { z_glutes_a: "z_hip_db" },
          myWeights: { z_hip_db: "22" },
          measurements: { weight: 58.4, waist: 69 },
        },
      },
    })

    const migrated = migrateLegacyState(legacyV2, null)
    expect(migrated).not.toBeNull()
    if (!migrated) return

    expect(migrated.theme).toBe("light")
    expect(migrated.activeProfile).toBe("dima")
    expect(migrated.profiles.dima.day).toBe("B")
    expect(migrated.profiles.dima.level).toBe("mid")
    expect(migrated.profiles.dima.selections.chest_flat).toBe("bench_db")
    expect(migrated.profiles.dima.myWeights.bench_db).toBe("18")
    expect(migrated.profiles.dima.measurements.weight).toBe(68.2)
    expect(migrated.profiles.dima.measurements.height).toBe(175)
    expect(migrated.profiles.dima.measurementsHistory.length).toBe(1)
    expect(migrated.profiles.dima.measurementsHistory[0].isBaseline).toBe(true)
    expect(migrated.profiles.dima.measurementsHistory[0].values.weight).toBe(68.2)

    expect(migrated.profiles.zhenya.day).toBe("C")
    expect(migrated.profiles.zhenya.selections.z_glutes_a).toBe("z_hip_db")
    expect(migrated.profiles.zhenya.measurements.weight).toBe(58.4)
  })

  test("migrates fb_plan_v1 into dima profile while initializing zhenya defaults", () => {
    const legacyV1 = JSON.stringify({
      theme: "dark",
      day: "C",
      level: "goal",
      selections: { quads_heavy: "hack_squat" },
      myWeights: { hack_squat: "85" },
      measurements: { weight: 70 },
    })

    const migrated = migrateLegacyState(null, legacyV1, "zhenya")
    expect(migrated).not.toBeNull()
    if (!migrated) return

    expect(migrated.activeProfile).toBe("zhenya")
    expect(migrated.profiles.dima.day).toBe("C")
    expect(migrated.profiles.dima.selections.quads_heavy).toBe("hack_squat")
    expect(migrated.profiles.dima.myWeights.hack_squat).toBe("85")
    expect(migrated.profiles.dima.measurements.weight).toBe(70)
    expect(migrated.profiles.zhenya.measurements.weight).toBe(61.6)
  })

  test("backup export and import round-trips cleanly", () => {
    const state = createDefaultAppState("zhenya")
    state.profiles.dima.myWeights.bench_bb = "52.5"
    const json = serializeBackup(state)
    const parsed = parseBackupJson(json)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.state.activeProfile).toBe("zhenya")
    expect(parsed.state.profiles.dima.myWeights.bench_bb).toBe("52.5")
  })
})

describe("Progression engine", () => {
  test("parses rep ranges with per-side and time flags", () => {
    expect(parseRepRange("6–8")).toEqual({ min: 6, max: 8, perSide: false, isTime: false })
    expect(parseRepRange("10–12 / нога")).toEqual({ min: 10, max: 12, perSide: true, isTime: false })
    expect(parseRepRange("35–50 сек")).toEqual({ min: 35, max: 50, perSide: false, isTime: true })
    expect(parseRepRange("15")).toEqual({ min: 15, max: 15, perSide: false, isTime: false })
  })

  test("computes Epley 1RM accurately", () => {
    expect(computeEpley1RM(60, 1)).toBe(60)
    expect(computeEpley1RM(60, 10)).toBe(80)
    expect(computeEpley1RM(0, 10)).toBe(0)
  })

  test("calculates tonnage doubling ×2 dumbbell weight and excluding warmups", () => {
    const tonnage = calculateTonnage([
      {
        slot: "chest_flat",
        exerciseId: "bench_db",
        exerciseName: "Жим гантелей лежа",
        unit: "кг ×2",
        sets: [
          { id: "w1", weightKg: 8, reps: 10, rir: 4, completed: true, isWarmup: true },
          { id: "s1", weightKg: 14, reps: 10, rir: 2, completed: true },
          { id: "s2", weightKg: 14, reps: 10, rir: 1, completed: true },
          { id: "s3", weightKg: 14, reps: 10, rir: 1, completed: false },
        ],
      },
      {
        slot: "quads_heavy",
        exerciseId: "squat_bb",
        exerciseName: "Приседания со штангой",
        unit: "кг",
        sets: [{ id: "q1", weightKg: 50, reps: 8, rir: 2, completed: true }],
      },
    ])
    // (14 * 2 * 10) * 2 + (50 * 8) = 560 + 400 = 960
    expect(tonnage).toBe(960)
  })

  test("evaluateProgression recommends weight increase when all working sets hit top reps", () => {
    const benchBb = PROFILES.dima.pools.chest_flat.options[0] // 4 x 6-10, unit кг
    const prevAllMax = {
      slot: "chest_flat",
      exerciseId: benchBb.id,
      exerciseName: benchBb.name,
      unit: benchBb.unit,
      sets: [
        { id: "1", weightKg: 40, reps: 10, rir: 2, completed: true },
        { id: "2", weightKg: 40, reps: 10, rir: 1, completed: true },
        { id: "3", weightKg: 40, reps: 10, rir: 1, completed: true },
        { id: "4", weightKg: 40, reps: 10, rir: 0, completed: true },
      ],
    }
    const upgradeTip = evaluateProgression(benchBb, prevAllMax, 4)
    expect(upgradeTip.kind).toBe("upgrade")
    expect(upgradeTip.badge).toContain("+2.5 кг")
    expect(upgradeTip.suggestedWeightKg).toBe(42.5)

    const prevPartial = {
      ...prevAllMax,
      sets: prevAllMax.sets.map((s, idx) => (idx === 3 ? { ...s, reps: 8 } : s)),
    }
    const focusTip = evaluateProgression(benchBb, prevPartial, 4)
    expect(focusTip.kind).toBe("focus")
    expect(focusTip.badge).toContain("9 повт")
  })

  test("detectWorkoutPRs catches new weight and e1RM records", () => {
    const previous: WorkoutLog[] = [
      {
        id: "w1",
        profileId: "dima",
        date: "2026-12-01",
        day: "A",
        startedAt: "2026-12-01T10:00:00Z",
        finishedAt: "2026-12-01T11:00:00Z",
        durationMin: 60,
        totalTonnageKg: 1000,
        totalSets: 3,
        note: "",
        prs: [],
        exercises: [
          {
            slot: "chest_flat",
            exerciseId: "bench_bb",
            exerciseName: "Жим штанги лежа",
            unit: "кг",
            sets: [{ id: "s1", weightKg: 40, reps: 8, rir: 2, completed: true }],
          },
        ],
      },
    ]

    const prs = detectWorkoutPRs(
      {
        exercises: [
          {
            slot: "chest_flat",
            exerciseId: "bench_bb",
            exerciseName: "Жим штанги лежа",
            unit: "кг",
            sets: [{ id: "s2", weightKg: 42.5, reps: 8, rir: 2, completed: true }],
          },
        ],
      },
      previous,
    )
    expect(prs.length).toBe(1)
    expect(prs[0]).toContain("42.5")
  })
})

describe("Body metrics & nutrition formulas", () => {
  test("calculates Dima metrics and nutrition accurately", () => {
    const m = PROFILES.dima.defaultMeasurements
    const res = calculateDimaMetrics(m, "stage1")
    expect(res.kpis[0].value).toBe("65.5 кг")
    expect(res.kpis[1].value).toBe((109 / 74).toFixed(2))
    expect(res.rows.length).toBe(10)

    const idealRes = calculateDimaMetrics(m, "ideal")
    const chestRow = idealRes.rows.find((r) => r.key === "chest")
    expect(chestRow?.target).toBe(104) // 16 * 6.5

    const nut = calculateNutrition("dima", m)
    const nutDelta = calculateNutrition("dima", m, { kcalDelta: 150, coachTip: "Больше риса" })
    expect(nutDelta.targetKcal).toBe(nut.targetKcal + 150)
    expect(nutDelta.coachTip).toBe("Больше риса")
  })

  test("calculates Zhenya metrics and enforces >= 1400 kcal floor", () => {
    const m = PROFILES.zhenya.defaultMeasurements
    const res = calculateZhenyaMetrics(m, "stage1")
    expect(res.kpis[0].value).toBe("61.6 кг")
    expect(res.kpis[1].value).toBe((61.6 / (1.62 * 1.62)).toFixed(1))

    const floorNut = calculateNutrition("zhenya", m, { kcalDelta: -500 })
    expect(floorNut.targetKcal).toBe(1400)

    const lighterNut = calculateNutrition("zhenya", { ...m, weight: 50 }, { kcalDelta: -300 })
    expect(lighterNut.targetKcal).toBe(1400)
  })
})

describe("AI Coach report and JSON patch workflow", () => {
  test("builds detailed Russian Markdown report with measurements, workouts, and schema", () => {
    const ps = createDefaultProfileState("dima")
    ps.workoutLogs.push({
      id: "w_test",
      profileId: "dima",
      date: "2026-12-28",
      day: "A",
      startedAt: "2026-12-28T10:00:00Z",
      finishedAt: "2026-12-28T10:55:00Z",
      durationMin: 55,
      totalTonnageKg: 2450,
      totalSets: 9,
      note: "Хорошая энергия",
      prs: ["Жим штанги лежа: рекорд веса 42.5 кг"],
      exercises: [
        {
          slot: "chest_flat",
          exerciseId: "bench_bb",
          exerciseName: "Жим штанги лежа",
          unit: "кг",
          sets: [
            { id: "1", weightKg: 42.5, reps: 8, rir: 2, completed: true },
            { id: "2", weightKg: 42.5, reps: 8, rir: 1, completed: true },
          ],
        },
      ],
    })

    const report = buildAiCoachReport({
      profileCfg: PROFILES.dima,
      profileState: ps,
      periodDays: 30,
      userNote: "Болит передняя дельта на жиме",
      now: new Date("2026-12-29T12:00:00Z"),
    })

    expect(report).toContain("# Запрос ИИ-тренеру — Дима")
    expect(report).toContain("Болит передняя дельта на жиме")
    expect(report).toContain("slot `chest_flat` | active `bench_bb`")
    expect(report).toContain("2026-12-28 · День A")
    expect(report).toContain("AiCoachPatchV1")
    expect(report).toContain('"profileId": "dima"')
  })

  test("extracts fenced JSON patch, validates strictly, applies and undoes cleanly", () => {
    const ps = createDefaultProfileState("dima")
    const aiReply = [
      "Отличная работа! Чтобы разгрузить плечо, переходим на жим гантелей лежа.",
      "",
      "```json",
      JSON.stringify({
        version: 1,
        profileId: "dima",
        summary: "Замена жима штанги на гантели и +150 ккал",
        slotChanges: [
          {
            slot: "chest_flat",
            selectExerciseId: "bench_db",
            sets: 4,
            reps: "8–12",
            restSec: 120,
            rir: "2",
            recommendedWeightKg: 14,
            coachNote: "Локти под 45 градусов, без боли в плече",
          },
        ],
        nutrition: {
          kcalDelta: 150,
          coachTip: "Добавь 50 г крупы в обед",
        },
        weeklyFocus: ["Контроль лопаток на жиме", "Сон не меньше 8 часов"],
      }),
      "```",
    ].join("\n")

    const parsed = parseAndValidateAiPatch(aiReply, PROFILES.dima, ps)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.diffs.length).toBe(3)

    const { nextState, record } = applyAiPatch(ps, parsed.patch)
    expect(nextState.selections.chest_flat).toBe("bench_db")
    expect(nextState.overrides.bench_db?.rest).toBe(120)
    expect(nextState.overrides.bench_db?.coachNote).toContain("Локти")
    expect(nextState.myWeights.bench_db).toBe("14")
    expect(nextState.nutritionOverride?.kcalDelta).toBe(150)
    expect(nextState.weeklyFocus).toEqual([
      "Контроль лопаток на жиме",
      "Сон не меньше 8 часов",
    ])
    expect(nextState.appliedPatches.length).toBe(1)

    const restored = undoAiPatch(nextState, record.id)
    expect(restored.selections.chest_flat).toBe("bench_bb")
    expect(restored.overrides.bench_db).toBeUndefined()
    expect(restored.myWeights.bench_db).toBeUndefined()
    expect(restored.nutritionOverride).toBeUndefined()
    expect(restored.weeklyFocus).toEqual([])
    expect(restored.appliedPatches.length).toBe(0)
  })

  test("rejects mismatched profileId, unknown exercise ID, and out-of-bounds values", () => {
    const ps = createDefaultProfileState("zhenya")

    const badProfile = parseAndValidateAiPatch(
      JSON.stringify({ version: 1, profileId: "dima", summary: "Oops" }),
      PROFILES.zhenya,
      ps,
    )
    expect(badProfile.ok).toBe(false)

    const badValues = parseAndValidateAiPatch(
      JSON.stringify({
        version: 1,
        profileId: "zhenya",
        summary: "Bad numbers",
        slotChanges: [
          {
            slot: "z_glutes_a",
            selectExerciseId: "non_existent_ex",
            sets: 12,
            restSec: 10,
            recommendedWeightKg: 999,
          },
        ],
        nutrition: { kcalDelta: -900 },
      }),
      PROFILES.zhenya,
      ps,
    )
    expect(badValues.ok).toBe(false)
    if (!badValues.ok) {
      expect(badValues.errors.length).toBeGreaterThanOrEqual(5)
    }
  })

  test("parses raw JSON directly and chooses the last fenced JSON block when prose includes examples", () => {
    const ps = createDefaultProfileState("zhenya")
    const rawPatch = JSON.stringify({
      version: 1,
      profileId: "zhenya",
      summary: "Мягкая коррекция питания",
      nutrition: { kcalDelta: -100, coachTip: "Держи 10 000 шагов" },
    })
    const rawRes = parseAndValidateAiPatch(rawPatch, PROFILES.zhenya, ps)
    expect(rawRes.ok).toBe(true)

    const multiBlock = [
      "Пример старого блока:",
      "```json",
      '{"not": "a valid patch"}',
      "```",
      "А вот финальный патч:",
      "```json",
      rawPatch,
      "```",
    ].join("\n")
    const multiRes = parseAndValidateAiPatch(multiBlock, PROFILES.zhenya, ps)
    expect(multiRes.ok).toBe(true)
    if (multiRes.ok) {
      expect(multiRes.patch.summary).toBe("Мягкая коррекция питания")
    }
  })

  test("rejects malformed backup JSON safely", () => {
    expect(parseBackupJson("{bad json").ok).toBe(false)
    expect(parseBackupJson('{"foo": 1}').ok).toBe(false)
  })
})
