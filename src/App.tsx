import { useCallback, useEffect, useRef, useState } from "react"
import {
  IconCalendar,
  IconChart,
  IconChevronRight,
  IconCoach,
  IconDumbbell,
  IconSettings,
  IconStepper,
  IconWifiOff,
  type IconProps,
} from "./components/Icons"
import {
  RestTimerBar,
  unlockTimerAudio,
  type RestTimerState,
} from "./components/RestTimerBar"
import { SettingsModal } from "./components/SettingsModal"
import { PROFILES } from "./data/profiles"
import {
  createDefaultAppState,
  getHashProfile,
  loadAppState,
  saveAppState,
} from "./db/storage"
import { formatStepperClock, getStepperElapsedSec } from "./domain/stepper"
import { AiCoachPage } from "./pages/AiCoachPage"
import { CalendarPage } from "./pages/CalendarPage"
import { MeasurementsPage } from "./pages/MeasurementsPage"
import { StepperPage } from "./pages/StepperPage"
import { WorkoutPage } from "./pages/WorkoutPage"
import {
  requestSwCacheStatus,
  requestWarmSwImages,
  subscribeSwStatus,
} from "./sw-client"
import type {
  AccentPreset,
  AppState,
  ProfileId,
  ProfileState,
  SwCacheStatus,
  TabId,
} from "./types/models"

interface NavTabItem {
  id: TabId
  label: string
  subtitle: string
  Icon: (props: IconProps) => React.JSX.Element
}

const NAV_TABS: NavTabItem[] = [
  { id: "workouts", label: "Зал", subtitle: "Силовая программа", Icon: IconDumbbell },
  { id: "stepper", label: "Степпер", subtitle: "Степпер и кардио", Icon: IconStepper },
  { id: "calendar", label: "Календарь", subtitle: "Календарь активности", Icon: IconCalendar },
  { id: "progress", label: "Прогресс", subtitle: "Замеры и рекорды", Icon: IconChart },
  { id: "coach", label: "Коуч", subtitle: "ИИ-коуч и академия", Icon: IconCoach },
]

