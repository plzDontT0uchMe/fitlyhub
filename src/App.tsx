import { useCallback, useEffect, useRef, useState } from "react"
import { RestTimerBar, type RestTimerState } from "./components/RestTimerBar"
import { PROFILES } from "./data/profiles"
import {
  createDefaultAppState,
  getHashProfile,
  loadAppState,
  saveAppState,
} from "./db/storage"
import { AiCoachPage } from "./pages/AiCoachPage"
import { CalendarPage } from "./pages/CalendarPage"
import { GuidePage } from "./pages/GuidePage"
import { MeasurementsPage } from "./pages/MeasurementsPage"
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

function ageSuffix(age: number): string {
  const mod10 = age % 10
  const mod100 = age % 100
  if (mod10 === 1 && mod100 !== 11) return "год"
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "года"
  return "лет"
}

export function App() {
  const [appState, setAppState] = useState<AppState>(() =>
    createDefaultAppState(getHashProfile() ?? "dima"),
  )
  const [hydrated, setHydrated] = useState(false)
  const [activeTab, setActiveTab] = useState<TabId>("workouts")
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

  // Apply theme, profile attribute, and theme-color meta tag
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", appState.theme)
    document.documentElement.setAttribute("data-profile", appState.activeProfile)
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute("content", appState.theme === "dark" ? "#0d1017" : "#f4f6fb")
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

  const handleSwitchProfile = (nextId: ProfileId) => {
    if (nextId === profileId) return
    setRestTimer(null)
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
    setAppState(nextState)
  }

  const handleSelectTab = (tab: TabId) => {
    setActiveTab(tab)
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
  }

  const m = profileState.measurements

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-row">
          <div className="brand">
            <div className="brand-title">
              <span>{profileId === "dima" ? "🏋️" : "✨"}</span>
              <span>{profileCfg.title}</span>
            </div>
            <div className="brand-sub">
              {m.weight} → {profileCfg.goalWeightLabel} · {m.height} см · {m.age}{" "}
              {ageSuffix(m.age)}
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

      <main>
        {activeTab === "workouts" && (
          <WorkoutPage
            profileCfg={profileCfg}
            profileState={profileState}
            onUpdateProfile={handleUpdateActiveProfile}
            onStartTimer={handleStartTimer}
            onToast={showToast}
          />
        )}

        {activeTab === "calendar" && (
          <CalendarPage
            profileCfg={profileCfg}
            profileState={profileState}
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
            ["workouts", "🏋️", "Тренировки"],
            ["calendar", "📅", "Календарь"],
            ["body", "📊", "Замеры"],
            ["coach", "🤖", "ИИ-Тренер"],
            ["guide", "📖", "Инфо"],
          ] as Array<[TabId, string, string]>
        ).map(([tab, icon, label]) => (
          <button
            key={tab}
            type="button"
            className={`nav-item ${activeTab === tab ? "active" : ""}`}
            onClick={() => handleSelectTab(tab)}
          >
            <span className="nav-ico" aria-hidden="true">
              {icon}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className={`toast ${toastMsg ? "show" : ""}`} role="status" aria-live="polite">
        {toastMsg ?? ""}
      </div>
    </div>
  )
}
