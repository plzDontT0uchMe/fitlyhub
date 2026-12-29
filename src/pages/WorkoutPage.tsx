import { useEffect, useMemo, useState } from "react"
import { ExerciseDetailModal } from "../components/ExerciseDetailModal"
import { ExercisePhotoViewer } from "../components/ExercisePhotoViewer"
import { NumericInput } from "../components/NumericInput"
import { SwapExerciseSheet } from "../components/SwapExerciseSheet"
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

interface WorkoutPageProps {
  profileCfg: ProfileConfig
  profileState: ProfileState
  targetWorkoutDate: string | null
  onClearTargetWorkoutDate: () => void
  onOpenStepper: () => void
  onUpdateProfile: (updater: (prev: ProfileState) => ProfileState) => void
  onStartTimer: (seconds: number, label: string) => void
  onToast: (message: string) => void
}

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
  const [nowTick, setNowTick] = useState(Date.now())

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
      props.onToast("Отметь хотя бы один выполненный подход (✓)")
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
        ? `Тренировка сохранена! 🏆 Новых PR: ${prs.length}`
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

  const detailResolved = detailSlot ? getResolvedExercise(cfg, ps, detailSlot) : null
  const detailBase = detailSlot
    ? getSlotOptions(cfg, ps, detailSlot).find((o) => o.id === detailResolved?.id) ?? null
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

      {props.targetWorkoutDate && props.targetWorkoutDate !== todayIsoDate() && (
        <div className="target-date-banner">
          <span>📅 Запись за {props.targetWorkoutDate}</span>
          <button
            type="button"
            className="btn-inline"
            onClick={props.onClearTargetWorkoutDate}
          >
            × Сегодня
          </button>
        </div>
      )}

      {/* Meta strip */}
      <div className="meta-strip">
        <div className="meta-top">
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
        <div className="vol-chips">
          {weeklyVolume.map(([group, count]) => (
            <span key={group} className="vol-chip">
              {group}: <strong>{count}</strong> подх/нед
            </span>
          ))}
        </div>
      </div>

      {/* Daily stepper progress strip */}
      {showStepperStrip && (
        <div
          className={`workout-stepper-strip ${stepperToday.goalReached ? "done" : ""}`}
        >
          <div className="workout-stepper-head">
            <span className="workout-stepper-title">
              🪜 Степпер сегодня:{" "}
              <strong>
                {stepperToday.completedMin} / {ps.stepperGoalMin} мин
              </strong>
              {ps.activeStepper && (
                <span className="pill pill-ok">
                  {ps.activeStepper.status === "running" ? "● идёт" : "⏸ пауза"}
                </span>
              )}
            </span>
            <button
              type="button"
              className="link-btn"
              onClick={props.onOpenStepper}
            >
              Открыть →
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
          <div className="focus-banner-title">🎯 Фокус от ИИ-тренера</div>
          <ul>
            {ps.weeklyFocus.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Active session bar */}
      <div className={`session-banner ${hasLiveSession ? "live" : ""}`}>
        <div className="session-banner-top">
          <div className="session-stats">
            <span className="session-badge">
              {hasLiveSession ? `● Идёт · ${elapsedMin} мин` : `День ${ps.day} · Готов к старту`}
            </span>
            {currentTonnage > 0 && (
              <span className="session-tonnage">Тоннаж: {Math.round(currentTonnage)} кг</span>
            )}
          </div>
          <button
            type="button"
            className="btn-primary btn-compact"
            onClick={handleOpenSaveModal}
          >
            ✅ Сохранить
          </button>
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

      {/* Exercise cards */}
      <div className="ex-list">
        {draft.exercises.map((draftEx, idx) => {
          const slot = draftEx.slot
          const pool = cfg.pools[slot]
          const exDef = getResolvedExercise(cfg, ps, slot)
          const media = getExerciseMedia(exDef.id, ps)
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
                    title="Открыть технику, фото и мышцы"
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
                      <span
                        className={`pill ${progression.kind === "upgrade" ? "pill-ok" : "pill-muted"}`}
                        title={progression.detail}
                      >
                        {progression.badge}
                      </span>
                      {exDef.coachNote && (
                        <span className="pill pill-hi" title={exDef.coachNote}>
                          🤖 Заметка ИИ
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="swap-btn"
                  onClick={() => setSwapSlot(slot)}
                >
                  ⇄ Заменить
                </button>
              </div>

              {exDef.coachNote && (
                <div className="ex-coach-inline">
                  <strong>ИИ-тренер:</strong> {exDef.coachNote}
                </div>
              )}

              {/* Compact params strip */}
              <div className="params-grid">
                <div className="param-box">
                  <span className="param-k">Подходы</span>
                  <span className="param-v">{exDef.sets}</span>
                </div>
                <div className="param-box">
                  <span className="param-k">Повторы</span>
                  <span className="param-v">{exDef.reps}</span>
                </div>
                <button
                  type="button"
                  className="param-box clickable"
                  onClick={() => props.onStartTimer(exDef.rest, exDef.name)}
                >
                  <span className="param-k">Отдых ⏱</span>
                  <span className="param-v">{formatRest(exDef.rest)}</span>
                </button>
                <div className="param-box">
                  <span className="param-k">RIR</span>
                  <span className="param-v">{exDef.rir}</span>
                </div>
              </div>

              <div className="guide-strip">
                <span>
                  Ориентир ({levelLabel}): <strong>{guideW}</strong>
                  {exDef.unit && !guideW.includes(exDef.unit) ? ` (${exDef.unit})` : ""}
                </span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setDetailSlot(slot)}
                >
                  Фото и мышцы →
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
                  <span>✓</span>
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
                          −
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
                          +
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
                        ✓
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
                    onClick={() => handleAddSet(slot)}
                  >
                    + Подход
                  </button>
                  {draftEx.sets.length > 1 && (
                    <button
                      type="button"
                      className="btn-inline muted"
                      onClick={() => handleRemoveSet(slot)}
                    >
                      − Убрать
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="timer-trigger"
                  onClick={() => props.onStartTimer(exDef.rest, exDef.name)}
                >
                  ⏱ {formatRest(exDef.rest)}
                </button>
              </div>

              <input
                type="text"
                className="ex-note-input"
                placeholder="Заметка по упражнению..."
                value={draftEx.note ?? ""}
                onChange={(ev) => handleExerciseNote(slot, ev.target.value)}
              />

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
          onClick={handleOpenSaveModal}
        >
          ✅ Сохранить тренировку в календарь ({completedSetsCount} подх. · {Math.round(currentTonnage)} кг)
        </button>
        <div className="day-footer-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setConfirmAction("draft")}
          >
            ↺ Сбросить черновик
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
                aria-label="Закрыть"
                onClick={() => setSaveModalOpen(false)}
              >
                ✕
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
                <div className="pr-box-title">🏆 Новые личные рекорды</div>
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
                onClick={handleConfirmSaveWorkout}
              >
                Подтвердить и сохранить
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
        open={detailSlot !== null}
        profileId={cfg.id}
        profileState={ps}
        slotMuscle={detailSlot ? cfg.pools[detailSlot].muscle : ""}
        exercise={detailResolved}
        baseExercise={detailBase}
        onClose={() => setDetailSlot(null)}
        onSaveOverride={handleSaveOverride}
      />

      <SwapExerciseSheet
        slot={swapSlot}
        profileCfg={cfg}
        profileState={ps}
        onClose={() => setSwapSlot(null)}
        onSelect={handleChooseSwap}
        onAddCustom={handleAddCustomExercise}
        onDeleteCustom={handleDeleteCustomExercise}
      />
    </section>
  )
}
