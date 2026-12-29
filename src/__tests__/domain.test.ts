import { describe, expect, test } from "bun:test"
import { EXERCISE_MEDIA } from "../data/exercise-media"
import { PROFILES } from "../data/profiles"
import { parseBackupJson, serializeBackup } from "../db/backup"
import {
  DEFAULT_BASELINE_DATE,
  createDefaultAppState,
  createDefaultProfileState,
  migrateLegacyState,
  sanitizeProfileState,
  sanitizeStepperSession,
} from "../db/storage"
import {
  applyAiPatch,
  buildAiCoachReport,
  parseAndValidateAiPatch,
  undoAiPatch,
} from "../domain/ai-coach"
import {
  ageSuffix,
  calculateDimaMetrics,
  calculateNutrition,
  calculateZhenyaMetrics,
} from "../domain/body-metrics"
import {
  calculateTonnage,
  computeEpley1RM,
  computeStreak,
  detectWorkoutPRs,
  evaluateProgression,
  parseRepRange,
  recomputeWorkoutsPRs,
  syncMyWeightsFromLogs,
} from "../domain/progression"
import {
  computeStepperStreak,
  estimateStepperCalories,
  estimateStepperSteps,
  formatStepperClock,
  getDailyStepperSummary,
  getStepperElapsedSec,
  getStepperMilestoneCue,
  getWeekStepperDays,
} from "../domain/stepper"
import type { ActivityEntry, WorkoutLog } from "../types/models"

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
    expect(parseBackupJson('{"profiles": []}').ok).toBe(false)
    expect(parseBackupJson('{"profiles": {}}').ok).toBe(false)
    expect(parseBackupJson('{"profiles": {"dima": null}}').ok).toBe(false)
  })
})

