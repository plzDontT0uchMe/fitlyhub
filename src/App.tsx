import { useCallback, useEffect, useRef, useState } from "react"
import {
  RestTimerBar,
  unlockTimerAudio,
  type RestTimerState,
} from "./components/RestTimerBar"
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
import { GuidePage } from "./pages/GuidePage"
import { MeasurementsPage } from "./pages/MeasurementsPage"
import { StepperPage } from "./pages/StepperPage"
import { WorkoutPage } from "./pages/WorkoutPage"
import {
  requestSwCacheStatus,
  requestWarmSwImages,
  subscribeSwStatus,
} from "./sw-client"
import type {
  AppState,
  ProfileId,
  ProfileState,
  SwCacheStatus,
  TabId,
} from "./types/models"

export function App() {
  const [appState, setAppState] = useState<AppState>(() =>
    createDefaultAppState(getHashProfile() ?? "dima"),
  )
  const [hydrated, setHydrated] = useState(false)
  const [activeTab, setActiveTab] = useState<TabId>("workouts")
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

  // Apply theme, profile attribute, and meta tags
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", appState.theme)
    document.documentElement.setAttribute("data-profile", appState.activeProfile)
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute("content", appState.theme === "dark" ? "#0d1017" : "#f4f6fb")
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
  }, [appState.theme, appState.activeProfile])

  // Sync URL hash changes (#dima, #me -> dima, #zhenya)
  useEffect(() => {
    const onHashChange = () => {
      const target = getHashProfile()
      if (!target) return
      setAppState((prev) =>
        prev.activeProfile === target ? prev : { ...prev, activeProfile: target },
      )
    }
    window.addEventListener("hashchange", onHashChange)
    return () => window.removeEventListener("hashchange", onHashChange)
  }, [])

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
    showToast("Обновляем офлайн-кэш фото...")
  }

  const handleImportState = (nextState: AppState) => {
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
          <div className="loading-spinner" aria-hidden="true" />
          <span>Загрузка...</span>
        </div>
      </div>
    )
  }

  const m = profileState.measurements

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-row">
          <div className="brand">
            <div className="brand-title">
              <span aria-hidden="true">⚡</span>
              <span>FitlyHub</span>
              <span className="brand-sep" aria-hidden="true">·</span>
              <span className="brand-name">{profileCfg.displayName}</span>
            </div>
            <div className="brand-sub">
              {profileCfg.title} · {m.weight} → {profileCfg.goalWeightLabel}
            </div>
          </div>

          <div className="topbar-actions">
            <span
              className={`status-pill ${isOnline ? "online" : "offline"}`}
              title={
                isOnline
                  ? `Онлайн · кэш фото: ${swStatus.cached}/${swStatus.total}`
                  : "Офлайн-режим активен"
              }
            >
              <span className="status-dot" />
              {isOnline ? (swStatus.ready ? "Офлайн ✓" : "Онлайн") : "Офлайн"}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={handleToggleTheme}
              title="Сменить тему"
              aria-label="Сменить тему"
            >
              {appState.theme === "dark" ? "☀️" : "🌙"}
            </button>
          </div>
        </div>

        <div className="profile-switch" role="tablist" aria-label="Выбор профиля">
          <button
            type="button"
            role="tab"
            aria-selected={profileId === "dima"}
            className={`prof-btn ${profileId === "dima" ? "active" : ""}`}
            onClick={() => handleSwitchProfile("dima")}
          >
            👤 Дима <small>{PROFILES.dima.shortGoal}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={profileId === "zhenya"}
            className={`prof-btn ${profileId === "zhenya" ? "active" : ""}`}
            onClick={() => handleSwitchProfile("zhenya")}
          >
            👩 Женя <small>{PROFILES.zhenya.shortGoal}</small>
          </button>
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
            <span>
              🪜 Степпер:{" "}
              <strong>
                {formatStepperClock(getStepperElapsedSec(activeStepper, stepperBarTick))}
              </strong>{" "}
              ({activeStepper.status === "running" ? "идёт" : "пауза"})
            </span>
          </span>
          <span className="stepper-live-cta">Вернуться →</span>
        </button>
      )}

      <main>
        {activeTab === "workouts" && (
          <WorkoutPage
            profileCfg={profileCfg}
            profileState={profileState}
            targetWorkoutDate={targetWorkoutDate}
            onClearTargetWorkoutDate={() => setTargetWorkoutDate(null)}
            onOpenStepper={() => handleSelectTab("stepper")}
            onUpdateProfile={handleUpdateActiveProfile}
            onStartTimer={handleStartTimer}
            onToast={showToast}
          />
        )}

        {activeTab === "stepper" && (
          <StepperPage
            profileCfg={profileCfg}
            profileState={profileState}
            onUpdateProfile={handleUpdateActiveProfile}
            onToast={showToast}
          />
        )}

        {activeTab === "calendar" && (
          <CalendarPage
            profileCfg={profileCfg}
            profileState={profileState}
            onLogWorkoutForDate={handleLogWorkoutForDate}
            onUpdateProfile={handleUpdateActiveProfile}
            onToast={showToast}
          />
        )}

        {activeTab === "body" && (
          <MeasurementsPage
            profileCfg={profileCfg}
            profileState={profileState}
            onUpdateProfile={handleUpdateActiveProfile}
            onToast={showToast}
          />
        )}

        {activeTab === "coach" && (
          <AiCoachPage
            profileCfg={profileCfg}
            profileState={profileState}
            onUpdateProfile={handleUpdateActiveProfile}
            onToast={showToast}
          />
        )}

        {activeTab === "guide" && (
          <GuidePage
            appState={appState}
            profileCfg={profileCfg}
            profileState={profileState}
            isOnline={isOnline}
            swStatus={swStatus}
            onWarmCache={handleWarmCache}
            onImportState={handleImportState}
            onToast={showToast}
          />
        )}
      </main>

      <RestTimerBar
        timer={restTimer}
        onAdjust={handleAdjustTimer}
        onStop={handleStopTimer}
      />

      <nav className="bottom-nav" aria-label="Навигация">
        {(
          [
            ["workouts", "🏋️", "Зал"],
            ["stepper", "🪜", "Степпер"],
            ["calendar", "📅", "Календ."],
            ["body", "📊", "Замеры"],
            ["coach", "🤖", "ИИ-Коуч"],
            ["guide", "📖", "Гид"],
          ] as Array<[TabId, string, string]>
        ).map(([tab, icon, label]) => (
          <button
            key={tab}
            type="button"
            className={`nav-item ${activeTab === tab ? "active" : ""}`}
            aria-current={activeTab === tab ? "page" : undefined}
            onClick={() => handleSelectTab(tab)}
          >
            <span className="nav-ico" aria-hidden="true">
              {icon}
              {tab === "stepper" && activeStepper?.status === "running" && (
                <span className="nav-live-dot" />
              )}
            </span>
            <span className="nav-lbl">{label}</span>
          </button>
        ))}
      </nav>

      <div className={`toast ${toastMsg ? "show" : ""}`} role="status" aria-live="polite">
        {toastMsg ?? ""}
      </div>
    </div>
  )
}