export function App() {
  const [appState, setAppState] = useState<AppState>(() =>
    createDefaultAppState(getHashProfile() ?? "dima"),
  )
  const [hydrated, setHydrated] = useState(false)
  const [activeTab, setActiveTab] = useState<TabId>("workouts")
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [targetWorkoutDate, setTargetWorkoutDate] = useState<string | null>(null)
  const [restTimer, setRestTimer] = useState<RestTimerState | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  )
  const [swStatus, setSwStatus] = useState<SwCacheStatus>({
    cached: 0,
    total: 0,
    ready: false,
    warming: false,
  })
  const [stepperBarTick, setStepperBarTick] = useState(() => Date.now())

  const toastTimerRef = useRef<number | null>(null)

  const showToast = useCallback((message: string) => {
    setToastMsg(message)
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null)
    }, 2400)
  }, [])

  // Load persisted state from IndexedDB / localStorage / legacy migration
  useEffect(() => {
    let mounted = true
    void loadAppState().then((loaded) => {
      if (!mounted) return
      setAppState(loaded)
      setHydrated(true)
    })
    return () => {
      mounted = false
    }
  }, [])

  // Persist whenever state changes after hydration
  useEffect(() => {
    if (!hydrated) return
    void saveAppState(appState)
  }, [appState, hydrated])

  // Apply theme, profile, accent attributes, and meta theme-color
  useEffect(() => {
    const root = document.documentElement
    root.setAttribute("data-theme", appState.theme)
    root.setAttribute("data-profile", appState.activeProfile)
    if (appState.accentPreset === "auto") {
      root.removeAttribute("data-accent")
    } else {
      root.setAttribute("data-accent", appState.accentPreset)
    }

    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute("content", appState.theme === "dark" ? "#0B0E14" : "#F5F6FA")
    }
    const statusBarMeta = document.querySelector(
      'meta[name="apple-mobile-web-app-status-bar-style"]',
    )
    if (statusBarMeta) {
      statusBarMeta.setAttribute(
        "content",
        appState.theme === "dark" ? "black-translucent" : "default",
      )
    }
  }, [appState.theme, appState.activeProfile, appState.accentPreset])

  // Sync URL hash changes (#dima, #me -> dima, #zhenya)
  useEffect(() => {
    const onHashChange = () => {
      const target = getHashProfile()
      if (!target || target === appState.activeProfile) return
      setRestTimer(null)
      setTargetWorkoutDate(null)
      setAppState((prev) =>
        prev.activeProfile === target ? prev : { ...prev, activeProfile: target },
      )
    }
    window.addEventListener("hashchange", onHashChange)
    return () => window.removeEventListener("hashchange", onHashChange)
  }, [appState.activeProfile])

  // Track online/offline & Service Worker cache progress
  useEffect(() => {
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)
    const unsub = subscribeSwStatus((status) => setSwStatus(status))
    void requestSwCacheStatus()

    return () => {
      window.removeEventListener("online", onOnline)
      window.removeEventListener("offline", onOffline)
      unsub()
    }
  }, [])

  const profileId = appState.activeProfile
  const profileCfg = PROFILES[profileId]
  const profileState = appState.profiles[profileId]
  const activeStepper = profileState.activeStepper

  useEffect(() => {
    if (!activeStepper || activeStepper.status !== "running" || activeTab === "stepper") {
      return
    }
    setStepperBarTick(Date.now())
    const id = window.setInterval(() => setStepperBarTick(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [activeStepper, activeTab])

  const handleSwitchProfile = (nextId: ProfileId) => {
    if (nextId === profileId) return
    setRestTimer(null)
    setTargetWorkoutDate(null)
    setAppState((prev) => ({
      ...prev,
      activeProfile: nextId,
    }))
    try {
      window.history.replaceState(null, "", `#${nextId}`)
    } catch {
      // Ignore restricted history API
    }
    showToast(`Профиль: ${PROFILES[nextId].displayName}`)
  }

  const handleToggleTheme = () => {
    setAppState((prev) => ({
      ...prev,
      theme: prev.theme === "dark" ? "light" : "dark",
    }))
  }

  const handleSetAccentPreset = (preset: AccentPreset) => {
    setAppState((prev) => ({
      ...prev,
      accentPreset: preset,
    }))
  }

  const handleSetBeginnerMode = (enabled: boolean) => {
    setAppState((prev) => ({
      ...prev,
      beginnerMode: enabled,
    }))
    showToast(enabled ? "Режим новичка включён" : "Режим новичка выключен")
  }

  const handleSetSoundEnabled = (enabled: boolean) => {
    setAppState((prev) => ({
      ...prev,
      soundEnabled: enabled,
    }))
    showToast(enabled ? "Звуки таймеров включены" : "Звуки таймеров выключены")
  }

  const handleUpdateActiveProfile = useCallback(
    (updater: (prev: ProfileState) => ProfileState) => {
      setAppState((prev) => {
        const pid = prev.activeProfile
        return {
          ...prev,
          profiles: {
            ...prev.profiles,
            [pid]: updater(prev.profiles[pid]),
          },
        }
      })
    },
    [],
  )

  const handleUpdateStepperGoal = (goalMin: number) => {
    const safeGoal = Math.max(10, Math.min(180, Math.round(goalMin)))
    handleUpdateActiveProfile((prev) => ({
      ...prev,
      stepperGoalMin: safeGoal,
    }))
    showToast(`Цель степпера: ${safeGoal} мин/день`)
  }

  const handleStartTimer = useCallback((seconds: number, label: string) => {
    unlockTimerAudio()
    setRestTimer({
      endTime: Date.now() + seconds * 1000,
      totalSec: seconds,
      label,
    })
  }, [])

  const handleAdjustTimer = useCallback((deltaSec: number) => {
    setRestTimer((prev) => {
      if (!prev) return null
      const now = Date.now()
      const currentLeft = Math.max(0, Math.ceil((prev.endTime - now) / 1000))
      if (deltaSec < 0 && currentLeft + deltaSec <= 0) {
        return {
          ...prev,
          endTime: now,
        }
      }
      const nextLeft = Math.max(5, currentLeft + deltaSec)
      return {
        ...prev,
        endTime: now + nextLeft * 1000,
        totalSec: Math.max(prev.totalSec, nextLeft),
      }
    })
  }, [])

  const handleStopTimer = useCallback(() => {
    setRestTimer(null)
  }, [])

  const handleWarmCache = () => {
    if (!isOnline) {
      showToast("Нет интернета для обновления кэша")
      return
    }
    void requestWarmSwImages()
    showToast("Обновляем офлайн-кэш анимаций...")
  }

  const handleImportState = (nextState: AppState) => {
    setRestTimer(null)
    setTargetWorkoutDate(null)
    setAppState(nextState)
    try {
      window.history.replaceState(null, "", `#${nextState.activeProfile}`)
    } catch {
      // Ignore restricted history API
    }
  }

  const handleSelectTab = (tab: TabId) => {
    if (activeStepper?.status === "running" || restTimer !== null) {
      unlockTimerAudio()
    }
    setActiveTab(tab)
    window.scrollTo(0, 0)
  }

  const handleLogWorkoutForDate = (date: string) => {
    setTargetWorkoutDate(date)
    setActiveTab("workouts")
    window.scrollTo(0, 0)
  }

  if (!hydrated) {
    return (
      <div className="app">
        <div className="loading-splash" role="status" aria-live="polite">
          <img src="./art/brand-emblem.webp" alt="" className="loading-emblem" />
          <div className="loading-spinner" aria-hidden="true" />
          <span>Загрузка FitlyHub...</span>
        </div>
      </div>
    )
  }

  const activeTabMeta = NAV_TABS.find((t) => t.id === activeTab) ?? NAV_TABS[0]
  const topbarSub = activeTab === "workouts" ? profileCfg.title : activeTabMeta.subtitle

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-row">
          <div className="brand-lockup">
            <img src="./art/brand-emblem.webp" alt="" className="brand-emblem" />
            <div className="brand">
              <div className="brand-title">FitlyHub</div>
              <div className="brand-sub">{topbarSub}</div>
            </div>
          </div>

          <div className="topbar-actions">
            {!isOnline ? (
              <span className="status-pill offline" title="Офлайн-режим активен">
                <IconWifiOff size={12} />
                <span>Офлайн</span>
              </span>
            ) : swStatus.warming ? (
              <span
                className="status-pill warming"
                title={`Загрузка кэша: ${swStatus.cached}/${swStatus.total}`}
              >
                <span className="status-dot" />
                <span>Кэш</span>
              </span>
            ) : (
              <span
                className="status-pill online compact"
                title={
                  swStatus.total > 0
                    ? `Онлайн · кэш анимаций: ${swStatus.cached}/${swStatus.total}`
                    : "Онлайн"
                }
                aria-label="Онлайн"
              >
                <span className="status-dot" />
              </span>
            )}

            <button
              type="button"
              className="profile-trigger"
              onClick={() => setSettingsOpen(true)}
              aria-label={`Настройки и профиль: ${profileCfg.displayName}`}
            >
              <img
                src={`./art/avatar-${profileId}.webp`}
                alt=""
                className="profile-trigger-avatar"
              />
              <span className="profile-trigger-name">{profileCfg.displayName}</span>
              <span className="profile-trigger-ico" aria-hidden="true">
                <IconSettings size={14} />
              </span>
            </button>
          </div>
        </div>
      </header>

      {activeStepper && activeTab !== "stepper" && (
        <button
          type="button"
          className={`stepper-live-strip ${activeStepper.status === "running" ? "running" : "paused"}`}
          onClick={() => handleSelectTab("stepper")}
        >
          <span className="stepper-live-left">
            <span className="stepper-live-dot" aria-hidden="true" />
            <IconStepper size={16} className="stepper-live-ico" />
            <span>
              Степпер:{" "}
              <strong>
                {formatStepperClock(getStepperElapsedSec(activeStepper, stepperBarTick))}
              </strong>{" "}
              ({activeStepper.status === "running" ? "идёт" : "пауза"})
            </span>
          </span>
          <span className="stepper-live-cta">
            <span>Вернуться</span>
            <IconChevronRight size={15} />
          </span>
        </button>
      )}

      <main>
        {activeTab === "workouts" && (
          <WorkoutPage
            key={profileId}
            profileCfg={profileCfg}
            profileState={profileState}
            targetWorkoutDate={targetWorkoutDate}
            isOnline={isOnline}
            beginnerMode={appState.beginnerMode}
            onClearTargetWorkoutDate={() => setTargetWorkoutDate(null)}
            onOpenStepper={() => handleSelectTab("stepper")}
            onUpdateProfile={handleUpdateActiveProfile}
            onStartTimer={handleStartTimer}
            onToast={showToast}
          />
        )}

        {activeTab === "stepper" && (
          <StepperPage
            key={profileId}
            profileCfg={profileCfg}
            profileState={profileState}
            soundEnabled={appState.soundEnabled}
            onUpdateProfile={handleUpdateActiveProfile}
            onToast={showToast}
          />
        )}

        {activeTab === "calendar" && (
          <CalendarPage
            key={profileId}
            profileCfg={profileCfg}
            profileState={profileState}
            onLogWorkoutForDate={handleLogWorkoutForDate}
            onUpdateProfile={handleUpdateActiveProfile}
            onToast={showToast}
          />
        )}

        {activeTab === "progress" && (
          <MeasurementsPage
            key={profileId}
            profileCfg={profileCfg}
            profileState={profileState}
            onUpdateProfile={handleUpdateActiveProfile}
            onToast={showToast}
          />
        )}

        {activeTab === "coach" && (
          <AiCoachPage
            key={profileId}
            profileCfg={profileCfg}
            profileState={profileState}
            isOnline={isOnline}
            beginnerMode={appState.beginnerMode}
            onOpenSettings={() => setSettingsOpen(true)}
            onUpdateProfile={handleUpdateActiveProfile}
            onToast={showToast}
          />
        )}
      </main>

      <RestTimerBar
        timer={restTimer}
        soundEnabled={appState.soundEnabled}
        onAdjust={handleAdjustTimer}
        onStop={handleStopTimer}
      />

      <nav className="bottom-nav" aria-label="Навигация">
        {NAV_TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id
          return (
            <button
              key={id}
              type="button"
              className={`nav-item ${isActive ? "active" : ""}`}
              aria-current={isActive ? "page" : undefined}
              onClick={() => handleSelectTab(id)}
            >
              <span className="nav-ico" aria-hidden="true">
                <Icon size={20} />
                {id === "stepper" && activeStepper?.status === "running" && (
                  <span className="nav-live-dot" />
                )}
              </span>
              <span className="nav-lbl">{label}</span>
            </button>
          )
        })}
      </nav>

      <SettingsModal
        open={settingsOpen}
        appState={appState}
        isOnline={isOnline}
        swStatus={swStatus}
        onClose={() => setSettingsOpen(false)}
        onSwitchProfile={handleSwitchProfile}
        onToggleTheme={handleToggleTheme}
        onSetAccentPreset={handleSetAccentPreset}
        onSetBeginnerMode={handleSetBeginnerMode}
        onSetSoundEnabled={handleSetSoundEnabled}
        onUpdateStepperGoal={handleUpdateStepperGoal}
        onWarmCache={handleWarmCache}
        onImportState={handleImportState}
        onToast={showToast}
      />

      <div className={`toast ${toastMsg ? "show" : ""}`} role="status" aria-live="polite">
        {toastMsg ?? ""}
      </div>
    </div>
  )
}
