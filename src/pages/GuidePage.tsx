import { useRef } from "react"
import { GUIDE_CONTENT } from "../data/guide-content"
import { downloadBackupFile, parseBackupJson } from "../db/backup"
import { calculateNutrition } from "../domain/body-metrics"
import type {
  AppState,
  ProfileConfig,
  ProfileState,
  SwCacheStatus,
} from "../types/models"

interface GuidePageProps {
  appState: AppState
  profileCfg: ProfileConfig
  profileState: ProfileState
  isOnline: boolean
  swStatus: SwCacheStatus
  onWarmCache: () => void
  onImportState: (nextState: AppState) => void
  onToast: (message: string) => void
}

export function GuidePage(props: GuidePageProps) {
  const cfg = props.profileCfg
  const ps = props.profileState
  const content = GUIDE_CONTENT[cfg.id]
  const nutrition = calculateNutrition(cfg.id, ps.measurements, ps.nutritionOverride)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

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

  const cachePct =
    props.swStatus.total > 0
      ? Math.round((props.swStatus.cached / props.swStatus.total) * 100)
      : 0

  return (
    <section className="page active">
      {/* 1. Diagnostics */}
      <div className="card">
        <div className="card-title">{content.diagnostics.title}</div>
        <ul className="info-list">
          {content.diagnostics.bullets.map((b, idx) => (
            <li key={idx}>
              <strong>{b.lead}</strong> {b.text}
            </li>
          ))}
        </ul>
      </div>

      {/* 2. Technique */}
      <div className="card">
        <div className="card-title">{content.technique.title}</div>
        <ul className="info-list">
          {content.technique.bullets.map((b, idx) => (
            <li key={idx}>
              <strong>{b.lead}</strong> {b.text}
            </li>
          ))}
        </ul>
      </div>

      {/* 3. Nutrition */}
      <div className="card">
        <div className="card-title">
          <span>
            {cfg.id === "dima"
              ? "3. Питание и восстановление (объем + рельеф)"
              : "3. Питание для похудения без срывов и вреда для гормонов"}
          </span>
          {nutrition.kcalDelta !== 0 && (
            <span className="pill pill-hi">
              ИИ: {nutrition.kcalDelta > 0 ? "+" : ""}
              {nutrition.kcalDelta} ккал
            </span>
          )}
        </div>
        <div className="card-sub">{nutrition.subText}</div>

        <div className="macro-grid">
          <div className="macro-box">
            <div className="macro-k">Калории</div>
            <div className="macro-v">{nutrition.targetKcal}</div>
            <div className="macro-s">{nutrition.kcalHint}</div>
          </div>
          <div className="macro-box">
            <div className="macro-k">Белок</div>
            <div className="macro-v">{nutrition.proteinG} г</div>
            <div className="macro-s">{nutrition.proteinHint}</div>
          </div>
          <div className="macro-box">
            <div className="macro-k">Жиры</div>
            <div className="macro-v">{nutrition.fatG} г</div>
            <div className="macro-s">{nutrition.fatHint}</div>
          </div>
          <div className="macro-box">
            <div className="macro-k">Углеводы</div>
            <div className="macro-v">{nutrition.carbsG} г</div>
            <div className="macro-s">{nutrition.carbsHint}</div>
          </div>
        </div>

        {nutrition.coachTip && (
          <div className="coach-note-banner" style={{ marginBottom: 10 }}>
            <strong>Совет ИИ-тренера по питанию:</strong> {nutrition.coachTip}
          </div>
        )}

        <ul className="info-list">
          {content.nutritionNotes.map((b, idx) => (
            <li key={idx}>
              <strong>{b.lead}</strong> {b.text}
            </li>
          ))}
        </ul>
      </div>

      {/* 4. Weight Standards */}
      <div className="card">
        <div className="card-title">{content.standardsTitle}</div>
        {content.standardsSub && <div className="card-sub">{content.standardsSub}</div>}
        <table className="std-table">
          <thead>
            <tr>
              <th>Упражнение</th>
              <th>Старт</th>
              <th>{content.standardsTargetHeader}</th>
            </tr>
          </thead>
          <tbody>
            {content.standards.map((row) => (
              <tr key={row.exercise}>
                <td>{row.exercise}</td>
                <td>{row.start}</td>
                <td>{row.target}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 5. Offline Mode & Photo Cache */}
      <div className="card">
        <div className="card-title">
          <span>5. Офлайн-режим и кэш фото</span>
          <span className={`pill ${props.isOnline ? "pill-ok" : "pill-warn"}`}>
            {props.isOnline ? "Онлайн" : "Офлайн"}
          </span>
        </div>
        <div className="card-sub">
          Приложение работает в зале без интернета. Все фото упражнений кэшируются в памяти
          телефона один раз.
        </div>

        <div className="cache-meter">
          <div className="m-bar-head">
            <span className="m-bar-name">Фото упражнений в кэше</span>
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

        <div className="day-footer-actions" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="btn-secondary"
            disabled={props.swStatus.warming}
            onClick={props.onWarmCache}
          >
            {props.swStatus.warming ? "⏳ Загрузка фото..." : "↻ Обновить офлайн-кэш"}
          </button>
        </div>
      </div>

      {/* 6. Install on iPhone & Backup */}
      <div className="card">
        <div className="card-title">6. Установка на iPhone и резервная копия</div>
        <ul className="info-list">
          <li>
            <strong>На iPhone (Safari):</strong> откройте сайт, нажмите{" "}
            <strong>«Поделиться → На экран „Домой“»</strong> — появится отдельная иконка
            приложения с полноэкранным режимом и офлайн-доступом в зале.
          </li>
          <li>
            <strong>Прямые ссылки на профиль:</strong> для Димы используйте{" "}
            <code>.../#dima</code>, для Жени — <code>.../#zhenya</code>. Профили полностью
            независимы.
          </li>
          <li>
            <strong>Бэкап данных:</strong> периодически сохраняйте JSON-файл — в нём лежат оба
            профиля, вся история тренировок, календарь, замеры, свои упражнения и патчи ИИ.
          </li>
        </ul>
        <div className="day-footer-actions">
          <button type="button" className="btn-secondary" onClick={handleExport}>
            ⬇ Скачать бэкап (оба профиля)
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            ⬆ Загрузить бэкап
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: "none" }}
            onChange={handleFileChange}
          />
        </div>
      </div>
    </section>
  )
}
