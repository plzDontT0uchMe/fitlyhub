import { useEffect, useRef } from "react"
import { PROFILES } from "../data/profiles"
import { downloadBackupFile, parseBackupJson } from "../db/backup"
import type {
  AccentPreset,
  AppState,
  ProfileId,
  SwCacheStatus,
} from "../types/models"
import {
  IconCheck,
  IconClose,
  IconDownload,
  IconDumbbell,
  IconLayers,
  IconMoon,
  IconRefresh,
  IconShare,
  IconShield,
  IconSliders,
  IconSun,
  IconUpload,
  IconUser,
  IconVolume,
  IconVolumeOff,
  IconWifiOff,
} from "./Icons"

export interface SettingsModalProps {
  open: boolean
  appState: AppState
  isOnline: boolean
  swStatus: SwCacheStatus
  onClose: () => void
  onSwitchProfile: (nextId: ProfileId) => void
  onToggleTheme: () => void
  onSetAccentPreset: (preset: AccentPreset) => void
  onSetBeginnerMode: (enabled: boolean) => void
  onSetSoundEnabled: (enabled: boolean) => void
  onUpdateStepperGoal: (goalMin: number) => void
  onWarmCache: () => void
  onImportState: (nextState: AppState) => void
  onToast: (message: string) => void
}

const PROFILE_ORDER: ProfileId[] = ["dima", "zhenya"]
const STEPPER_GOAL_PRESETS = [30, 45, 60, 90]

const ACCENT_OPTIONS: Array<{
  id: AccentPreset
  label: string
  swatch: string
}> = [
  { id: "auto", label: "Авто", swatch: "linear-gradient(135deg, #3B82F6 0%, #E85D88 100%)" },
  { id: "cobalt", label: "Кобальт", swatch: "linear-gradient(135deg, #3B82F6 0%, #06B6D4 100%)" },
  { id: "coral", label: "Коралл", swatch: "linear-gradient(135deg, #E85D88 0%, #F97316 100%)" },
  { id: "emerald", label: "Изумруд", swatch: "linear-gradient(135deg, #10B981 0%, #06B6D4 100%)" },
  { id: "amber", label: "Янтарь", swatch: "linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)" },
]