describe("Review regression guards", () => {
  test("evaluateProgression drop-set guard and incomplete set count handling", () => {
    const benchBb = PROFILES.dima.pools.chest_flat.options[0] // 4 x 6-10, unit кг

    const dropSets = {
      slot: "chest_flat",
      exerciseId: benchBb.id,
      exerciseName: benchBb.name,
      unit: benchBb.unit,
      sets: [
        { id: "1", weightKg: 40, reps: 10, rir: 1, completed: true },
        { id: "2", weightKg: 30, reps: 10, rir: 1, completed: true },
        { id: "3", weightKg: 30, reps: 10, rir: 1, completed: true },
        { id: "4", weightKg: 30, reps: 10, rir: 1, completed: true },
      ],
    }
    const dropTip = evaluateProgression(benchBb, dropSets, 4)
    expect(dropTip.kind).toBe("focus")
    expect(dropTip.suggestedWeightKg).toBeUndefined()

    const incompleteSets = {
      slot: "chest_flat",
      exerciseId: benchBb.id,
      exerciseName: benchBb.name,
      unit: benchBb.unit,
      sets: [
        { id: "1", weightKg: 40, reps: 10, rir: 1, completed: true },
        { id: "2", weightKg: 40, reps: 10, rir: 1, completed: true },
      ],
    }
    const incompleteTip = evaluateProgression(benchBb, incompleteSets, 4)
    expect(incompleteTip.kind).toBe("focus")
    expect(incompleteTip.badge).toBe("Цель: 4×10")
    expect(incompleteTip.detail).toContain("2/4")
  })

  test("undoAiPatch only reverts touched slots/keys, preserves post-patch PRs, and blocks non-top undo", () => {
    const ps = createDefaultProfileState("dima")
    ps.myWeights.squat_bb = "50"
    ps.activeDrafts.A = {
      day: "A",
      startedAt: "2026-12-28T10:00:00Z",
      note: "",
      exercises: [
        {
          slot: "chest_flat",
          exerciseId: "bench_bb",
          exerciseName: "Жим штанги лежа",
          unit: "кг",
          sets: [
            { id: "s1", weightKg: 35, reps: 8, rir: 2, completed: true },
            { id: "s2", weightKg: 35, reps: 8, rir: null, completed: false },
            { id: "s3", weightKg: 35, reps: 8, rir: null, completed: false },
            { id: "s4", weightKg: 35, reps: 8, rir: null, completed: false },
          ],
        },
      ],
    }

    const patch1Res = parseAndValidateAiPatch(
      JSON.stringify({
        version: 1,
        profileId: "dima",
        summary: "Патч 1: правка жима",
        slotChanges: [
          {
            slot: "chest_flat",
            sets: 3,
            recommendedWeightKg: 42.5,
            coachNote: "Пауза внизу",
          },
        ],
      }),
      PROFILES.dima,
      ps,
    )
    expect(patch1Res.ok).toBe(true)
    if (!patch1Res.ok) return

    const applied1 = applyAiPatch(ps, patch1Res.patch, PROFILES.dima)
    // Draft updated: trailing uncompleted set trimmed to 3, uncompleted sets got 42.5, completed kept 35
    const draftChest = applied1.nextState.activeDrafts.A?.exercises[0]
    expect(draftChest?.sets.length).toBe(3)
    expect(draftChest?.sets[0].weightKg).toBe(35)
    expect(draftChest?.sets[1].weightKg).toBe(42.5)
    expect(draftChest?.sets[2].weightKg).toBe(42.5)

    // User sets a new PR on an untouched exercise AFTER patch 1
    const afterPr = {
      ...applied1.nextState,
      myWeights: {
        ...applied1.nextState.myWeights,
        squat_bb: "62.5",
      },
    }

    // Apply a second patch on nutrition
    const patch2Res = parseAndValidateAiPatch(
      JSON.stringify({
        version: 1,
        profileId: "dima",
        summary: "Патч 2: питание",
        nutrition: { kcalDelta: 200 },
      }),
      PROFILES.dima,
      afterPr,
    )
    expect(patch2Res.ok).toBe(true)
    if (!patch2Res.ok) return
    const applied2 = applyAiPatch(afterPr, patch2Res.patch, PROFILES.dima)

    // Attempting to undo non-top patch (patch 1 while patch 2 is on top) returns unchanged
    const blocked = undoAiPatch(applied2.nextState, applied1.record.id, PROFILES.dima)
    expect(blocked).toBe(applied2.nextState)
    expect(blocked.appliedPatches.length).toBe(2)

    // Undo top patch (patch 2) first, then patch 1
    const afterUndo2 = undoAiPatch(applied2.nextState, applied2.record.id, PROFILES.dima)
    expect(afterUndo2.nutritionOverride).toBeUndefined()
    expect(afterUndo2.myWeights.squat_bb).toBe("62.5")
    expect(afterUndo2.myWeights.bench_bb).toBe("42.5")

    const afterUndo1 = undoAiPatch(afterUndo2, applied1.record.id, PROFILES.dima)
    expect(afterUndo1.myWeights.bench_bb).toBeUndefined()
    expect(afterUndo1.overrides.bench_bb).toBeUndefined()
    // Post-patch PR on untouched exercise MUST be preserved
    expect(afterUndo1.myWeights.squat_bb).toBe("62.5")
  })

  test("parseAndValidateAiPatch supports aliases, rejects duplicate slots, and falls back past stray fences", () => {
    const ps = createDefaultProfileState("dima")

    const withAliasesAndStrayFence = [
      "Вот пример оформления:",
      "```markdown",
      "- Пункт 1",
      "- Пункт 2",
      "```",
      "А вот сам патч без ограждения:",
      JSON.stringify({
        version: 1,
        profileId: "dima",
        summary: "Алиасы и фолбэк",
        programChanges: [
          {
            slot: "chest_flat",
            selectExerciseId: "bench_db",
            rest: 120,
          },
        ],
        nutritionOverride: {
          kcalDelta: 100,
          coachTip: "Добавить сложные углеводы",
        },
      }),
    ].join("\n")

    const res = parseAndValidateAiPatch(withAliasesAndStrayFence, PROFILES.dima, ps)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.patch.slotChanges?.length).toBe(1)
    expect(res.patch.slotChanges?.[0].restSec).toBe(120)
    expect(res.patch.nutrition?.kcalDelta).toBe(100)

    const dupSlots = parseAndValidateAiPatch(
      JSON.stringify({
        version: 1,
        profileId: "dima",
        summary: "Дубликат",
        slotChanges: [
          { slot: "chest_flat", sets: 3 },
          { slot: "chest_flat", sets: 4 },
        ],
      }),
      PROFILES.dima,
      ps,
    )
    expect(dupSlots.ok).toBe(false)
    if (!dupSlots.ok) {
      expect(dupSlots.errors.some((e) => e.includes('Дублируется слот "chest_flat"'))).toBe(true)
    }
  })

  test("ageSuffix formats Russian age plurals accurately", () => {
    expect(ageSuffix(21)).toBe("год")
    expect(ageSuffix(24)).toBe("года")
    expect(ageSuffix(25)).toBe("лет")
    expect(ageSuffix(11)).toBe("лет")
    expect(ageSuffix(12)).toBe("лет")
    expect(ageSuffix(14)).toBe("лет")
    expect(ageSuffix(31)).toBe("год")
  })

  test("migrates legacy activeDraft into activeDrafts[day] and seeds default baseline date 2026-12-05", () => {
    const fresh = createDefaultProfileState("dima")
    expect(fresh.measurementsHistory[0].date).toBe(DEFAULT_BASELINE_DATE)
    expect(DEFAULT_BASELINE_DATE).toBe("2026-12-05")

    const migrated = sanitizeProfileState("dima", {
      day: "B",
      activeDraft: {
        day: "B",
        startedAt: "2026-12-20T09:00:00Z",
        note: "Утро",
        exercises: [
          {
            slot: "hinge_heavy",
            exerciseId: "rdl_bb",
            exerciseName: "Румынская тяга",
            sets: [{ id: "s1", weightKg: 50, reps: 8, rir: 2, completed: true }],
          },
        ],
      },
    })
    expect(migrated.activeDrafts.B).toBeDefined()
    expect(migrated.activeDrafts.B?.note).toBe("Утро")
    expect(migrated.activeDrafts.A).toBeUndefined()
    expect(migrated.measurementsHistory[0].date).toBe("2026-12-05")
  })

  test("computeStreak ignores future dates and recomputeWorkoutsPRs / syncMyWeightsFromLogs stay chronological", () => {
    const dates = new Set(["2026-12-27", "2026-12-28", "2026-12-29", "2027-01-15"])
    expect(computeStreak(dates, "2026-12-29")).toBe(3)

    const logs: WorkoutLog[] = [
      {
        id: "w_later",
        profileId: "dima",
        date: "2026-12-28",
        day: "A",
        startedAt: "2026-12-28T10:00:00Z",
        finishedAt: "2026-12-28T11:00:00Z",
        durationMin: 60,
        totalTonnageKg: 400,
        totalSets: 1,
        note: "",
        prs: [],
        exercises: [
          {
            slot: "chest_flat",
            exerciseId: "bench_db",
            exerciseName: "Жим гантелей лежа",
            unit: "кг ×2",
            sets: [{ id: "s2", weightKg: 20, reps: 10, rir: 1, completed: true }],
          },
        ],
      },
      {
        id: "w_backfill",
        profileId: "dima",
        date: "2026-12-10",
        day: "A",
        startedAt: "2026-12-10T10:00:00Z",
        finishedAt: "2026-12-10T11:00:00Z",
        durationMin: 60,
        totalTonnageKg: 320,
        totalSets: 1,
        note: "",
        prs: [],
        exercises: [
          {
            slot: "chest_flat",
            exerciseId: "bench_db",
            exerciseName: "Жим гантелей лежа",
            unit: "кг ×2",
            sets: [{ id: "s1", weightKg: 16, reps: 10, rir: 2, completed: true }],
          },
        ],
      },
    ]

    const recomputed = recomputeWorkoutsPRs(logs)
    const later = recomputed.find((l) => l.id === "w_later")
    const earlier = recomputed.find((l) => l.id === "w_backfill")
    expect(earlier?.prs).toEqual([])
    expect(later?.prs.length).toBe(1)
    expect(later?.prs[0]).toContain("20 кг ×2")

    // Syncing myWeights after backfilling older lighter workout must keep latest chronological weight (20)
    const synced = syncMyWeightsFromLogs(recomputed, { bench_db: "20" }, new Set(["bench_db"]))
    expect(synced.bench_db).toBe("20")

    // Deleting latest workout rolls myWeights back to the remaining older workout (16)
    const afterDelete = syncMyWeightsFromLogs(
      recomputed.filter((l) => l.id !== "w_later"),
      synced,
      new Set(["bench_db"]),
    )
    expect(afterDelete.bench_db).toBe("16")
  })
})

