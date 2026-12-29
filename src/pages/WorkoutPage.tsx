import { useEffect, useMemo, useState } from "react"
import { ExerciseDetailModal } from "../components/ExerciseDetailModal"
import { ExercisePhotoViewer } from "../components/ExercisePhotoViewer"
import {
  IconCalendar,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconClock,
  IconClose,
  IconCoach,
  IconEdit,
  IconFlame,
  IconLightbulb,
  IconMinus,
  IconPause,
  IconPlay,
  IconPlus,
  IconRefresh,
  IconSliders,
  IconSparkles,
  IconStepper,
  IconSwap,
  IconTrophy,
} from "../components/Icons"
import { NumericInput } from "../components/NumericInput"
import { SwapExerciseSheet } from "../components/SwapExerciseSheet"
import {
  DIFFICULTY_META,
  EQUIPMENT_LABELS_RU,
  getExerciseGuide,
} from "../data/exercise-guides"
import { getExerciseMedia } from "../data/exercise-media"
import { getResolvedExercise, getSlotOptions } from "../data/profiles"
import { todayIsoDate } from "../db/storage"
import {
  calculateTonnage,
  countCompletedSets,
  detectWorkoutPRs,
  evaluateProgression,
  formatRest,
  getPreviousExerciseLog,
  getScaledWeightText,
  getWeightStep,
  parseRepRange,
  recomputeWorkoutsPRs,
  syncMyWeightsFromLogs,
} from "../domain/progression"
import { getDailyStepperSummary } from "../domain/stepper"
import { buildWarmupPlan } from "../domain/workout-helpers"
import type {
  ActiveWorkoutDraft,
  ActiveWorkoutExercise,
  CustomExerciseOverride,
  DayKey,
  ExerciseDef,
  LevelKey,
  ProfileConfig,
  ProfileState,
  SetLog,
  UserCustomExercise,
  WorkoutLog,
} from "../types/models"

export interface WorkoutPageProps {
  profileCfg: ProfileConfig
  profileState: ProfileState
  targetWorkoutDate: string | null
  isOnline: boolean
  beginnerMode: boolean
  onClearTargetWorkoutDate: () => void
  onOpenStepper: () => void
  onUpdateProfile: (updater: (prev: ProfileState) => ProfileState) => void
  onStartTimer: (seconds: number, label: string) => void
  onToast: (message: string) => void
}

type UtilityDrawer = "params" | "warmup" | null

function makeSetId(slot: string, index: number): string {
  return `s_${slot}_${index}`
}

function parseOptionalNumber(raw: string): number | null {
  const clean = raw.replace(",", ".").trim()
  if (!clean) return null
  const num = Number(clean)
  if (!Number.isFinite(num) || num < 0) return null
  return Math.round(num * 10) / 10
}

function buildDraftExercise(
  profileCfg: ProfileConfig,
  profileState: ProfileState,
  slot: string,
  existing?: ActiveWorkoutExercise,
): ActiveWorkoutExercise {
  const ex = getResolvedExercise(profileCfg, profileState, slot)
  if (existing && existing.exerciseId === ex.id) {
    const sets = [...existing.sets]
    while (sets.length < ex.sets) {
      const last = sets[sets.length - 1]
      sets.push({
        id: makeSetId(slot, sets.length),
        weightKg: last ? last.weightKg : null,
        reps: last ? last.reps : null,
        rir: null,
        completed: false,
      })
    }
    while (sets.length > ex.sets && !sets[sets.length - 1].completed) {
      sets.pop()
    }
    return {
      ...existing,
      exerciseName: ex.name,
      unit: ex.unit,
      sets,
    }
  }

  const prevLog = getPreviousExerciseLog(profileState.workoutLogs, ex.id)
  const prevWorking = prevLog
    ? prevLog.exercise.sets.filter((s) => s.completed && !s.isWarmup)
    : []
  const savedW = parseOptionalNumber(profileState.myWeights[ex.id] ?? "")

  const sets: SetLog[] = Array.from({ length: ex.sets }, (_, i) => {
    const prevSet = prevWorking[i] ?? prevWorking[prevWorking.length - 1]
    return {
      id: makeSetId(slot, i),
      weightKg: prevSet?.weightKg ?? savedW,
      reps: prevSet?.reps ?? null,
      rir: null,
      completed: false,
    }
  })

  return {
    slot,
    exerciseId: ex.id,
    exerciseName: ex.name,
    unit: ex.unit,
    sets,
  }
}

function buildDraftForDay(
  profileCfg: ProfileConfig,
  profileState: ProfileState,
  day: DayKey,
): ActiveWorkoutDraft {
  const existing = profileState.activeDrafts[day] ?? null

  const exercises = profileCfg.daySlots[day].map((slot) => {
    const match = existing?.exercises.find((e) => e.slot === slot)
    return buildDraftExercise(profileCfg, profileState, slot, match)
  })

  return {
    day,
    startedAt: existing?.startedAt ?? new Date().toISOString(),
    note: existing?.note ?? "",
    exercises,
  }
}

