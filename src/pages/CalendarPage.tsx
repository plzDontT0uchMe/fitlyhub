import { useMemo, useState } from "react"
import {
  IconActivity,
  IconCalendar,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconDumbbell,
  IconEdit,
  IconFlame,
  IconFootprints,
  IconRuler,
  IconShield,
  IconStepper,
  IconTrash,
  IconTrophy,
} from "../components/Icons"
import { NumericInput } from "../components/NumericInput"
import { todayIsoDate } from "../db/storage"
import {
  calculateTonnage,
  computeStreak,
  countCompletedSets,
  recomputeWorkoutsPRs,
  syncMyWeightsFromLogs,
} from "../domain/progression"
import {
  estimateStepperCalories,
  estimateStepperSteps,
} from "../domain/stepper"
import type {
  ActivityEntry,
  ActivityType,
  ProfileConfig,
  ProfileState,
  WorkoutLog,
} from "../types/models"

interface CalendarPageProps {
  profileCfg: ProfileConfig
  profileState: ProfileState
  onLogWorkoutForDate: (date: string) => void
  onUpdateProfile: (updater: (prev: ProfileState) => ProfileState) => void
  onToast: (message: string) => void
}

const MONTH_NAMES_RU = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
]

const WEEKDAYS_RU = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]

function formatIso(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

function buildMonthGrid(year: number, monthIndex: number): Array<string | null> {
  const firstDay = new Date(year, monthIndex, 1)
  const startDow = (firstDay.getDay() + 6) % 7 // Monday = 0
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const cells: Array<string | null> = []
  for (let i = 0; i < startDow; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(formatIso(year, monthIndex, d))
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export function CalendarPage(props: CalendarPageProps) {
  const ps = props.profileState
  const today = todayIsoDate()
  const [viewYear, setViewYear] = useState(() => Number(today.slice(0, 4)))
  const [viewMonth, setViewMonth] = useState(() => Number(today.slice(5, 7)) - 1)
  const [selectedDate, setSelectedDate] = useState(today)

  const [stepsInputOpen, setStepsInputOpen] = useState(false)
  const [stepsVal, setStepsVal] = useState("10000")
  const [editingWorkoutId, setEditingWorkoutId] = useState<string | null>(null)
  const [editDate, setEditDate] = useState("")
  const [editNote, setEditNote] = useState("")
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`
  const gridCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  )

  const workoutsByDate = useMemo(() => {
    const map = new Map<string, WorkoutLog[]>()
    for (const w of ps.workoutLogs) {
      const list = map.get(w.date) ?? []
      list.push(w)
      map.set(w.date, list)
    }
    return map
  }, [ps.workoutLogs])

  const activitiesByDate = useMemo(() => {
    const map = new Map<string, ActivityEntry[]>()
    for (const a of ps.activities) {
      const list = map.get(a.date) ?? []
      list.push(a)
      map.set(a.date, list)
    }
    return map
  }, [ps.activities])

  const measurementsByDate = useMemo(() => {
    const map = new Map<string, number>()
    for (const m of ps.measurementsHistory) {
      map.set(m.date, m.values.weight)
    }
    return map
  }, [ps.measurementsHistory])

  const monthStats = useMemo(() => {
    const monthWorkouts = ps.workoutLogs.filter((w) => w.date.startsWith(monthPrefix))
    const monthActivities = ps.activities.filter((a) => a.date.startsWith(monthPrefix))
    const tonnage = monthWorkouts.reduce((sum, w) => sum + w.totalTonnageKg, 0)
    const groupAndPosture = monthActivities.filter(
      (a) => a.type === "group_class" || a.type === "posture",
    ).length
    const stepperMin = Math.round(
      monthActivities
        .filter((a) => a.type === "stepper")
        .reduce((sum, a) => sum + (a.durationMin ?? 0), 0),
    )

    const activeDates = new Set<string>()
    for (const w of ps.workoutLogs) activeDates.add(w.date)
    for (const a of ps.activities) activeDates.add(a.date)

    return {
      workoutsCount: monthWorkouts.length,
      tonnage: Math.round(tonnage),
      streak: computeStreak(activeDates, today),
      activeDaysInMonth: new Set([
        ...monthWorkouts.map((w) => w.date),
        ...monthActivities.map((a) => a.date),
      ]).size,
      groupAndPosture,
      stepperMin,
    }
  }, [ps.workoutLogs, ps.activities, monthPrefix, today])

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth())
  }

  const addQuickActivity = (
    type: ActivityType,
    label: string,
    extra: Partial<Pick<ActivityEntry, "durationMin" | "steps" | "caloriesEst">>,
  ) => {
    const entry: ActivityEntry = {
      id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      profileId: props.profileCfg.id,
      date: selectedDate,
      type,
      label,
      ...extra,
    }
    props.onUpdateProfile((prev) => ({
      ...prev,
      activities: [entry, ...prev.activities],
    }))
    props.onToast(`Добавлено: ${label}`)
  }

  const handleDeleteActivity = (id: string) => {
    props.onUpdateProfile((prev) => ({
      ...prev,
      activities: prev.activities.filter((a) => a.id !== id),
    }))
    props.onToast("Активность удалена")
  }

  const handleStartEditWorkout = (w: WorkoutLog) => {
    setEditingWorkoutId(w.id)
    setEditDate(w.date)
    setEditNote(w.note)
  }

  const handleSaveWorkoutMeta = (w: WorkoutLog) => {
    const nextDate = editDate || w.date
    const affectedIds = new Set(w.exercises.map((ex) => ex.exerciseId))
    props.onUpdateProfile((prev) => {
      const updatedLogs = prev.workoutLogs.map((item) =>
        item.id === w.id
          ? {
              ...item,
              date: nextDate,
              note: editNote.trim(),
            }
          : item,
      )
      const recomputedLogs = recomputeWorkoutsPRs(updatedLogs)
      const nextMyWeights = syncMyWeightsFromLogs(
        recomputedLogs,
        prev.myWeights,
        affectedIds,
      )
      return {
        ...prev,
        workoutLogs: recomputedLogs,
        myWeights: nextMyWeights,
      }
    })
    if (nextDate !== selectedDate) {
      setSelectedDate(nextDate)
      const parts = nextDate.split("-")
      if (parts.length === 3) {
        setViewYear(Number(parts[0]))
        setViewMonth(Number(parts[1]) - 1)
      }
    }
    setEditingWorkoutId(null)
    props.onToast("Тренировка обновлена")
  }

  const handleUpdateLoggedSet = (
    workoutId: string,
    exIdx: number,
    setId: string,
    field: "weightKg" | "reps",
    value: number | null,
  ) => {
    const sanitizedVal =
      field === "reps" && value !== null
        ? value <= 0
          ? null
          : Math.round(value)
        : value

    props.onUpdateProfile((prev) => {
      let editedExId: string | null = null
      const updatedLogs = prev.workoutLogs.map((w) => {
        if (w.id !== workoutId) return w
        const nextExercises = w.exercises.map((ex, idx) => {
          if (idx !== exIdx) return ex
          editedExId = ex.exerciseId
          return {
            ...ex,
            sets: ex.sets.map((s) =>
              s.id === setId ? { ...s, [field]: sanitizedVal } : s,
            ),
          }
        })
        return {
          ...w,
          exercises: nextExercises,
          totalTonnageKg: calculateTonnage(nextExercises),
          totalSets: countCompletedSets(nextExercises),
        }
      })

      const recomputedLogs = recomputeWorkoutsPRs(updatedLogs)
      const affectedIds = editedExId ? new Set([editedExId]) : undefined
      const nextMyWeights = syncMyWeightsFromLogs(
        recomputedLogs,
        prev.myWeights,
        affectedIds,
      )
      return {
        ...prev,
        workoutLogs: recomputedLogs,
        myWeights: nextMyWeights,
      }
    })
  }

  const handleDeleteWorkout = (workoutId: string) => {
    props.onUpdateProfile((prev) => {
      const target = prev.workoutLogs.find((w) => w.id === workoutId)
      const affectedIds = target
        ? new Set(target.exercises.map((e) => e.exerciseId))
        : undefined
      const remaining = prev.workoutLogs.filter((w) => w.id !== workoutId)
      const recomputedLogs = recomputeWorkoutsPRs(remaining)
      const nextMyWeights = syncMyWeightsFromLogs(
        recomputedLogs,
        prev.myWeights,
        affectedIds,
      )
      return {
        ...prev,
        workoutLogs: recomputedLogs,
        myWeights: nextMyWeights,
      }
    })
    setConfirmDeleteId(null)
    props.onToast("Тренировка удалена из календаря")
  }

  const dayWorkouts = workoutsByDate.get(selectedDate) ?? []
  const dayActivities = activitiesByDate.get(selectedDate) ?? []
  const dayMeasurement = [...ps.measurementsHistory]
    .reverse()
    .find((m) => m.date === selectedDate)

  return (
    <section className="page active">
      {/* Monthly KPI strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-k">Тренировок</div>
          <div className="kpi-v">{monthStats.workoutsCount}</div>
          <div className="kpi-s">за {MONTH_NAMES_RU[viewMonth].toLowerCase()}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-k">Тоннаж</div>
          <div className="kpi-v">
            {monthStats.tonnage >= 1000
              ? `${(monthStats.tonnage / 1000).toFixed(1)} т`
              : `${monthStats.tonnage} кг`}
          </div>
          <div className="kpi-s">поднято за месяц</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-k">Активных дн.</div>
          <div className="kpi-v">{monthStats.activeDaysInMonth}</div>
          <div className="kpi-s">
            серия: <strong>{monthStats.streak} дн.</strong>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-k">Степпер / Доп.</div>
          <div className="kpi-v">
            {monthStats.stepperMin > 0
              ? `${(monthStats.stepperMin / 60).toFixed(1)} ч`
              : `${monthStats.groupAndPosture}`}
          </div>
          <div className="kpi-s">
            {monthStats.stepperMin > 0
              ? `${monthStats.stepperMin} мин${monthStats.groupAndPosture > 0 ? ` · +${monthStats.groupAndPosture} доп.` : ""}`
              : "доп. сессий"}
          </div>
        </div>
      </div>

      {/* Calendar Card */}
      <div className="card">
        <div className="cal-header">
          <button
            type="button"
            className="icon-btn"
            onClick={() => shiftMonth(-1)}
            aria-label="Предыдущий месяц"
          >
            <IconChevronLeft size={18} />
          </button>
          <div className="cal-month-title">
            {MONTH_NAMES_RU[viewMonth]} {viewYear}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => shiftMonth(1)}
            aria-label="Следующий месяц"
          >
            <IconChevronRight size={18} />
          </button>
        </div>

        <div className="cal-weekdays">
          {WEEKDAYS_RU.map((wd) => (
            <span key={wd}>{wd}</span>
          ))}
        </div>

        <div className="cal-grid">
          {gridCells.map((iso, idx) => {
            if (!iso) {
              return <div key={`empty-${idx}`} className="cal-cell empty" />
            }
            const dayNum = Number(iso.slice(8, 10))
            const ws = workoutsByDate.get(iso) ?? []
            const acts = activitiesByDate.get(iso) ?? []
            const hasMeasure = measurementsByDate.has(iso)
            const isToday = iso === today
            const isSelected = iso === selectedDate

            const hasStepper = acts.some((a) => a.type === "stepper")
            const hasGroup = acts.some((a) => a.type === "group_class")
            const hasPosture = acts.some((a) => a.type === "posture")
            const hasSteps = acts.some((a) => a.type === "steps")
            const hasCardio = acts.some((a) => a.type === "cardio")
            const hasAnyDot =
              hasStepper || hasGroup || hasPosture || hasSteps || hasCardio || hasMeasure

            return (
              <button
                key={iso}
                type="button"
                className={`cal-cell ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}`}
                onClick={() => setSelectedDate(iso)}
              >
                <span className="cal-day-num">{dayNum}</span>
                <div className="cal-badges">
                  {ws.map((w) => (
                    <span key={w.id} className={`cal-day-tag day-${w.day}`}>
                      {w.day}
                    </span>
                  ))}
                  {hasAnyDot && (
                    <span className="cal-dot-row">
                      {hasStepper && (
                        <span className="cal-dot dot-stepper" title="Степпер" />
                      )}
                      {hasGroup && (
                        <span className="cal-dot dot-group" title="Групповая" />
                      )}
                      {hasPosture && (
                        <span className="cal-dot dot-posture" title="Осанка" />
                      )}
                      {hasSteps && (
                        <span className="cal-dot dot-steps" title="Шаги" />
                      )}
                      {hasCardio && (
                        <span className="cal-dot dot-cardio" title="Кардио" />
                      )}
                      {hasMeasure && (
                        <span className="cal-dot dot-measure" title="Замер" />
                      )}
                    </span>
                  )}
                </div>
              </button>
            )
          })}
        </div>

        {/* Compact Color Legend */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px 10px",
            marginTop: 10,
            paddingTop: 9,
            borderTop: "1px solid var(--border)",
            fontSize: 11,
            color: "var(--text-muted)",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span className="cal-day-tag day-A">A</span>
            <span>Силовая</span>
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span className="cal-dot dot-stepper" />
            <span>Степпер</span>
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span className="cal-dot dot-group" />
            <span>Групповая</span>
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span className="cal-dot dot-posture" />
            <span>Осанка</span>
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span className="cal-dot dot-steps" />
            <span className="cal-dot dot-cardio" />
            <span>Шаги / Кардио</span>
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span className="cal-dot dot-measure" />
            <span>Замер</span>
          </span>
        </div>
      </div>

      {/* Selected Day Detail Panel */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <IconCalendar size={16} />
            <span>{selectedDate}</span>
          </span>
          {selectedDate === today && <span className="pill pill-hi">Сегодня</span>}
        </div>
        <div className="card-sub">
          Быстро добавить тренировку или активность за выбранную дату:
        </div>

        <button
          type="button"
          className="btn-primary backfill-workout-btn"
          onClick={() => props.onLogWorkoutForDate(selectedDate)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 7,
          }}
        >
          <IconDumbbell size={16} />
          <span>Записать силовую за {selectedDate}</span>
        </button>

        <div className="quick-act-grid">
          <button
            type="button"
            className="quick-act-btn stepper-cal-btn"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
            }}
            onClick={() =>
              addQuickActivity("stepper", "Степпер (средний темп)", {
                durationMin: ps.stepperGoalMin,
                steps: estimateStepperSteps(ps.stepperGoalMin * 60, "normal"),
                caloriesEst: estimateStepperCalories(
                  ps.stepperGoalMin * 60,
                  ps.measurements.weight,
                  "normal",
                ),
              })
            }
          >
            <IconStepper size={15} />
            <span>+ Степпер ({ps.stepperGoalMin} мин)</span>
          </button>
          <button
            type="button"
            className="quick-act-btn"
            style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
            onClick={() =>
              addQuickActivity("group_class", "Групповая тренировка", {
                durationMin: 50,
                caloriesEst: 280,
              })
            }
          >
            <IconActivity size={15} />
            <span>+ Групповая (50 мин)</span>
          </button>
          <button
            type="button"
            className="quick-act-btn"
            style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
            onClick={() =>
              addQuickActivity("posture", "Утренняя осанка", { durationMin: 15 })
            }
          >
            <IconShield size={15} />
            <span>+ Утренняя осанка</span>
          </button>
          <button
            type="button"
            className="quick-act-btn"
            style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
            onClick={() => setStepsInputOpen((v) => !v)}
          >
            <IconFootprints size={15} />
            <span>+ Шаги</span>
          </button>
          <button
            type="button"
            className="quick-act-btn"
            style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
            onClick={() =>
              addQuickActivity("cardio", "Кардио / ходьба в горку", {
                durationMin: 20,
                caloriesEst: 170,
              })
            }
          >
            <IconFlame size={15} />
            <span>+ Кардио (20 мин)</span>
          </button>
        </div>

        {stepsInputOpen && (
          <div className="steps-inline-form">
            <input
              type="number"
              min={500}
              max={60000}
              step={500}
              value={stepsVal}
              onChange={(ev) => setStepsVal(ev.target.value)}
              aria-label="Количество шагов"
            />
            <button
              type="button"
              className="btn-primary btn-compact"
              onClick={() => {
                const count = Math.max(500, parseInt(stepsVal, 10) || 10000)
                addQuickActivity("steps", `Шаги: ${count.toLocaleString("ru-RU")}`, {
                  steps: count,
                })
                setStepsInputOpen(false)
              }}
            >
              Записать
            </button>
            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={() => setStepsInputOpen(false)}
            >
              Отмена
            </button>
          </div>
        )}

        {/* Day workouts */}
        {dayWorkouts.length > 0 && (
          <div className="day-detail-section">
            <div className="detail-block-title">Силовые тренировки</div>
            {dayWorkouts.map((w) => {
              const isEditing = editingWorkoutId === w.id
              return (
                <div key={w.id} className="logged-workout-card">
                  <div className="logged-workout-head">
                    <div>
                      <strong>День {w.day}</strong> · {w.durationMin} мин ·{" "}
                      {Math.round(w.totalTonnageKg)} кг · {w.totalSets} подх.
                    </div>
                    <div className="logged-workout-actions">
                      <button
                        type="button"
                        className="btn-inline"
                        onClick={() =>
                          isEditing
                            ? setEditingWorkoutId(null)
                            : handleStartEditWorkout(w)
                        }
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        {isEditing ? (
                          <>
                            <IconCheck size={13} />
                            <span>Готово</span>
                          </>
                        ) : (
                          <>
                            <IconEdit size={13} />
                            <span>Изм.</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        className="btn-inline danger"
                        onClick={() => setConfirmDeleteId(w.id)}
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <IconTrash size={13} />
                        <span>Удалить</span>
                      </button>
                    </div>
                  </div>

                  {w.prs.length > 0 && (
                    <div className="logged-prs">
                      {w.prs.map((pr, i) => (
                        <span
                          key={i}
                          className="pill pill-ok"
                          style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                        >
                          <IconTrophy size={12} />
                          <span>{pr}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {isEditing ? (
                    <div className="inline-edit-form" style={{ marginTop: 8 }}>
                      <div className="edit-grid">
                        <div className="field">
                          <label htmlFor={`cal-edit-date-${w.id}`}>Дата</label>
                          <input
                            id={`cal-edit-date-${w.id}`}
                            type="date"
                            value={editDate}
                            onChange={(ev) => setEditDate(ev.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor={`cal-edit-note-${w.id}`}>Заметка</label>
                          <input
                            id={`cal-edit-note-${w.id}`}
                            type="text"
                            value={editNote}
                            onChange={(ev) => setEditNote(ev.target.value)}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-primary btn-compact"
                        style={{ marginTop: 8 }}
                        onClick={() => handleSaveWorkoutMeta(w)}
                      >
                        Сохранить дату и заметку
                      </button>
                    </div>
                  ) : (
                    w.note && <div className="logged-note">«{w.note}»</div>
                  )}

                  <div className="logged-ex-list">
                    {w.exercises.map((ex, exIdx) => (
                      <div key={`${ex.slot}-${exIdx}`} className="logged-ex-item">
                        <div className="logged-ex-name">{ex.exerciseName}</div>
                        {isEditing ? (
                          <div className="logged-edit-sets">
                            {ex.sets.map((s, si) => (
                              <div key={s.id} className="logged-edit-set-row">
                                <span>#{si + 1}</span>
                                <NumericInput
                                  allowDecimal
                                  ariaLabel={`${ex.exerciseName} вес подход ${si + 1}`}
                                  value={s.weightKg}
                                  onChange={(val) =>
                                    handleUpdateLoggedSet(
                                      w.id,
                                      exIdx,
                                      s.id,
                                      "weightKg",
                                      val,
                                    )
                                  }
                                />
                                <span>×</span>
                                <NumericInput
                                  allowDecimal={false}
                                  ariaLabel={`${ex.exerciseName} повторы подход ${si + 1}`}
                                  value={s.reps}
                                  onChange={(val) =>
                                    handleUpdateLoggedSet(
                                      w.id,
                                      exIdx,
                                      s.id,
                                      "reps",
                                      val,
                                    )
                                  }
                                />
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="logged-sets-line">
                            {ex.sets
                              .map(
                                (s) =>
                                  `${s.weightKg ?? "BW"}×${s.reps ?? "?"}${s.rir !== null ? ` (RIR ${s.rir})` : ""}`,
                              )
                              .join("  ·  ")}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {confirmDeleteId === w.id && (
                    <div className="confirm-bar">
                      <span>Удалить эту тренировку?</span>
                      <button
                        type="button"
                        className="btn-danger-solid"
                        onClick={() => handleDeleteWorkout(w.id)}
                      >
                        Да, удалить
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-compact"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Отмена
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* Day activities */}
        {dayActivities.length > 0 && (
          <div className="day-detail-section">
            <div className="detail-block-title">Активности</div>
            <div className="act-list">
              {dayActivities.map((act) => (
                <div key={act.id} className="act-item">
                  <div>
                    <strong>{act.label}</strong>
                    <div className="act-meta">
                      {[
                        act.durationMin ? `${act.durationMin} мин` : null,
                        act.steps ? `${act.steps.toLocaleString("ru-RU")} шагов` : null,
                        act.caloriesEst ? `~${act.caloriesEst} ккал` : null,
                        act.note ?? null,
                      ]
                        .filter((x): x is string => Boolean(x))
                        .join(" · ")}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-inline danger"
                    aria-label="Удалить активность"
                    onClick={() => handleDeleteActivity(act.id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <IconClose size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Day measurement */}
        {dayMeasurement && (
          <div className="day-detail-section">
            <div
              className="detail-block-title"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <IconRuler size={14} />
              <span>Замер за этот день</span>
            </div>
            <div className="act-item">
              <div>
                <strong>Вес: {dayMeasurement.values.weight} кг</strong>
                <div className="act-meta">
                  Талия {dayMeasurement.values.waist} см · Бока {dayMeasurement.values.sides} см ·
                  Грудь {dayMeasurement.values.chest} см · Ягодицы {dayMeasurement.values.glutes} см
                </div>
              </div>
              {dayMeasurement.isBaseline && <span className="pill pill-muted">Старт</span>}
            </div>
          </div>
        )}

        {dayWorkouts.length === 0 && dayActivities.length === 0 && !dayMeasurement && (
          <div className="empty-art-card">
            <img
              src="./art/empty-rest.webp"
              alt=""
              className="empty-art-img"
              aria-hidden="true"
            />
            <strong>День восстановления</strong>
            <p>
              За {selectedDate} записей пока нет. Сохраните тренировку в разделе
              «Зал» или добавьте активность кнопками выше.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