export function SettingsModal(props: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!props.open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") props.onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener("keydown", onKey)
    }
  }, [props.open, props.onClose])

  if (!props.open) return null

  const activeProfile = props.appState.activeProfile
  const activeProfileState = props.appState.profiles[activeProfile]
  const cachePct =
    props.swStatus.total > 0
      ? Math.min(100, Math.round((props.swStatus.cached / props.swStatus.total) * 100))
      : 0

  const handleExport = () => {
    const filename = downloadBackupFile(props.appState)
    props.onToast(`Бэкап сохранён: ${filename}`)
  }

  const handleFileChange = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : ""
      const res = parseBackupJson(text)
      if (!res.ok) {
        props.onToast(res.error)
        return
      }
      props.onImportState(res.state)
      props.onToast("Бэкап обоих профилей восстановлен")
    }
    reader.readAsText(file)
    ev.target.value = ""
  }

  return (
    <div
      className="modal-backdrop open"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) props.onClose()
      }}
    >
      <div
        className="sheet settings-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Настройки и профиль"
      >
        <div className="sheet-head">
          <div>
            <div className="sheet-title">Настройки и профиль</div>
            <div className="sheet-sub">Оформление, режим тренировок и офлайн-данные</div>
          </div>
          <button
            type="button"
            className="close-btn"
            onClick={props.onClose}
            aria-label="Закрыть настройки"
          >
            <IconClose size={17} />
          </button>
        </div>

        {/* 1. Profile */}
        <section className="settings-section">
          <div className="settings-section-title">
            <IconUser size={14} />
            <span>Профиль</span>
          </div>
          <div className="profile-cards-grid">
            {PROFILE_ORDER.map((id) => {
              const cfg = PROFILES[id]
              const ps = props.appState.profiles[id]
              const isActive = id === activeProfile
              return (
                <button
                  key={id}
                  type="button"
                  className={`profile-card ${isActive ? "active" : ""}`}
                  aria-pressed={isActive}
                  onClick={() => props.onSwitchProfile(id)}
                >
                  <div className="profile-card-top">
                    <img
                      src={`./art/avatar-${id}.webp`}
                      alt=""
                      className="profile-avatar"
                    />
                    {isActive && (
                      <span className="profile-active-pill">
                        <IconCheck size={11} />
                        <span>Активен</span>
                      </span>
                    )}
                  </div>
                  <div className="profile-card-name">{cfg.displayName}</div>
                  <div className="profile-card-title">{cfg.title}</div>
                  <div className="profile-card-goal">
                    {ps.measurements.weight} → {cfg.goalWeightLabel}
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* 2. Appearance */}
        <section className="settings-section">
          <div className="settings-section-title">
            <IconSliders size={14} />
            <span>Оформление</span>
          </div>

          <div className="seg-tabs" role="tablist" aria-label="Тема оформления">
            <button
              type="button"
              role="tab"
              aria-selected={props.appState.theme === "dark"}
              className={`seg-tab ${props.appState.theme === "dark" ? "active" : ""}`}
              onClick={() => {
                if (props.appState.theme !== "dark") props.onToggleTheme()
              }}
            >
              <IconMoon size={15} />
              <span>Тёмная</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={props.appState.theme === "light"}
              className={`seg-tab ${props.appState.theme === "light" ? "active" : ""}`}
              onClick={() => {
                if (props.appState.theme !== "light") props.onToggleTheme()
              }}
            >
              <IconSun size={15} />
              <span>Светлая</span>
            </button>
          </div>

          <div className="accent-swatches" role="radiogroup" aria-label="Акцентный цвет">
            {ACCENT_OPTIONS.map((opt) => {
              const selected = props.appState.accentPreset === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`accent-swatch ${selected ? "active" : ""}`}
                  onClick={() => props.onSetAccentPreset(opt.id)}
                >
                  <span
                    className="accent-swatch-dot"
                    style={{ background: opt.swatch }}
                    aria-hidden="true"
                  >
                    {selected && <IconCheck size={11} />}
                  </span>
                  <span className="accent-swatch-label">{opt.label}</span>
                </button>
              )
            })}
          </div>
        </section>

        {/* 3. Workouts & Sound */}
        <section className="settings-section">
          <div className="settings-section-title">
            <IconDumbbell size={14} />
            <span>Тренировки и звук</span>
          </div>

          <div className="settings-toggles">
            <div className="toggle-row">
              <div className="toggle-copy">
                <div className="toggle-label">Режим новичка</div>
                <div className="toggle-sub">
                  Подсказки, расшифровка RIR и приоритет простых упражнений
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={props.appState.beginnerMode}
                aria-label="Режим новичка"
                className={`toggle-switch ${props.appState.beginnerMode ? "on" : ""}`}
                onClick={() => props.onSetBeginnerMode(!props.appState.beginnerMode)}
              >
                <span className="toggle-knob" />
              </button>
            </div>

            <div className="toggle-row">
              <div className="toggle-copy">
                <div className="toggle-label">
                  {props.appState.soundEnabled ? (
                    <IconVolume size={15} />
                  ) : (
                    <IconVolumeOff size={15} />
                  )}
                  <span>Звуки таймеров</span>
                </div>
                <div className="toggle-sub">
                  Сигналы окончания отдыха и отметок степпера
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={props.appState.soundEnabled}
                aria-label="Звуки таймеров"
                className={`toggle-switch ${props.appState.soundEnabled ? "on" : ""}`}
                onClick={() => props.onSetSoundEnabled(!props.appState.soundEnabled)}
              >
                <span className="toggle-knob" />
              </button>
            </div>
          </div>

          <div className="settings-goal-block">
            <div className="settings-goal-head">
              <span>Цель степпера в день</span>
              <strong>{activeProfileState.stepperGoalMin} мин</strong>
            </div>
            <div className="stepper-goal-pills">
              {STEPPER_GOAL_PRESETS.map((goal) => (
                <button
                  key={goal}
                  type="button"
                  className={`stepper-goal-pill ${activeProfileState.stepperGoalMin === goal ? "active" : ""}`}
                  onClick={() => props.onUpdateStepperGoal(goal)}
                >
                  {goal} мин
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Offline & Animation Cache */}
        <section className="settings-section">
          <div className="settings-section-head">
            <div className="settings-section-title">
              <IconShield size={14} />
              <span>Офлайн-режим и кэш анимаций</span>
            </div>
            <span className={`pill ${props.isOnline ? "pill-ok" : "pill-warn"}`}>
              {!props.isOnline && <IconWifiOff size={11} />}
              <span>{props.isOnline ? "Онлайн" : "Офлайн"}</span>
            </span>
          </div>

          <div className="cache-meter">
            <div className="m-bar-head">
              <span className="m-bar-name">Анимации упражнений в кэше</span>
              <span className="m-nums">
                {props.swStatus.total > 0 ? (
                  <>
                    <strong>{props.swStatus.cached}</strong> / {props.swStatus.total} ({cachePct}%)
                  </>
                ) : (
                  "Ожидание Service Worker..."
                )}
              </span>
            </div>
            <div className="track">
              <div className="fill-cur hi" style={{ width: `${cachePct}%` }} />
            </div>
          </div>

          <button
            type="button"
            className="btn-secondary settings-action-btn"
            disabled={props.swStatus.warming}
            onClick={props.onWarmCache}
          >
            <IconRefresh size={15} className={props.swStatus.warming ? "spin" : undefined} />
            <span>
              {props.swStatus.warming ? "Обновляем кэш анимаций..." : "Обновить офлайн-кэш"}
            </span>
          </button>
        </section>

        {/* 5. Backup & iPhone */}
        <section className="settings-section">
          <div className="settings-section-title">
            <IconLayers size={14} />
            <span>Резервная копия и iPhone</span>
          </div>

          <div className="day-footer-actions settings-backup-actions">
            <button type="button" className="btn-secondary settings-action-btn" onClick={handleExport}>
              <IconDownload size={15} />
              <span>Экспорт JSON</span>
            </button>
            <button
              type="button"
              className="btn-secondary settings-action-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <IconUpload size={15} />
              <span>Импорт JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: "none" }}
              onChange={handleFileChange}
            />
          </div>

          <div className="settings-link-card">
            <div className="settings-link-icon" aria-hidden="true">
              <IconShare size={16} />
            </div>
            <div className="settings-link-copy">
              <div>
                <strong>На iPhone (Safari):</strong> нажмите «Поделиться → На экран „Домой“» для
                полноэкранного офлайн-режима.
              </div>
              <div className="settings-link-urls">
                Прямые ссылки на профили: <code>#dima</code> и <code>#zhenya</code>.
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