export function WorkoutPage(props: WorkoutPageProps) {
  const cfg = props.profileCfg
  const ps = props.profileState
  const [swapSlot, setSwapSlot] = useState<string | null>(null)
  const [swappedHighlight, setSwappedHighlight] = useState<string | null>(null)
  const [detailSlot, setDetailSlot] = useState<string | null>(null)
  const [saveModalOpen, setSaveModalOpen] = useState(false)
  const [saveDate, setSaveDate] = useState(todayIsoDate())
  const [saveDuration, setSaveDuration] = useState("55")
  const [saveNote, setSaveNote] = useState("")
  const [confirmAction, setConfirmAction] = useState<"draft" | "plan" | null>(null)
  const [openDrawer, setOpenDrawer] = useState<UtilityDrawer>(null)
  const [checkedWarmups, setCheckedWarmups] = useState<Record<string, boolean>>({})
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({})
  const [nowTick, setNowTick] = useState(Date.now())

  useEffect(() => {
    setCheckedWarmups({})
    setOpenNotes({})
    setConfirmAction(null)
  }, [cfg.id, ps.day])

  const draft = useMemo(
    () => buildDraftForDay(cfg, ps, ps.day),
    [cfg, ps],
  )

  const completedSetsCount = useMemo(
    () => countCompletedSets(draft.exercises),
    [draft.exercises],
  )
  const totalSetsCount = useMemo(
    () => draft.exercises.reduce((sum, ex) => sum + ex.sets.length, 0),
    [draft.exercises],
  )
  const currentTonnage = useMemo(
    () => calculateTonnage(draft.exercises),
    [draft.exercises],
  )

  const progressPct =
    totalSetsCount > 0
      ? Math.min(100, Math.round((completedSetsCount / totalSetsCount) * 100))
      : 0

  const hasLiveSession = Boolean(ps.activeDrafts[ps.day]) && completedSetsCount > 0

  useEffect(() => {
    if (!hasLiveSession) return
    const id = window.setInterval(() => setNowTick(Date.now()), 30000)
    return () => window.clearInterval(id)
  }, [hasLiveSession])

  useEffect(() => {
    if (!saveModalOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setSaveModalOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener("keydown", onKey)
    }
  }, [saveModalOpen])

  const elapsedMin = hasLiveSession
    ? Math.max(1, Math.round((nowTick - new Date(draft.startedAt).getTime()) / 60000))
    : 0

  const weeklyVolume = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const grp of cfg.volGroups) {
      counts[grp] = 0
    }
    const days: DayKey[] = ["A", "B", "C"]
    for (const d of days) {
      for (const slot of cfg.daySlots[d]) {
        const g = cfg.pools[slot].volGroup
        if (counts[g] !== undefined) {
          counts[g] += getResolvedExercise(cfg, ps, slot).sets
        }
      }
    }
    return Object.entries(counts)
  }, [cfg, ps])

  const firstSlot = cfg.daySlots[ps.day][0]
  const firstResolvedEx = useMemo(
    () => getResolvedExercise(cfg, ps, firstSlot),
    [cfg, ps, firstSlot],
  )
  const firstTargetWeightKg = useMemo(() => {
    const firstDraftEx = draft.exercises[0]
    const draftWeight = firstDraftEx?.sets.find(
      (s) => s.weightKg !== null && s.weightKg > 0,
    )?.weightKg
    if (draftWeight !== undefined && draftWeight !== null) return draftWeight
    const savedW = parseOptionalNumber(ps.myWeights[firstResolvedEx.id] ?? "")
    if (savedW !== null && savedW > 0) return savedW
    return firstResolvedEx.w ? firstResolvedEx.w[ps.level][0] : null
  }, [draft.exercises, ps.myWeights, ps.level, firstResolvedEx])

  const warmupSteps = useMemo(
    () => buildWarmupPlan(ps.day, firstResolvedEx, firstTargetWeightKg),
    [ps.day, firstResolvedEx, firstTargetWeightKg],
  )
  const checkedWarmupCount = useMemo(
    () => warmupSteps.filter((step) => checkedWarmups[step.id]).length,
    [warmupSteps, checkedWarmups],
  )

  const mutateDraft = (updater: (cur: ActiveWorkoutDraft) => ActiveWorkoutDraft) => {
    props.onUpdateProfile((prev) => {
      const baseDraft = buildDraftForDay(cfg, prev, prev.day)
      const existing = prev.activeDrafts[prev.day]
      const startedAt = existing ? existing.startedAt : new Date().toISOString()
      const nextDraft = updater({ ...baseDraft, startedAt })
      return {
        ...prev,
        activeDrafts: {
          ...prev.activeDrafts,
          [prev.day]: nextDraft,
        },
      }
    })
  }

  const handleSelectDay = (day: DayKey) => {
    if (day === ps.day) return
    setConfirmAction(null)
    props.onUpdateProfile((prev) => ({
      ...prev,
      day,
    }))
  }

  const handleSetLevel = (level: LevelKey) => {
    props.onUpdateProfile((prev) => ({
      ...prev,
      level,
    }))
  }

  const handleSetField = (
    slot: string,
    setIdx: number,
    field: "weightKg" | "reps" | "rir",
    val: number | null,
  ) => {
    mutateDraft((cur) => ({
      ...cur,
      exercises: cur.exercises.map((ex) => {
        if (ex.slot !== slot) return ex
        return {
          ...ex,
          sets: ex.sets.map((set, idx) =>
            idx === setIdx ? { ...set, [field]: val } : set,
          ),
        }
      }),
    }))
  }

  const handleStepSetWeight = (
    slot: string,
    setIdx: number,
    delta: number,
    fallbackWeight: number | null,
  ) => {
    mutateDraft((cur) => ({
      ...cur,
      exercises: cur.exercises.map((ex) => {
        if (ex.slot !== slot) return ex
        return {
          ...ex,
          sets: ex.sets.map((set, idx) => {
            if (idx !== setIdx) return set
            const base = set.weightKg ?? fallbackWeight ?? 0
            const next = Math.max(0, Math.round((base + delta) * 10) / 10)
            return { ...set, weightKg: next }
          }),
        }
      }),
    }))
  }

  const handleToggleSetDone = (
    slot: string,
    setIndex: number,
    exDef: ExerciseDef,
    prevSet: SetLog | undefined,
  ) => {
    const targetEx = draft.exercises.find((e) => e.slot === slot)
    const targetSet = targetEx?.sets[setIndex]
    if (!targetSet) return

    const nextCompleted = !targetSet.completed
    const range = parseRepRange(exDef.reps)
    const savedW = parseOptionalNumber(ps.myWeights[exDef.id] ?? "")

    mutateDraft((cur) => ({
      ...cur,
      exercises: cur.exercises.map((ex) => {
        if (ex.slot !== slot) return ex
        return {
          ...ex,
          sets: ex.sets.map((set, idx) => {
            if (idx !== setIndex) return set
            const filledWeight =
              set.weightKg ?? prevSet?.weightKg ?? savedW ?? (exDef.w ? exDef.w[ps.level][0] : null)
            const filledReps =
              set.reps ?? prevSet?.reps ?? range.min
            return {
              ...set,
              weightKg: nextCompleted ? filledWeight : set.weightKg,
              reps: nextCompleted ? filledReps : set.reps,
              completed: nextCompleted,
              completedAt: nextCompleted ? new Date().toISOString() : undefined,
            }
          }),
        }
      }),
    }))

    if (nextCompleted) {
      props.onStartTimer(exDef.rest, exDef.name)
    }
  }

  const handleAddSet = (slot: string) => {
    mutateDraft((cur) => ({
      ...cur,
      exercises: cur.exercises.map((ex) => {
        if (ex.slot !== slot || ex.sets.length >= 10) return ex
        const last = ex.sets[ex.sets.length - 1]
        return {
          ...ex,
          sets: [
            ...ex.sets,
            {
              id: makeSetId(slot, ex.sets.length),
              weightKg: last ? last.weightKg : null,
              reps: last ? last.reps : null,
              rir: null,
              completed: false,
            },
          ],
        }
      }),
    }))
  }

  const handleRemoveSet = (slot: string) => {
    mutateDraft((cur) => ({
      ...cur,
      exercises: cur.exercises.map((ex) => {
        if (ex.slot !== slot || ex.sets.length <= 1) return ex
        return {
          ...ex,
          sets: ex.sets.slice(0, -1),
        }
      }),
    }))
  }

  const handleExerciseNote = (slot: string, note: string) => {
    mutateDraft((cur) => ({
      ...cur,
      exercises: cur.exercises.map((ex) =>
        ex.slot === slot ? { ...ex, note } : ex,
      ),
    }))
  }

  const handleOpenSaveModal = () => {
    if (completedSetsCount === 0) {
      props.onToast("Отметь хотя бы один выполненный подход")
      return
    }
    setSaveDate(props.targetWorkoutDate ?? todayIsoDate())
    const mins = Math.max(10, Math.min(240, elapsedMin || 50))
    setSaveDuration(String(mins))
    setSaveNote(draft.note)
    setSaveModalOpen(true)
  }

  const previewPRs = useMemo(() => {
    if (!saveModalOpen) return []
    const targetDate = saveDate || props.targetWorkoutDate || todayIsoDate()
    const priorLogs = ps.workoutLogs.filter((log) => log.date <= targetDate)
    return detectWorkoutPRs({ exercises: draft.exercises }, priorLogs)
  }, [saveModalOpen, saveDate, props.targetWorkoutDate, draft.exercises, ps.workoutLogs])

  const handleConfirmSaveWorkout = () => {
    const completedExercises = draft.exercises.map((ex) => ({
      ...ex,
      sets: ex.sets.filter((s) => s.completed),
    }))
    const nonEmpty = completedExercises.filter((ex) => ex.sets.length > 0)
    const durationMin = Math.max(5, Math.min(300, parseInt(saveDuration, 10) || 45))
    const tonnage = calculateTonnage(nonEmpty)
    const totalSets = countCompletedSets(nonEmpty)
    const targetDate = saveDate || props.targetWorkoutDate || todayIsoDate()
    const priorLogs = ps.workoutLogs.filter((l) => l.date <= targetDate)
    const prs = detectWorkoutPRs({ exercises: nonEmpty }, priorLogs)

    const log: WorkoutLog = {
      id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      profileId: cfg.id,
      date: targetDate,
      day: ps.day,
      startedAt: draft.startedAt,
      finishedAt: new Date().toISOString(),
      durationMin,
      totalTonnageKg: tonnage,
      totalSets,
      note: saveNote.trim(),
      exercises: nonEmpty,
      prs,
    }

    const affectedIds = new Set(nonEmpty.map((e) => e.exerciseId))

    props.onUpdateProfile((prev) => {
      const nextLogs = recomputeWorkoutsPRs([log, ...prev.workoutLogs])
      const nextMyWeights = syncMyWeightsFromLogs(nextLogs, prev.myWeights, affectedIds)
      const nextDrafts = { ...prev.activeDrafts }
      delete nextDrafts[prev.day]
      return {
        ...prev,
        myWeights: nextMyWeights,
        activeDrafts: nextDrafts,
        workoutLogs: nextLogs,
      }
    })

    setSaveModalOpen(false)
    props.onClearTargetWorkoutDate()
    props.onToast(
      prs.length > 0
        ? `Тренировка сохранена! Новых PR: ${prs.length}`
        : `Тренировка дня ${ps.day} сохранена в календарь`,
    )
  }

  const handleResetDraft = () => {
    props.onUpdateProfile((prev) => {
      const nextDrafts = { ...prev.activeDrafts }
      delete nextDrafts[prev.day]
      return {
        ...prev,
        activeDrafts: nextDrafts,
      }
    })
    setConfirmAction(null)
    props.onToast(`Черновик дня ${ps.day} сброшен`)
  }

  const handleResetPlan = () => {
    const defaults: Record<string, string> = {}
    for (const slot of Object.keys(cfg.pools)) {
      defaults[slot] = cfg.pools[slot].options[0].id
    }
    props.onUpdateProfile((prev) => ({
      ...prev,
      selections: defaults,
      overrides: {},
      activeDrafts: {},
    }))
    setConfirmAction(null)
    props.onToast("План возвращен к базовому")
  }

  const handleChooseSwap = (slot: string, exerciseId: string) => {
    props.onUpdateProfile((prev) => {
      const nextSelections = { ...prev.selections, [slot]: exerciseId }
      const updatedState = { ...prev, selections: nextSelections }
      const currentDayDraft = prev.activeDrafts[prev.day]
      const nextDrafts = currentDayDraft
        ? {
            ...prev.activeDrafts,
            [prev.day]: {
              ...currentDayDraft,
              exercises: currentDayDraft.exercises.map((ex) =>
                ex.slot === slot ? buildDraftExercise(cfg, updatedState, slot) : ex,
              ),
            },
          }
        : prev.activeDrafts
      return {
        ...prev,
        selections: nextSelections,
        activeDrafts: nextDrafts,
      }
    })
    setSwapSlot(null)
    setSwappedHighlight(slot)
    props.onToast("Упражнение и параметры обновлены")
    window.setTimeout(() => setSwappedHighlight(null), 1400)
  }

  const handleAddCustomExercise = (created: UserCustomExercise) => {
    props.onUpdateProfile((prev) => {
      const nextCustom = [...prev.customExercises, created]
      const nextSelections = { ...prev.selections, [created.slot]: created.id }
      const updatedState = {
        ...prev,
        customExercises: nextCustom,
        selections: nextSelections,
      }
      const currentDayDraft = prev.activeDrafts[prev.day]
      const nextDrafts = currentDayDraft
        ? {
            ...prev.activeDrafts,
            [prev.day]: {
              ...currentDayDraft,
              exercises: currentDayDraft.exercises.map((ex) =>
                ex.slot === created.slot
                  ? buildDraftExercise(cfg, updatedState, created.slot)
                  : ex,
              ),
            },
          }
        : prev.activeDrafts
      return {
        ...prev,
        customExercises: nextCustom,
        selections: nextSelections,
        activeDrafts: nextDrafts,
      }
    })
    setSwapSlot(null)
    props.onToast(`Добавлено: ${created.name}`)
  }

  const handleDeleteCustomExercise = (exerciseId: string, slot: string) => {
    props.onUpdateProfile((prev) => {
      const nextCustom = prev.customExercises.filter((ex) => ex.id !== exerciseId)
      const nextSelections = { ...prev.selections }
      if (nextSelections[slot] === exerciseId) {
        nextSelections[slot] = cfg.pools[slot].options[0].id
      }
      const updatedState = {
        ...prev,
        customExercises: nextCustom,
        selections: nextSelections,
      }
      const nextDrafts = { ...prev.activeDrafts }
      for (const dayKey of ["A", "B", "C"] as DayKey[]) {
        const d = nextDrafts[dayKey]
        if (!d) continue
        if (d.exercises.some((ex) => ex.exerciseId === exerciseId)) {
          nextDrafts[dayKey] = {
            ...d,
            exercises: d.exercises.map((ex) =>
              ex.exerciseId === exerciseId
                ? buildDraftExercise(cfg, updatedState, ex.slot)
                : ex,
            ),
          }
        }
      }
      return {
        ...prev,
        customExercises: nextCustom,
        selections: nextSelections,
        activeDrafts: nextDrafts,
      }
    })
    props.onToast("Своё упражнение удалено")
  }

  const handleSaveOverride = (
    exerciseId: string,
    override: CustomExerciseOverride | null,
  ) => {
    props.onUpdateProfile((prev) => {
      const nextOverrides = { ...prev.overrides }
      if (override === null) {
        delete nextOverrides[exerciseId]
      } else {
        nextOverrides[exerciseId] = override
      }
      return {
        ...prev,
        overrides: nextOverrides,
      }
    })
    props.onToast(override ? "Параметры упражнения сохранены" : "Сброшено к базовым параметрам")
  }

  const validDetailSlot = detailSlot && cfg.pools[detailSlot] ? detailSlot : null
  const detailResolved = validDetailSlot
    ? getResolvedExercise(cfg, ps, validDetailSlot)
    : null
  const detailBase = validDetailSlot
    ? getSlotOptions(cfg, ps, validDetailSlot).find((o) => o.id === detailResolved?.id) ?? null
    : null

  const levelLabel =
    ps.level === "start" ? "Старт" : ps.level === "mid" ? "3–6 мес" : "Цель"

  const showStepperStrip =
    ps.stepperGoalMin >= 45 || ps.activeStepper !== null || cfg.id === "zhenya"
  const stepperToday = useMemo(
    () => getDailyStepperSummary(ps.activities, todayIsoDate(), ps.stepperGoalMin),
    [ps.activities, ps.stepperGoalMin],
  )

  return (
    <section className="page active">
      {/* Hero Workout Header */}
      <div className="page-hero">
        <img
          src="./art/hero-workout.webp"
          alt=""
          className="page-hero-bg"
          aria-hidden="true"
        />
        <div className="page-hero-scrim" aria-hidden="true" />
        <div className="page-hero-content">
          <div className="page-hero-kicker">
            {hasLiveSession
              ? `Тренировка идёт · ${elapsedMin} мин`
              : `День ${ps.day} · Программа Full Body`}
          </div>
          <h2 className="page-hero-title">{cfg.dayLabels[ps.day]}</h2>
          <div className="page-hero-sub">
            Подходов: {completedSetsCount} / {totalSetsCount}
            {currentTonnage > 0 ? ` · Тоннаж ${Math.round(currentTonnage)} кг` : ""}
          </div>
          <div className="page-hero-bar">
            <div className="page-hero-bar-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <div className="page-hero-footer">
            <button
              type="button"
              className="btn-primary btn-compact"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              onClick={handleOpenSaveModal}
            >
              <IconCheck size={14} />
              <span>Сохранить</span>
            </button>
          </div>
        </div>
      </div>

      {/* Day switcher */}
      <div className="day-bar">
        {(["A", "B", "C"] as DayKey[]).map((day) => {
          const dayDraft = ps.activeDrafts[day]
          const hasDraftDone =
            dayDraft !== undefined && countCompletedSets(dayDraft.exercises) > 0
          return (
            <button
              key={day}
              type="button"
              className={`day-btn ${ps.day === day ? "active" : ""}`}
              onClick={() => handleSelectDay(day)}
            >
              {hasDraftDone && (
                <span className="day-draft-dot" title="Есть выполненные подходы" />
              )}
              <strong>День {day}</strong>
              <span>{cfg.dayLabels[day]}</span>
            </button>
          )
        })}
      </div>

      {/* Target backdate banner */}
      {props.targetWorkoutDate && props.targetWorkoutDate !== todayIsoDate() && (
        <div className="target-date-banner">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <IconCalendar size={14} />
            <span>Запись за {props.targetWorkoutDate}</span>
          </span>
          <button
            type="button"
            className="btn-inline"
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
            onClick={props.onClearTargetWorkoutDate}
          >
            <IconClose size={13} />
            <span>Сегодня</span>
          </button>
        </div>
      )}

      {/* Compact Utility Row */}
      <div className="utility-row">
        <button
          type="button"
          className={`utility-pill ${openDrawer === "params" ? "open" : ""}`}
          aria-expanded={openDrawer === "params"}
          onClick={() => setOpenDrawer((cur) => (cur === "params" ? null : "params"))}
        >
          <IconSliders size={14} />
          <span>Параметры · {levelLabel}</span>
          <IconChevronDown size={14} />
        </button>
        <button
          type="button"
          className={`utility-pill ${openDrawer === "warmup" ? "open" : ""}`}
          aria-expanded={openDrawer === "warmup"}
          onClick={() => setOpenDrawer((cur) => (cur === "warmup" ? null : "warmup"))}
        >
          <IconFlame size={14} />
          <span>
            Разминка · {checkedWarmupCount}/{warmupSteps.length}
          </span>
          <IconChevronDown size={14} />
        </button>
      </div>

      {openDrawer === "params" && (
        <div className="drawer-panel">
          <div className="meta-top" style={{ marginBottom: 9 }}>
            <div className="level-group" role="group" aria-label="Ориентир весов">
              {(
                [
                  ["start", "Старт"],
                  ["mid", "3–6 мес"],
                  ["goal", "Цель"],
                ] as Array<[LevelKey, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`level-btn ${ps.level === key ? "active" : ""}`}
                  onClick={() => handleSetLevel(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="progress-line">
              <span>Подходы:</span>
              <span className="progress-pill">
                {completedSetsCount} / {totalSetsCount}
              </span>
            </div>
          </div>
          <div className="vol-chips" style={{ marginBottom: 9 }}>
            {weeklyVolume.map(([group, count]) => (
              <span key={group} className="vol-chip">
                {group}: <strong>{count}</strong> подх/нед
              </span>
            ))}
          </div>
          <input
            type="text"
            className="session-note-input"
            placeholder="Заметка к тренировке (самочувствие, сон, зал)..."
            value={draft.note}
            onChange={(ev) =>
              mutateDraft((cur) => ({ ...cur, note: ev.target.value }))
            }
          />
        </div>
      )}

      {openDrawer === "warmup" && (
        <div className="drawer-panel">
          <div className="detail-block-head" style={{ marginBottom: 8 }}>
            <div className="detail-block-title" style={{ marginBottom: 0 }}>
              Разминка перед Днём {ps.day}
            </div>
            {checkedWarmupCount > 0 && (
              <button
                type="button"
                className="btn-inline muted"
                onClick={() => setCheckedWarmups({})}
              >
                Сбросить
              </button>
            )}
          </div>
          <div className="warmup-list">
            {warmupSteps.map((step) => {
              const done = Boolean(checkedWarmups[step.id])
              return (
                <button
                  key={step.id}
                  type="button"
                  className={`warmup-item ${done ? "done" : ""}`}
                  aria-pressed={done}
                  onClick={() =>
                    setCheckedWarmups((prev) => ({
                      ...prev,
                      [step.id]: !prev[step.id],
                    }))
                  }
                >
                  <span className="warmup-check">
                    {done && <IconCheck size={12} />}
                  </span>
                  <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        flexWrap: "wrap",
                        fontWeight: 700,
                        fontSize: 12.5,
                      }}
                    >
                      <span className="warmup-label">{step.label}</span>
                      {step.category === "ramp" && (
                        <span className="warmup-ramp-tag">Подводящий</span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: "var(--text-muted)",
                        marginTop: 2,
                      }}
                    >
                      {step.detail}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Daily stepper progress strip */}
      {showStepperStrip && (
        <div
          className={`workout-stepper-strip ${stepperToday.goalReached ? "done" : ""}`}
        >
          <div className="workout-stepper-head">
            <span className="workout-stepper-title">
              <IconStepper size={15} />
              <span>Степпер сегодня:</span>
              <strong>
                {stepperToday.completedMin} / {ps.stepperGoalMin} мин
              </strong>
              {ps.activeStepper && (
                <span
                  className="pill pill-ok"
                  style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                >
                  {ps.activeStepper.status === "running" ? (
                    <>
                      <IconPlay size={10} />
                      <span>идёт</span>
                    </>
                  ) : (
                    <>
                      <IconPause size={10} />
                      <span>пауза</span>
                    </>
                  )}
                </span>
              )}
            </span>
            <button
              type="button"
              className="link-btn"
              style={{ display: "inline-flex", alignItems: "center", gap: 3 }}
              onClick={props.onOpenStepper}
            >
              <span>Открыть</span>
              <IconChevronRight size={14} />
            </button>
          </div>
          <div className="workout-stepper-track">
            <div
              className={`workout-stepper-fill ${stepperToday.goalReached ? "done" : ""}`}
              style={{ width: `${stepperToday.pct}%` }}
            />
          </div>
        </div>
      )}

      {/* Weekly focus from AI Coach */}
      {ps.weeklyFocus.length > 0 && (
        <div className="focus-banner">
          <div
            className="focus-banner-title"
            style={{ display: "flex", alignItems: "center", gap: 6 }}
          >
            <IconSparkles size={15} />
            <span>Фокус от ИИ-тренера</span>
          </div>
          <ul>
            {ps.weeklyFocus.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Exercise cards */}
      <div className="ex-list">
        {draft.exercises.map((draftEx, idx) => {
          const slot = draftEx.slot
          const pool = cfg.pools[slot]
          const exDef = getResolvedExercise(cfg, ps, slot)
          const media = getExerciseMedia(exDef.id, ps)
          const guide = getExerciseGuide(exDef.id, ps)
          const diffMeta = DIFFICULTY_META[guide.difficulty]
          const prevLog = getPreviousExerciseLog(ps.workoutLogs, exDef.id)
          const prevWorking = prevLog
            ? prevLog.exercise.sets.filter((s) => s.completed && !s.isWarmup)
            : []
          const progression = evaluateProgression(
            exDef,
            prevLog ? prevLog.exercise : null,
            exDef.sets,
          )
          const guideW = getScaledWeightText(
            exDef,
            ps.level,
            cfg.id,
            ps.measurements.weight,
            cfg.baseWeight,
          )
          const step = getWeightStep(exDef)
          const range = parseRepRange(exDef.reps)
          const doneInEx = draftEx.sets.filter((s) => s.completed).length
          const allDone = doneInEx > 0 && doneInEx === draftEx.sets.length
          const showNoteInput = Boolean(openNotes[slot]) || Boolean(draftEx.note)

          return (
            <article
              key={`${slot}_${exDef.id}`}
              className={`ex-card ${allDone ? "done-card" : ""} ${swappedHighlight === slot ? "just-swapped" : ""}`}
            >
              <div className="ex-head">
                <div className="ex-head-left">
                  <button
                    type="button"
                    className="ex-thumb-btn"
                    onClick={() => setDetailSlot(slot)}
                    title="Открыть анимацию, технику и мышцы"
                  >
                    <ExercisePhotoViewer
                      dbId={media?.dbId ?? ""}
                      exerciseName={exDef.name}
                      variant="thumbnail"
                    />
                    <span className="ex-num-badge">{idx + 1}</span>
                  </button>
                  <div className="ex-title-wrap">
                    <div className="ex-muscle">{pool.muscle}</div>
                    <button
                      type="button"
                      className="ex-name-btn"
                      onClick={() => setDetailSlot(slot)}
                    >
                      {exDef.name}
                    </button>
                    <div className="ex-badges-row">
                      <span className={`diff-badge diff-${guide.difficulty}`}>
                        <span className="diff-bars" aria-hidden="true">
                          {([1, 2, 3] as const).map((lvl) => (
                            <span
                              key={lvl}
                              className={`diff-bar ${lvl <= diffMeta.level ? "on" : ""}`}
                            />
                          ))}
                        </span>
                        {diffMeta.label}
                      </span>
                      <span className="meta-chip">{EQUIPMENT_LABELS_RU[guide.equipment]}</span>
                      <span
                        className={`pill ${progression.kind === "upgrade" ? "pill-ok" : "pill-muted"}`}
                        title={progression.detail}
                      >
                        {progression.badge}
                      </span>
                      {exDef.coachNote && (
                        <span
                          className="pill pill-hi"
                          title={exDef.coachNote}
                          style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                        >
                          <IconCoach size={11} />
                          <span>Заметка ИИ</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="swap-btn"
                  style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                  onClick={() => setSwapSlot(slot)}
                >
                  <IconSwap size={14} />
                  <span>Заменить</span>
                </button>
              </div>

              {exDef.coachNote && (
                <div className="ex-coach-inline">
                  <strong>ИИ-тренер:</strong> {exDef.coachNote}
                </div>
              )}

              {props.beginnerMode && guide.difficulty === "advanced" && (
                <div className="ex-beginner-alert">
                  <IconLightbulb size={15} />
                  <span>Сложная техника — можно заменить на более простой вариант</span>
                  <button
                    type="button"
                    className="btn-inline"
                    onClick={() => setSwapSlot(slot)}
                  >
                    Подобрать проще
                  </button>
                </div>
              )}

              {/* Single scannable prescription strip */}
              <div className="ex-meta-strip">
                <span className="ex-meta-text">
                  <strong>
                    {exDef.sets} × {exDef.reps}
                  </strong>{" "}
                  · RIR {exDef.rir} · Ориентир: <strong>{guideW}</strong>
                  {exDef.unit && !guideW.includes(exDef.unit) ? ` (${exDef.unit})` : ""}
                </span>
                <button
                  type="button"
                  className="ex-rest-chip"
                  onClick={() => props.onStartTimer(exDef.rest, exDef.name)}
                  title="Запустить таймер отдыха"
                >
                  <IconClock size={13} />
                  <span>{formatRest(exDef.rest)}</span>
                </button>
              </div>

              {/* Per-set logger table */}
              <div className="set-table">
                <div className="set-table-head">
                  <span>#</span>
                  <span>Прошло</span>
                  <span>Вес</span>
                  <span>Повт.</span>
                  <span>RIR</span>
                  <span
                    aria-label="Выполнено"
                    style={{ display: "inline-flex", justifyContent: "center" }}
                  >
                    <IconCheck size={12} />
                  </span>
                </div>
                {draftEx.sets.map((set, setIdx) => {
                  const prevSet = prevWorking[setIdx] ?? prevWorking[prevWorking.length - 1]
                  const prevLabel = prevSet
                    ? `${prevSet.weightKg ?? "BW"}×${prevSet.reps ?? "?"}`
                    : "—"
                  const savedMyWeight = parseOptionalNumber(ps.myWeights[exDef.id] ?? "")
                  const fallbackStepWeight =
                    prevSet?.weightKg ??
                    savedMyWeight ??
                    (exDef.w ? exDef.w[ps.level][0] : 0)
                  const placeholderW =
                    prevSet?.weightKg !== null && prevSet?.weightKg !== undefined
                      ? String(prevSet.weightKg)
                      : savedMyWeight !== null
                        ? String(savedMyWeight)
                        : exDef.w
                          ? String(exDef.w[ps.level][0])
                          : "0"
                  return (
                    <div
                      key={set.id}
                      className={`set-row ${set.completed ? "completed" : ""}`}
                    >
                      <span className="set-idx">{setIdx + 1}</span>
                      <span className="set-prev">{prevLabel}</span>
                      <div className="set-weight-ctrl">
                        <button
                          type="button"
                          className="mini-step"
                          aria-label="Уменьшить вес"
                          onClick={() =>
                            handleStepSetWeight(
                              slot,
                              setIdx,
                              -step,
                              fallbackStepWeight,
                            )
                          }
                        >
                          <IconMinus size={12} />
                        </button>
                        <NumericInput
                          allowDecimal
                          className="set-input weight"
                          ariaLabel={`Вес подход ${setIdx + 1}`}
                          placeholder={placeholderW}
                          value={set.weightKg}
                          onChange={(val) =>
                            handleSetField(slot, setIdx, "weightKg", val)
                          }
                        />
                        <button
                          type="button"
                          className="mini-step"
                          aria-label="Увеличить вес"
                          onClick={() =>
                            handleStepSetWeight(
                              slot,
                              setIdx,
                              step,
                              fallbackStepWeight,
                            )
                          }
                        >
                          <IconPlus size={12} />
                        </button>
                      </div>
                      <NumericInput
                        allowDecimal={false}
                        className="set-input reps"
                        ariaLabel={`Повторы подход ${setIdx + 1}`}
                        placeholder={String(prevSet?.reps ?? range.min)}
                        value={set.reps}
                        onChange={(val) =>
                          handleSetField(slot, setIdx, "reps", val)
                        }
                      />
                      <NumericInput
                        allowDecimal
                        className="set-input rir"
                        ariaLabel={`RIR подход ${setIdx + 1}`}
                        placeholder="—"
                        value={set.rir}
                        onChange={(val) =>
                          handleSetField(slot, setIdx, "rir", val)
                        }
                      />
                      <button
                        type="button"
                        className={`set-check-btn ${set.completed ? "checked" : ""}`}
                        aria-label={`Завершить подход ${setIdx + 1}`}
                        aria-pressed={set.completed}
                        onClick={() =>
                          handleToggleSetDone(slot, setIdx, exDef, prevSet)
                        }
                      >
                        <IconCheck size={15} />
                      </button>
                    </div>
                  )
                })}
              </div>

              <div className="set-actions-bar">
                <div className="set-actions-left">
                  <button
                    type="button"
                    className="btn-inline"
                    style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                    onClick={() => handleAddSet(slot)}
                  >
                    <IconPlus size={12} />
                    <span>Подход</span>
                  </button>
                  {draftEx.sets.length > 1 && (
                    <button
                      type="button"
                      className="btn-inline muted"
                      style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      onClick={() => handleRemoveSet(slot)}
                    >
                      <IconMinus size={12} />
                      <span>Убрать</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={`btn-inline ${showNoteInput ? "" : "muted"}`}
                    style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                    onClick={() =>
                      setOpenNotes((prev) => ({
                        ...prev,
                        [slot]: !prev[slot],
                      }))
                    }
                  >
                    <IconEdit size={12} />
                    <span>Заметка</span>
                  </button>
                </div>
                <button
                  type="button"
                  className="link-btn"
                  style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                  onClick={() => setDetailSlot(slot)}
                >
                  <IconPlay size={12} />
                  <span>Анимация и техника</span>
                </button>
              </div>

              {showNoteInput && (
                <input
                  type="text"
                  className="ex-note-input"
                  placeholder="Заметка по упражнению..."
                  value={draftEx.note ?? ""}
                  onChange={(ev) => handleExerciseNote(slot, ev.target.value)}
                />
              )}

              <div className="ex-cue">
                <strong>Техника:</strong> {exDef.cue}
              </div>
            </article>
          )
        })}
      </div>

      {/* Bottom Save & Actions */}
      <div className="save-workout-cta">
        <button
          type="button"
          className="btn-primary btn-large"
          style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7 }}
          onClick={handleOpenSaveModal}
        >
          <IconCheck size={16} />
          <span>
            Сохранить тренировку в календарь ({completedSetsCount} подх. ·{" "}
            {Math.round(currentTonnage)} кг)
          </span>
        </button>
        <div className="day-footer-actions">
          <button
            type="button"
            className="btn-secondary"
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
            onClick={() => setConfirmAction("draft")}
          >
            <IconRefresh size={14} />
            <span>Сбросить черновик</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setConfirmAction("plan")}
          >
            Восстановить базовый план
          </button>
        </div>

        {confirmAction === "draft" && (
          <div className="confirm-bar">
            <span>Сбросить незавершённый черновик дня {ps.day}?</span>
            <button
              type="button"
              className="btn-danger-solid"
              onClick={handleResetDraft}
            >
              Да, сбросить
            </button>
            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={() => setConfirmAction(null)}
            >
              Отмена
            </button>
          </div>
        )}

        {confirmAction === "plan" && (
          <div className="confirm-bar">
            <span>Вернуть базовые упражнения и параметры?</span>
            <button
              type="button"
              className="btn-danger-solid"
              onClick={handleResetPlan}
            >
              Да, восстановить
            </button>
            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={() => setConfirmAction(null)}
            >
              Отмена
            </button>
          </div>
        )}
      </div>

      {/* Save Summary Modal */}
      {saveModalOpen && (
        <div
          className="modal-backdrop open"
          onClick={(ev) => {
            if (ev.target === ev.currentTarget) setSaveModalOpen(false)
          }}
        >
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Сохранить тренировку">
            <div className="sheet-head">
              <div>
                <div className="sheet-title">Сохранить тренировку · День {ps.day}</div>
                <div className="sheet-sub">{cfg.dayLabels[ps.day]}</div>
              </div>
              <button
                type="button"
                className="close-btn"
                style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                aria-label="Закрыть"
                onClick={() => setSaveModalOpen(false)}
              >
                <IconClose size={16} />
              </button>
            </div>

            <div className="summary-kpi-row">
              <div className="summary-kpi">
                <span>Подходов</span>
                <strong>{completedSetsCount}</strong>
              </div>
              <div className="summary-kpi">
                <span>Тоннаж</span>
                <strong>{Math.round(currentTonnage)} кг</strong>
              </div>
              <div className="summary-kpi">
                <span>Рекордов</span>
                <strong>{previewPRs.length}</strong>
              </div>
            </div>

            {previewPRs.length > 0 && (
              <div className="pr-box">
                <div
                  className="pr-box-title"
                  style={{ display: "flex", alignItems: "center", gap: 8 }}
                >
                  <img
                    src="./art/badge-trophy.webp"
                    alt=""
                    width={28}
                    height={28}
                    style={{ borderRadius: 7, objectFit: "cover", flexShrink: 0 }}
                    aria-hidden="true"
                  />
                  <IconTrophy size={15} />
                  <span>Новые личные рекорды</span>
                </div>
                <ul>
                  {previewPRs.map((pr, idx) => (
                    <li key={idx}>{pr}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="edit-grid" style={{ marginTop: 12 }}>
              <div className="field">
                <label htmlFor="save-date">Дата тренировки</label>
                <input
                  id="save-date"
                  type="date"
                  value={saveDate}
                  onChange={(ev) => setSaveDate(ev.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="save-dur">Длительность (мин)</label>
                <input
                  id="save-dur"
                  type="number"
                  min={5}
                  max={300}
                  value={saveDuration}
                  onChange={(ev) => setSaveDuration(ev.target.value)}
                />
              </div>
            </div>

            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="save-note">Заметка к тренировке</label>
              <textarea
                id="save-note"
                rows={2}
                placeholder="Как прошла тренировка, энергия, акценты..."
                value={saveNote}
                onChange={(ev) => setSaveNote(ev.target.value)}
              />
            </div>

            <div className="day-footer-actions" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn-primary"
                style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                onClick={handleConfirmSaveWorkout}
              >
                <IconCheck size={15} />
                <span>Подтвердить и сохранить</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSaveModalOpen(false)}
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      <ExerciseDetailModal
        open={validDetailSlot !== null}
        profileId={cfg.id}
        profileState={ps}
        slotMuscle={validDetailSlot ? cfg.pools[validDetailSlot].muscle : ""}
        exercise={detailResolved}
        baseExercise={detailBase}
        isOnline={props.isOnline}
        beginnerMode={props.beginnerMode}
        onClose={() => setDetailSlot(null)}
        onSaveOverride={handleSaveOverride}
      />

      <SwapExerciseSheet
        slot={swapSlot}
        profileCfg={cfg}
        profileState={ps}
        beginnerMode={props.beginnerMode}
        onClose={() => setSwapSlot(null)}
        onSelect={handleChooseSwap}
        onAddCustom={handleAddCustomExercise}
        onDeleteCustom={handleDeleteCustomExercise}
      />
    </section>
  )
}
