import { useEffect, useMemo, useRef, useState } from "react"
import {
  IconActivity,
  IconCheck,
  IconClock,
  IconClose,
  IconFlame,
  IconFootprints,
  IconHeart,
  IconLightbulb,
  IconPause,
  IconPlay,
  IconRefresh,
  IconStepper,
  IconSun,
  IconTarget,
} from "../components/Icons"
import { NumericInput } from "../components/NumericInput"
import { playMilestoneChime, unlockTimerAudio } from "../components/RestTimerBar"
import { todayIsoDate } from "../db/storage"
import {
  STEPPER_PACES,
  computeStepperStreak,
  estimateStepperCalories,
  estimateStepperSteps,
  formatStepperClock,
  getDailyStepperSummary,
  getStepperElapsedSec,
  getStepperMilestoneCue,
  getWeekStepperDays,
} from "../domain/stepper"
import type {
  ActiveStepperSession,
  ActivityEntry,
  ProfileConfig,
  ProfileState,
  StepperPace,
} from "../types/models"

interface StepperPageProps {
  profileCfg: ProfileConfig
  profileState: ProfileState
  soundEnabled: boolean
  onUpdateProfile: (updater: (prev: ProfileState) => ProfileState) => void
  onToast: (message: string) => void
}

const PACE_ORDER: StepperPace[] = ["easy", "normal", "brisk"]
const GOAL_PRESETS = [30, 45, 60, 90]
const RING_SIZE = 216
const RING_STROKE = 13
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function getDaysAgoIso(todayIso: string, days: number): string {
  const d = new Date(`${todayIso}T12:00:00`)
  d.setDate(d.getDate() - days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function StepperPage(props: StepperPageProps) {
  const cfg = props.profileCfg
  const ps = props.profileState
  const activeStepper = ps.activeStepper
  const isRunning = activeStepper?.status === "running"
  const isPaused = activeStepper?.status === "paused"

  const [today, setToday] = useState(() => todayIsoDate())
  const prevTodayRef = useRef(today)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [idlePace, setIdlePace] = useState<StepperPace>("normal")
  const [cadenceFoot, setCadenceFoot] = useState<"L" | "R">("L")
  const [wakeLockActive, setWakeLockActive] = useState(false)
  const [confirmResetOpen, setConfirmResetOpen] = useState(false)

  // Save session modal state
  const [saveModalOpen, setSaveModalOpen] = useState(false)
  const [saveDurationMin, setSaveDurationMin] = useState<number | null>(60)
  const [saveSteps, setSaveSteps] = useState<number | null>(4080)
  const [saveKcal, setSaveKcal] = useState<number | null>(259)
  const [saveDate, setSaveDate] = useState(today)
  const [saveNote, setSaveNote] = useState("")

  // Manual quick-log state
  const [quickDate, setQuickDate] = useState(today)
  const [customMin, setCustomMin] = useState<number | null>(30)
  const [customSteps, setCustomSteps] = useState<number | null>(null)

  const activePace: StepperPace = activeStepper?.pace ?? idlePace
  const paceMeta = STEPPER_PACES[activePace]

  const todaySummary = useMemo(
    () => getDailyStepperSummary(ps.activities, today, ps.stepperGoalMin),
    [ps.activities, today, ps.stepperGoalMin],
  )

  const weekDays = useMemo(
    () => getWeekStepperDays(ps.activities, today, ps.stepperGoalMin),
    [ps.activities, today, ps.stepperGoalMin],
  )

  const streaks = useMemo(
    () => computeStepperStreak(ps.activities, ps.stepperGoalMin, today),
    [ps.activities, ps.stepperGoalMin, today],
  )

  const stats30d = useMemo(() => {
    const cutoff = getDaysAgoIso(today, 29)
    const recent = ps.activities.filter(
      (a) => a.type === "stepper" && a.date >= cutoff && a.date <= today,
    )
    const totalMin = recent.reduce((sum, a) => sum + (a.durationMin ?? 0), 0)
    const totalKcal = recent.reduce((sum, a) => sum + (a.caloriesEst ?? 0), 0)
    const weekTotalMin = weekDays.reduce((sum, d) => sum + d.minutes, 0)
    const weekGoalDays = weekDays.filter((d) => d.goalReached).length
    return {
      totalMin: Math.round(totalMin),
      totalHours: (totalMin / 60).toFixed(1),
      totalKcal: Math.round(totalKcal),
      weekTotalMin,
      weekGoalDays,
    }
  }, [ps.activities, today, weekDays])

  const todaySessions = useMemo(
    () => ps.activities.filter((a) => a.type === "stepper" && a.date === today),
    [ps.activities, today],
  )

  const liveElapsedSec = getStepperElapsedSec(activeStepper, nowMs)
  const totalTodaySec = todaySummary.completedMin * 60 + liveElapsedSec
  const totalTodayMin = Math.floor(totalTodaySec / 60)
  const goalSec = Math.max(60, ps.stepperGoalMin * 60)
  const ringProgress = Math.min(1, totalTodaySec / goalSec)
  const goalReachedLive = totalTodaySec >= goalSec
  const remainingMinLive = Math.max(0, Math.ceil((goalSec - totalTodaySec) / 60))

  const liveKcal = estimateStepperCalories(
    liveElapsedSec,
    ps.measurements.weight,
    activePace,
  )
  const liveSteps = estimateStepperSteps(liveElapsedSec, activePace)
  const totalTodayKcal = todaySummary.completedKcal + liveKcal
  const totalTodaySteps = todaySummary.completedSteps + liveSteps
  const milestoneCue = getStepperMilestoneCue(totalTodayMin)

  // Keep refs fresh for milestone chime without resetting interval on every render
  const completedMinRef = useRef(todaySummary.completedMin)
  const goalMinRef = useRef(ps.stepperGoalMin)
  const soundEnabledRef = useRef(props.soundEnabled)
  completedMinRef.current = todaySummary.completedMin
  goalMinRef.current = ps.stepperGoalMin
  soundEnabledRef.current = props.soundEnabled

  const lastChimedMinRef = useRef<number>(
    todaySummary.completedMin + getStepperElapsedSec(activeStepper, Date.now()) / 60,
  )

  // Sync baseline milestone marker whenever profile, session start/resume, or completed minutes change
  useEffect(() => {
    lastChimedMinRef.current =
      todaySummary.completedMin + getStepperElapsedSec(activeStepper, Date.now()) / 60
  }, [
    cfg.id,
    activeStepper?.startedAt,
    activeStepper?.status,
    activeStepper?.lastResumedAt,
    todaySummary.completedMin,
  ])

  // Close transient modal / reset confirmation when switching profiles
  useEffect(() => {
    setSaveModalOpen(false)
    setConfirmResetOpen(false)
  }, [cfg.id])

  // Refresh local calendar date on wake / focus so overnight PWA rolls over at midnight
  useEffect(() => {
    const refreshToday = () => {
      setToday((prev) => {
        const next = todayIsoDate()
        return prev === next ? prev : next
      })
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshToday()
      }
    }
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("focus", refreshToday)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("focus", refreshToday)
    }
  }, [])

  // Roll quickDate forward on midnight rollover without overwriting manual backdates
  useEffect(() => {
    if (today === prevTodayRef.current) return
    const prevToday = prevTodayRef.current
    prevTodayRef.current = today
    setQuickDate((prev) => (prev === prevToday ? today : prev))
  }, [today])

  // Live 1s timer tick + 15m milestone chime while running
  useEffect(() => {
    if (!activeStepper || activeStepper.status !== "running") return

    const sessionSnapshot = activeStepper
    const syncNow = () => {
      const now = Date.now()
      setNowMs(now)
      setToday((prev) => {
        const next = todayIsoDate()
        return prev === next ? prev : next
      })
      const curMin =
        completedMinRef.current + getStepperElapsedSec(sessionSnapshot, now) / 60

      if (document.visibilityState !== "visible") {
        lastChimedMinRef.current = curMin
        return
      }

      const prevMin = lastChimedMinRef.current
      if (curMin - prevMin > 0.5) {
        // Returning after throttled/background sleep — advance without late chimes
        lastChimedMinRef.current = curMin
        return
      }

      const thresholds = Array.from(
        new Set([15, 30, 45, goalMinRef.current]),
      ).sort((a, b) => a - b)
      const crossed = thresholds.some((t) => prevMin < t && curMin >= t)
      if (crossed && soundEnabledRef.current) {
        playMilestoneChime()
      }
      lastChimedMinRef.current = curMin
    }

    const onVisibility = () => {
      const now = Date.now()
      setNowMs(now)
      lastChimedMinRef.current =
        completedMinRef.current + getStepperElapsedSec(sessionSnapshot, now) / 60
    }

    setNowMs(Date.now())
    const intervalId = window.setInterval(syncNow, 1000)
    document.addEventListener("visibilitychange", onVisibility)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [activeStepper])

  // Screen Wake Lock while actively stepping
  useEffect(() => {
    if (!isRunning) {
      setWakeLockActive(false)
      return
    }
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
      setWakeLockActive(false)
      return
    }

    const wakeLockApi = navigator.wakeLock
    let cancelled = false
    let requesting = false
    let sentinel: WakeLockSentinel | null = null

    const handleRelease = () => {
      if (!cancelled) {
        setWakeLockActive(false)
      }
    }

    const requestLock = async () => {
      if (requesting || cancelled || document.visibilityState !== "visible") return
      requesting = true
      try {
        const lock = await wakeLockApi.request("screen")
        if (cancelled) {
          void lock.release().catch(() => undefined)
          return
        }
        sentinel = lock
        sentinel.addEventListener("release", handleRelease)
        setWakeLockActive(true)
      } catch {
        if (!cancelled) {
          setWakeLockActive(false)
        }
      } finally {
        requesting = false
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible" && (!sentinel || sentinel.released)) {
        void requestLock()
      }
    }

    void requestLock()
    document.addEventListener("visibilitychange", onVisibility)

    return () => {
      cancelled = true
      document.removeEventListener("visibilitychange", onVisibility)
      if (sentinel) {
        sentinel.removeEventListener("release", handleRelease)
        void sentinel.release().catch(() => undefined)
        sentinel = null
      }
      setWakeLockActive(false)
    }
  }, [isRunning])

  // Visual cadence pacer (L <-> R) while running
  useEffect(() => {
    if (!isRunning) return
    const stepMs = Math.max(300, Math.round(60000 / paceMeta.spm))
    const id = window.setInterval(() => {
      setCadenceFoot((prev) => (prev === "L" ? "R" : "L"))
    }, stepMs)
    return () => window.clearInterval(id)
  }, [isRunning, paceMeta.spm])

  // Save modal Escape & body scroll lock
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

  const handleStartSession = () => {
    unlockTimerAudio()
    const now = Date.now()
    setNowMs(now)
    setConfirmResetOpen(false)
    const nextSession: ActiveStepperSession = {
      status: "running",
      startedAt: new Date(now).toISOString(),
      lastResumedAt: now,
      accumulatedSec: 0,
      pace: idlePace,
    }
    props.onUpdateProfile((prev) => ({
      ...prev,
      activeStepper: nextSession,
    }))
  }

  const handlePauseSession = () => {
    if (!activeStepper || activeStepper.status !== "running") return
    const now = Date.now()
    const elapsed = getStepperElapsedSec(activeStepper, now)
    setNowMs(now)
    props.onUpdateProfile((prev) => {
      if (!prev.activeStepper) return prev
      return {
        ...prev,
        activeStepper: {
          ...prev.activeStepper,
          status: "paused",
          lastResumedAt: null,
          accumulatedSec: elapsed,
        },
      }
    })
  }

  const handleResumeSession = () => {
    if (!activeStepper || activeStepper.status !== "paused") return
    unlockTimerAudio()
    const now = Date.now()
    setNowMs(now)
    setConfirmResetOpen(false)
    props.onUpdateProfile((prev) => {
      if (!prev.activeStepper) return prev
      return {
        ...prev,
        activeStepper: {
          ...prev.activeStepper,
          status: "running",
          lastResumedAt: now,
        },
      }
    })
  }

  const handleSelectPace = (pace: StepperPace) => {
    setIdlePace(pace)
    if (!activeStepper) return
    props.onUpdateProfile((prev) => {
      if (!prev.activeStepper) return prev
      return {
        ...prev,
        activeStepper: {
          ...prev.activeStepper,
          pace,
        },
      }
    })
  }

  const handleResetSession = () => {
    setConfirmResetOpen(false)
    props.onUpdateProfile((prev) => ({
      ...prev,
      activeStepper: null,
    }))
    props.onToast("Сессия степпера сброшена")
  }

  const handleRequestReset = () => {
    if (liveElapsedSec >= 60) {
      setConfirmResetOpen(true)
      return
    }
    handleResetSession()
  }

  const handleOpenSaveModal = () => {
    const now = Date.now()
    const elapsed = getStepperElapsedSec(activeStepper, now)
    if (elapsed < 30) {
      props.onToast("Сделай хотя бы 30 сек для сохранения")
      return
    }
    const mins = Math.max(1, Math.round(elapsed / 60))
    setSaveDurationMin(mins)
    setSaveSteps(estimateStepperSteps(elapsed, activePace))
    setSaveKcal(estimateStepperCalories(elapsed, ps.measurements.weight, activePace))
    setSaveDate(todayIsoDate())
    setSaveNote("")
    setSaveModalOpen(true)
  }

  const appendStepperEntry = (
    dateIso: string,
    durationMin: number,
    steps: number | undefined,
    caloriesEst: number | undefined,
    pace: StepperPace,
    note: string | undefined,
    clearActive: boolean,
  ) => {
    const safeMin = Math.max(1, Math.min(360, Math.round(durationMin)))
    const entry: ActivityEntry = {
      id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      profileId: cfg.id,
      date: dateIso || todayIsoDate(),
      type: "stepper",
      label: `Степпер (${STEPPER_PACES[pace].label.toLowerCase()} темп)`,
      durationMin: safeMin,
      steps: steps && steps > 0 ? Math.round(steps) : undefined,
      caloriesEst: caloriesEst && caloriesEst > 0 ? Math.round(caloriesEst) : undefined,
      note: note && note.trim().length > 0 ? note.trim() : undefined,
    }

    const currentTodayIso = todayIsoDate()
    const newTodayTotal =
      entry.date === currentTodayIso
        ? todaySummary.completedMin + safeMin
        : todaySummary.completedMin

    props.onUpdateProfile((prev) => ({
      ...prev,
      activities: [entry, ...prev.activities],
      activeStepper: clearActive ? null : prev.activeStepper,
    }))

    if (entry.date === currentTodayIso && newTodayTotal >= ps.stepperGoalMin) {
      props.onToast(
        `План дня по степперу закрыт! (${newTodayTotal} / ${ps.stepperGoalMin} мин)`,
      )
      return
    }
    props.onToast(`Степпер сохранён: +${safeMin} мин`)
  }

  const handleConfirmSaveSession = () => {
    const mins = Math.max(1, Math.min(360, saveDurationMin ?? 1))
    const finalSteps =
      saveSteps !== null && saveSteps > 0
        ? saveSteps
        : estimateStepperSteps(mins * 60, activePace)
    const finalKcal =
      saveKcal !== null && saveKcal > 0
        ? saveKcal
        : estimateStepperCalories(mins * 60, ps.measurements.weight, activePace)

    appendStepperEntry(
      saveDate || todayIsoDate(),
      mins,
      finalSteps,
      finalKcal,
      activePace,
      saveNote,
      true,
    )
    setSaveModalOpen(false)
    setConfirmResetOpen(false)
  }

  const handleQuickLogPreset = (minutes: number) => {
    const kcal = estimateStepperCalories(
      minutes * 60,
      ps.measurements.weight,
      activePace,
    )
    const steps = estimateStepperSteps(minutes * 60, activePace)
    appendStepperEntry(
      quickDate || todayIsoDate(),
      minutes,
      steps,
      kcal,
      activePace,
      undefined,
      false,
    )
  }

  const handleCustomQuickLog = () => {
    const mins = customMin ?? 0
    if (mins < 1) {
      props.onToast("Укажи длительность хотя бы 1 мин")
      return
    }
    const safeMin = Math.min(360, Math.round(mins))
    const steps =
      customSteps !== null && customSteps > 0
        ? Math.round(customSteps)
        : estimateStepperSteps(safeMin * 60, activePace)
    const kcal = estimateStepperCalories(
      safeMin * 60,
      ps.measurements.weight,
      activePace,
    )
    appendStepperEntry(
      quickDate || todayIsoDate(),
      safeMin,
      steps,
      kcal,
      activePace,
      undefined,
      false,
    )
    setCustomSteps(null)
  }

  const handleUpdateGoal = (goalMin: number) => {
    props.onUpdateProfile((prev) => ({
      ...prev,
      stepperGoalMin: goalMin,
    }))
    props.onToast(`Дневная норма степпера: ${goalMin} мин`)
  }

  const handleDeleteSession = (id: string) => {
    props.onUpdateProfile((prev) => ({
      ...prev,
      activities: prev.activities.filter((a) => a.id !== id),
    }))
    props.onToast("Сессия степпера удалена")
  }

  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - ringProgress)
  const pausedSessionMin = Math.max(1, Math.round(liveElapsedSec / 60))

  return (
    <section className="page active">
      {/* Compact Hero Banner */}
      <div className="page-hero">
        <img
          src="./art/hero-stepper.webp"
          alt=""
          className="page-hero-bg"
          aria-hidden="true"
        />
        <div className="page-hero-scrim" aria-hidden="true" />
        <div className="page-hero-content">
          <div className="page-hero-kicker">
            <IconStepper size={13} />
            <span>Ежедневное кардио</span>
          </div>
          <div className="page-hero-title">Степпер</div>
          <div className="page-hero-sub">
            Дневная цель: {ps.stepperGoalMin} мин · {cfg.displayName}
          </div>
          <div className="page-hero-footer">
            <span
              className={`stepper-wake-badge ${wakeLockActive ? "active" : ""}`}
            >
              {wakeLockActive ? (
                <>
                  <IconSun size={13} />
                  <span>Экран не погаснет</span>
                </>
              ) : (
                <>
                  <IconClock size={13} />
                  <span>Таймер идёт в фоне</span>
                </>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Cockpit Card */}
      <div className={`card stepper-hero ${goalReachedLive ? "goal-reached" : ""}`}>
        {/* 216x216 Progress Ring */}
        <div className="stepper-ring-wrap">
          <svg
            className="stepper-ring-svg"
            width={RING_SIZE}
            height={RING_SIZE}
            viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
            role="img"
            aria-label={`Прогресс степпера: ${totalTodayMin} из ${ps.stepperGoalMin} минут`}
          >
            <circle
              className="stepper-ring-track"
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              strokeWidth={RING_STROKE}
            />
            <circle
              className={`stepper-ring-fill ${goalReachedLive ? "done" : ""}`}
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              strokeWidth={RING_STROKE}
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
              transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
            />
          </svg>

          <div className="stepper-ring-center">
            {activeStepper ? (
              <>
                <div className="stepper-clock-main">
                  {formatStepperClock(liveElapsedSec)}
                </div>
                <div className="stepper-clock-sub">
                  Сегодня: {totalTodayMin} / {ps.stepperGoalMin} мин
                </div>
                <div
                  className={`stepper-clock-rem ${goalReachedLive ? "done" : ""}`}
                  style={
                    goalReachedLive
                      ? { display: "inline-flex", alignItems: "center", gap: 4 }
                      : undefined
                  }
                >
                  {goalReachedLive ? (
                    <>
                      <IconCheck size={13} />
                      <span>План дня закрыт!</span>
                    </>
                  ) : (
                    `Осталось ${remainingMinLive} мин`
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="stepper-clock-idle">
                  {todaySummary.completedMin}
                  <span> / {ps.stepperGoalMin}</span>
                </div>
                <div className="stepper-clock-unit">мин сегодня</div>
                <div
                  className={`stepper-clock-rem ${todaySummary.goalReached ? "done" : ""}`}
                  style={
                    todaySummary.goalReached
                      ? { display: "inline-flex", alignItems: "center", gap: 4 }
                      : undefined
                  }
                >
                  {todaySummary.goalReached ? (
                    <>
                      <IconCheck size={13} />
                      <span>План дня закрыт!</span>
                    </>
                  ) : (
                    `Осталось ${todaySummary.remainingMin} мин`
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Pace Selector */}
        <div className="stepper-pace-group" role="group" aria-label="Темп степпера">
          {PACE_ORDER.map((pace) => {
            const meta = STEPPER_PACES[pace]
            return (
              <button
                key={pace}
                type="button"
                aria-pressed={activePace === pace}
                className={`stepper-pace-btn ${activePace === pace ? "active" : ""}`}
                onClick={() => handleSelectPace(pace)}
              >
                <strong>{meta.label}</strong>
                <span>{meta.spm} ш/м</span>
              </button>
            )
          })}
        </div>

        {/* Visual Cadence Pacer */}
        <div
          className={`stepper-cadence ${isRunning ? "running" : ""}`}
          aria-live="off"
        >
          <span
            className={`cadence-foot ${isRunning && cadenceFoot === "L" ? "beat" : ""}`}
          >
            Л
          </span>
          <span className="cadence-mid">
            {isRunning
              ? `Ритм · ${paceMeta.spm} шаг/мин`
              : isPaused
                ? `Пауза · ${paceMeta.spm} шаг/мин`
                : `Ориентир ритма: ${paceMeta.spm} шаг/мин`}
          </span>
          <span
            className={`cadence-foot ${isRunning && cadenceFoot === "R" ? "beat" : ""}`}
          >
            П
          </span>
        </div>

        {/* 3 Live Telemetry Cards */}
        <div className="stepper-telemetry-grid">
          <div className="stepper-tele-card">
            <div
              className="stepper-tele-k"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              <IconFlame size={13} />
              <span>Калории</span>
            </div>
            <div className="stepper-tele-v">+{liveKcal} ккал</div>
            <div className="stepper-tele-s">всего {totalTodayKcal} ккал</div>
          </div>
          <div className="stepper-tele-card">
            <div
              className="stepper-tele-k"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              <IconFootprints size={13} />
              <span>Шаги</span>
            </div>
            <div className="stepper-tele-v">~{liveSteps.toLocaleString("ru-RU")}</div>
            <div className="stepper-tele-s">
              всего {totalTodaySteps.toLocaleString("ru-RU")}
            </div>
          </div>
          <div className="stepper-tele-card">
            <div
              className="stepper-tele-k"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              <IconHeart size={13} />
              <span>Пульс-зона</span>
            </div>
            <div className="stepper-tele-v">{paceMeta.bpmRange}</div>
            <div className="stepper-tele-s">жиросжигание</div>
          </div>
        </div>

        {/* Technique Cue Banner */}
        <div className="stepper-cue-banner">
          <span
            className="stepper-cue-ico"
            aria-hidden="true"
            style={{ display: "inline-flex", alignItems: "center", marginTop: 1 }}
          >
            <IconLightbulb size={16} />
          </span>
          <span>{milestoneCue}</span>
        </div>

        {/* Big Touch Controls */}
        <div className="stepper-controls">
          {!activeStepper && (
            <button
              type="button"
              className="btn-primary stepper-btn-main"
              onClick={handleStartSession}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <IconPlay size={16} />
              <span>Начать шагать (план {ps.stepperGoalMin} мин)</span>
            </button>
          )}

          {isRunning && (
            <div className="stepper-controls-row">
              <button
                type="button"
                className="btn-secondary stepper-btn-lg"
                onClick={handlePauseSession}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <IconPause size={16} />
                <span>Пауза</span>
              </button>
              <button
                type="button"
                className="btn-primary stepper-btn-lg stepper-btn-finish"
                onClick={handleOpenSaveModal}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <IconCheck size={16} />
                <span>Завершить и сохранить</span>
              </button>
            </div>
          )}

          {isPaused && (
            <>
              <div className="stepper-controls-row">
                <button
                  type="button"
                  className="btn-primary stepper-btn-lg"
                  onClick={handleResumeSession}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <IconPlay size={16} />
                  <span>Продолжить</span>
                </button>
                <button
                  type="button"
                  className="btn-primary stepper-btn-lg stepper-btn-finish"
                  onClick={handleOpenSaveModal}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <IconCheck size={16} />
                  <span>Сохранить ({pausedSessionMin} мин)</span>
                </button>
              </div>
              <button
                type="button"
                className="btn-secondary stepper-btn-reset"
                onClick={handleRequestReset}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <IconRefresh size={15} />
                <span>Сбросить сессию</span>
              </button>
            </>
          )}
        </div>

        {confirmResetOpen && (
          <div className="confirm-bar">
            <span>
              Сбросить текущую сессию ({formatStepperClock(liveElapsedSec)}) без
              сохранения?
            </span>
            <button
              type="button"
              className="btn-danger-solid"
              onClick={handleResetSession}
            >
              Да, сбросить
            </button>
            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={() => setConfirmResetOpen(false)}
            >
              Отмена
            </button>
          </div>
        )}
      </div>

      {/* 7-Day Week Strip */}
      <div className="card">
        <div className="card-title">
          <span>Неделя (Пн–Вс)</span>
          <span className="pill pill-hi">
            {stats30d.weekGoalDays}/7 дн. цели
          </span>
        </div>
        <div className="stepper-week-grid">
          {weekDays.map((day) => (
            <div
              key={day.date}
              className={`stepper-week-col ${day.isToday ? "today" : ""} ${day.goalReached ? "done" : ""}`}
            >
              <span className="stepper-week-wd">{day.weekdayShort}</span>
              <div className="stepper-week-track">
                <div
                  className={`stepper-week-fill ${day.goalReached ? "done" : ""}`}
                  style={{ height: `${day.pct}%` }}
                />
              </div>
              <span className="stepper-week-min">
                {day.minutes > 0 ? `${day.minutes}м` : "—"}
              </span>
              <span
                className="stepper-week-check"
                aria-hidden="true"
                style={{ display: "inline-flex", alignItems: "center" }}
              >
                {day.goalReached ? <IconCheck size={12} /> : null}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Streak & Monthly KPIs */}
      <div className="stepper-kpi-grid">
        <div className="kpi-card">
          <div
            className="kpi-k"
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <IconFlame size={12} />
            <span>Серия (цель)</span>
          </div>
          <div className="kpi-v">{streaks.goalStreak} дн.</div>
          <div className="kpi-s">
            активная: <strong>{streaks.activeStreak} дн.</strong>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-k">За неделю</div>
          <div className="kpi-v">{stats30d.weekTotalMin} мин</div>
          <div className="kpi-s">
            {(stats30d.weekTotalMin / 60).toFixed(1)} ч за Пн–Вс
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-k">За 30 дн.</div>
          <div className="kpi-v">{stats30d.totalHours} ч</div>
          <div className="kpi-s">
            ~{stats30d.totalKcal.toLocaleString("ru-RU")} ккал
          </div>
        </div>
      </div>

      {/* Daily Goal Selector */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <IconTarget size={16} />
            <span>Дневная норма</span>
          </span>
          <span className="pill pill-muted">{ps.stepperGoalMin} мин/день</span>
        </div>
        <div className="stepper-goal-pills">
          {GOAL_PRESETS.map((mins) => (
            <button
              key={mins}
              type="button"
              aria-pressed={ps.stepperGoalMin === mins}
              className={`stepper-goal-pill ${ps.stepperGoalMin === mins ? "active" : ""}`}
              onClick={() => handleUpdateGoal(mins)}
            >
              {mins} мин
            </button>
          ))}
        </div>
      </div>

      {/* Manual Quick-Log Card */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <IconActivity size={16} />
            <span>Быстрая запись (без таймера)</span>
          </span>
        </div>
        <div className="card-sub">
          Если отшагал(а) без открытого экрана — добавь время в 1 касание:
        </div>

        <div className="field" style={{ marginBottom: 10 }}>
          <label htmlFor="stepper-quick-date">Дата</label>
          <input
            id="stepper-quick-date"
            type="date"
            value={quickDate}
            onChange={(ev) => setQuickDate(ev.target.value)}
          />
        </div>

        <div className="stepper-quick-presets">
          <button
            type="button"
            className="quick-act-btn stepper-preset-btn"
            onClick={() => handleQuickLogPreset(30)}
          >
            +30 мин
          </button>
          <button
            type="button"
            className="quick-act-btn stepper-preset-btn"
            onClick={() => handleQuickLogPreset(45)}
          >
            +45 мин
          </button>
          <button
            type="button"
            className="quick-act-btn stepper-preset-btn hi"
            onClick={() => handleQuickLogPreset(60)}
          >
            +60 мин (1 час)
          </button>
        </div>

        <div className="stepper-custom-row">
          <div className="field">
            <label htmlFor="stepper-custom-min">Минуты</label>
            <NumericInput
              id="stepper-custom-min"
              allowDecimal={false}
              placeholder="30"
              value={customMin}
              onChange={setCustomMin}
            />
          </div>
          <div className="field">
            <label htmlFor="stepper-custom-steps">Шаги (опц.)</label>
            <NumericInput
              id="stepper-custom-steps"
              allowDecimal={false}
              placeholder={String(
                estimateStepperSteps((customMin ?? 30) * 60, activePace),
              )}
              value={customSteps}
              onChange={setCustomSteps}
            />
          </div>
          <button
            type="button"
            className="btn-primary btn-compact stepper-custom-submit"
            onClick={handleCustomQuickLog}
          >
            Записать
          </button>
        </div>
      </div>

      {/* Today's Stepper Sessions */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <IconStepper size={16} />
            <span>Сессии за сегодня</span>
          </span>
          <span className="pill pill-muted">
            {todaySummary.completedMin} мин · {todaySessions.length} шт.
          </span>
        </div>
        {todaySessions.length === 0 ? (
          <div className="empty-day-hint">
            Сегодня сессий степпера ещё не записано. Запусти таймер выше или
            добавь быструю запись.
          </div>
        ) : (
          <div className="act-list">
            {todaySessions.map((act) => (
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
                  aria-label="Удалить сессию"
                  onClick={() => handleDeleteSession(act.id)}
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
        )}
      </div>

      {/* Save Session Modal */}
      {saveModalOpen && (
        <div
          className="modal-backdrop open"
          onClick={(ev) => {
            if (ev.target === ev.currentTarget) setSaveModalOpen(false)
          }}
        >
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Сохранить сессию степпера"
          >
            <div className="sheet-head">
              <div>
                <div className="sheet-title">Сохранить степпер</div>
                <div className="sheet-sub">
                  Темп: {paceMeta.label.toLowerCase()} ({paceMeta.spm} шаг/мин)
                </div>
              </div>
              <button
                type="button"
                className="close-btn"
                aria-label="Закрыть"
                onClick={() => setSaveModalOpen(false)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <IconClose size={16} />
              </button>
            </div>

            <div className="edit-grid">
              <div className="field">
                <label htmlFor="stepper-save-min">Длительность (мин)</label>
                <NumericInput
                  id="stepper-save-min"
                  allowDecimal={false}
                  value={saveDurationMin}
                  onChange={setSaveDurationMin}
                />
              </div>
              <div className="field">
                <label htmlFor="stepper-save-kcal">Калории (ккал)</label>
                <NumericInput
                  id="stepper-save-kcal"
                  allowDecimal={false}
                  value={saveKcal}
                  onChange={setSaveKcal}
                />
              </div>
            </div>

            <div className="edit-grid" style={{ marginTop: 10 }}>
              <div className="field">
                <label htmlFor="stepper-save-steps">
                  Шаги (со счётчика степпера)
                </label>
                <NumericInput
                  id="stepper-save-steps"
                  allowDecimal={false}
                  value={saveSteps}
                  onChange={setSaveSteps}
                />
              </div>
              <div className="field">
                <label htmlFor="stepper-save-date">Дата</label>
                <input
                  id="stepper-save-date"
                  type="date"
                  value={saveDate}
                  onChange={(ev) => setSaveDate(ev.target.value)}
                />
              </div>
            </div>

            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="stepper-save-note">Заметка</label>
              <input
                id="stepper-save-note"
                type="text"
                placeholder="Например: Утренний час под сериал"
                value={saveNote}
                onChange={(ev) => setSaveNote(ev.target.value)}
              />
            </div>

            <div className="day-footer-actions" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn-primary"
                onClick={handleConfirmSaveSession}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <IconCheck size={16} />
                <span>Сохранить в дневник</span>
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
    </section>
  )
}