describe("Stepper domain engine, storage, AI coach & FitlyHub backups", () => {
  test("getStepperElapsedSec handles running, paused, and null sessions", () => {
    expect(getStepperElapsedSec(null, 1_700_000_000_000)).toBe(0)

    const paused = {
      status: "paused" as const,
      startedAt: "2026-12-29T08:00:00Z",
      lastResumedAt: null,
      accumulatedSec: 945,
      pace: "normal" as const,
    }
    expect(getStepperElapsedSec(paused, 1_700_000_500_000)).toBe(945)

    const running = {
      status: "running" as const,
      startedAt: "2026-12-29T08:00:00Z",
      lastResumedAt: 1_700_000_000_000,
      accumulatedSec: 600,
      pace: "brisk" as const,
    }
    expect(getStepperElapsedSec(running, 1_700_000_090_000)).toBe(690)
    expect(formatStepperClock(599)).toBe("09:59")
    expect(formatStepperClock(3600)).toBe("1:00:00")
    expect(formatStepperClock(3665)).toBe("1:01:05")
  })

  test("estimateStepperCalories computes honest net kcal and orders brisk > normal > easy", () => {
    const easyKcal = estimateStepperCalories(3600, 61.6, "easy")
    const normalKcal = estimateStepperCalories(3600, 61.6, "normal")
    const briskKcal = estimateStepperCalories(3600, 61.6, "brisk")

    expect(normalKcal).toBe(259)
    expect(briskKcal).toBeGreaterThan(normalKcal)
    expect(normalKcal).toBeGreaterThan(easyKcal)
    expect(estimateStepperCalories(0, 61.6, "normal")).toBe(0)
  })

  test("estimateStepperSteps scales linearly with pace spm", () => {
    expect(estimateStepperSteps(3600, "easy")).toBe(3300)
    expect(estimateStepperSteps(3600, "normal")).toBe(4080)
    expect(estimateStepperSteps(3600, "brisk")).toBe(4800)
    expect(estimateStepperSteps(1800, "normal")).toBe(2040)
  })

  test("getDailyStepperSummary sums split morning + evening sessions to hit 60m goal", () => {
    const activities: ActivityEntry[] = [
      {
        id: "s_am",
        profileId: "zhenya",
        date: "2026-12-29",
        type: "stepper",
        label: "Степпер (средний темп)",
        durationMin: 30,
        steps: 2040,
        caloriesEst: 129,
      },
      {
        id: "s_pm",
        profileId: "zhenya",
        date: "2026-12-29",
        type: "stepper",
        label: "Степпер (средний темп)",
        durationMin: 30,
        steps: 2040,
        caloriesEst: 130,
      },
      {
        id: "other_day",
        profileId: "zhenya",
        date: "2026-12-28",
        type: "stepper",
        label: "Степпер (средний темп)",
        durationMin: 45,
        steps: 3060,
        caloriesEst: 194,
      },
      {
        id: "non_stepper",
        profileId: "zhenya",
        date: "2026-12-29",
        type: "cardio",
        label: "Кардио",
        durationMin: 20,
      },
    ]

    const summary = getDailyStepperSummary(activities, "2026-12-29", 60)
    expect(summary.completedMin).toBe(60)
    expect(summary.completedSteps).toBe(4080)
    expect(summary.completedKcal).toBe(259)
    expect(summary.sessionsCount).toBe(2)
    expect(summary.pct).toBe(100)
    expect(summary.remainingMin).toBe(0)
    expect(summary.goalReached).toBe(true)

    const week = getWeekStepperDays(activities, "2026-12-29", 60)
    expect(week.length).toBe(7)
    expect(week[0].weekdayShort).toBe("Пн")
    expect(week[0].date).toBe("2026-12-28")
    expect(week[0].minutes).toBe(45)
    expect(week[1].date).toBe("2026-12-29")
    expect(week[1].isToday).toBe(true)
    expect(week[1].goalReached).toBe(true)
    expect(getStepperMilestoneCue(10)).toContain("ПЯТКУ")
    expect(getStepperMilestoneCue(60)).toContain("выполнен")
  })

  test("computeStepperStreak ignores future dates and distinguishes activeStreak vs goalStreak", () => {
    const activities: ActivityEntry[] = [
      // Future date should be ignored completely
      {
        id: "fut",
        profileId: "zhenya",
        date: "2027-01-05",
        type: "stepper",
        label: "Степпер",
        durationMin: 60,
      },
      // Today: 60 min (meets goal & active)
      {
        id: "d0",
        profileId: "zhenya",
        date: "2026-12-29",
        type: "stepper",
        label: "Степпер",
        durationMin: 60,
      },
      // Yesterday: 60 min (meets goal & active)
      {
        id: "d1",
        profileId: "zhenya",
        date: "2026-12-28",
        type: "stepper",
        label: "Степпер",
        durationMin: 60,
      },
      // 2 days ago: 25 min (meets active >= 15, does NOT meet goal 60)
      {
        id: "d2",
        profileId: "zhenya",
        date: "2026-12-27",
        type: "stepper",
        label: "Степпер",
        durationMin: 25,
      },
      // 3 days ago: 10 min (below active threshold 15 -> breaks activeStreak)
      {
        id: "d3",
        profileId: "zhenya",
        date: "2026-12-26",
        type: "stepper",
        label: "Степпер",
        durationMin: 10,
      },
    ]

    const streaks = computeStepperStreak(activities, 60, "2026-12-29")
    expect(streaks.goalStreak).toBe(2)
    expect(streaks.activeStreak).toBe(3)
  })

  test("buildAiCoachReport includes stepper stats line in Section 2", () => {
    const ps = createDefaultProfileState("zhenya")
    ps.activities.push(
      {
        id: "st1",
        profileId: "zhenya",
        date: "2026-12-28",
        type: "stepper",
        label: "Степпер (средний темп)",
        durationMin: 60,
        steps: 4080,
        caloriesEst: 259,
      },
      {
        id: "st2",
        profileId: "zhenya",
        date: "2026-12-29",
        type: "stepper",
        label: "Степпер (средний темп)",
        durationMin: 30,
        steps: 2040,
        caloriesEst: 129,
      },
    )

    const report = buildAiCoachReport({
      profileCfg: PROFILES.zhenya,
      profileState: ps,
      periodDays: 30,
      userNote: "",
      now: new Date("2026-12-29T12:00:00Z"),
    })

    expect(report).toContain(
      "- **Степпер (план 60 мин/день):** 2 сессий, суммарно 90 мин (1.5 ч), план дня закрыт в 1 дн., ~388 ккал",
    )
  })

  test("sanitizeProfileState persists stepper activity, stepperGoalMin defaults, and activeStepper", () => {
    expect(createDefaultProfileState("zhenya").stepperGoalMin).toBe(60)
    expect(createDefaultProfileState("dima").stepperGoalMin).toBe(30)
    expect(createDefaultProfileState("zhenya").activeStepper).toBeNull()

    const sanitized = sanitizeProfileState("zhenya", {
      stepperGoalMin: 75,
      activeStepper: {
        status: "running",
        startedAt: "2026-12-29T07:00:00Z",
        lastResumedAt: 1_700_000_000_000,
        accumulatedSec: 300,
        pace: "brisk",
      },
      activities: [
        {
          id: "st_ok",
          date: "2026-12-29",
          type: "stepper",
          label: "Степпер (бодрый темп)",
          durationMin: 60,
          steps: 4800,
          caloriesEst: 323,
        },
      ],
    })

    expect(sanitized.stepperGoalMin).toBe(75)
    expect(sanitized.activeStepper?.status).toBe("running")
    expect(sanitized.activeStepper?.pace).toBe("brisk")
    expect(sanitized.activities.length).toBe(1)
    expect(sanitized.activities[0].type).toBe("stepper")

    // Invalid bounds & corrupt activeStepper rejected cleanly
    const clamped = sanitizeProfileState("dima", {
      stepperGoalMin: 999,
      activeStepper: {
        status: "running",
        startedAt: "2026-12-29T07:00:00Z",
        lastResumedAt: null,
        accumulatedSec: -5,
        pace: "normal",
      },
    })
    expect(clamped.stepperGoalMin).toBe(180)
    expect(clamped.activeStepper).toBeNull()
    expect(sanitizeStepperSession({ status: "bogus" })).toBeNull()
  })

  test("parseBackupJson accepts both fitlyhub and legacy fullbody-pro backups", () => {
    const state = createDefaultAppState("zhenya")
    const serialized = serializeBackup(state)
    expect(serialized).toContain('"app": "fitlyhub"')

    const fitlyParsed = parseBackupJson(serialized)
    expect(fitlyParsed.ok).toBe(true)

    const legacyJson = JSON.stringify({
      app: "fullbody-pro",
      exportedAt: "2026-12-01T10:00:00Z",
      ...state,
    })
    const legacyParsed = parseBackupJson(legacyJson)
    expect(legacyParsed.ok).toBe(true)

    const noAppJson = JSON.stringify(state)
    const noAppParsed = parseBackupJson(noAppJson)
    expect(noAppParsed.ok).toBe(true)

    const foreignJson = JSON.stringify({
      app: "other-app",
      ...state,
    })
    expect(parseBackupJson(foreignJson).ok).toBe(false)
  })
})
