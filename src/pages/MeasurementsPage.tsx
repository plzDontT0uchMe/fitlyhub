import { useEffect, useMemo, useState } from "react"
import {
  IconChart,
  IconClose,
  IconRuler,
  IconTrophy,
} from "../components/Icons"
import { TrendChartSvg } from "../components/TrendChartSvg"
import { DEFAULT_BASELINE_DATE, todayIsoDate } from "../db/storage"
import {
  calculateDimaMetrics,
  calculateZhenyaMetrics,
  getMeasurementTarget,
} from "../domain/body-metrics"
import {
  collectExerciseTrendSeries,
  collectStrengthSummary,
} from "../domain/workout-helpers"
import type {
  MeasureMode,
  MeasurementEntry,
  MeasurementKey,
  MeasurementValues,
  ProfileConfig,
  ProfileState,
} from "../types/models"

interface MeasurementsPageProps {
  profileCfg: ProfileConfig
  profileState: ProfileState
  onUpdateProfile: (updater: (prev: ProfileState) => ProfileState) => void
  onToast: (message: string) => void
}

type ProgressSubTab = "body" | "strength"
type StrengthMetricMode = "e1rm" | "weight"

const CHART_METRICS: Array<{ key: MeasurementKey; label: string; unit: string }> = [
  { key: "weight", label: "Вес", unit: "кг" },
  { key: "waist", label: "Талия", unit: "см" },
  { key: "sides", label: "Бока", unit: "см" },
  { key: "chest", label: "Грудь", unit: "см" },
  { key: "shoulders", label: "Плечи", unit: "см" },
  { key: "glutes", label: "Ягодицы", unit: "см" },
  { key: "biceps", label: "Бицепс", unit: "см" },
  { key: "thigh", label: "Бедро", unit: "см" },
  { key: "forearm", label: "Предплечье", unit: "см" },
  { key: "calf", label: "Голень", unit: "см" },
]

export function MeasurementsPage(props: MeasurementsPageProps) {
  const cfg = props.profileCfg
  const ps = props.profileState
  const isDima = cfg.id === "dima"

  const [subTab, setSubTab] = useState<ProgressSubTab>("body")
  const [selectedMetric, setSelectedMetric] = useState<MeasurementKey>("weight")
  const [entryDate, setEntryDate] = useState(todayIsoDate())
  const [entryNote, setEntryNote] = useState("")
  const [formValues, setFormValues] = useState<Record<string, string>>({})
  const [confirmReset, setConfirmReset] = useState(false)

  // Strength & PR analytics state
  const [selectedExId, setSelectedExId] = useState("")
  const [strengthMetric, setStrengthMetric] = useState<StrengthMetricMode>("e1rm")

  useEffect(() => {
    const next: Record<string, string> = {}
    for (const [k, v] of Object.entries(ps.measurements)) {
      next[k] = String(v)
    }
    setFormValues(next)
  }, [cfg.id, ps.measurements])

  const metrics = useMemo(
    () =>
      isDima
        ? calculateDimaMetrics(ps.measurements, ps.measureMode)
        : calculateZhenyaMetrics(ps.measurements, ps.measureMode),
    [isDima, ps.measurements, ps.measureMode],
  )

  const sortedHistory = useMemo(
    () => [...ps.measurementsHistory].sort((a, b) => a.date.localeCompare(b.date)),
    [ps.measurementsHistory],
  )

  const baselineEntry = useMemo(
    () => sortedHistory.find((e) => e.isBaseline) ?? sortedHistory[0],
    [sortedHistory],
  )

  const activeMetricMeta =
    CHART_METRICS.find((m) => m.key === selectedMetric) ?? CHART_METRICS[0]

  const chartPoints = useMemo(
    () =>
      sortedHistory.map((entry) => ({
        date: entry.date,
        value: entry.values[selectedMetric],
      })),
    [sortedHistory, selectedMetric],
  )

  const chartTarget = getMeasurementTarget(
    cfg.id,
    ps.measurements,
    ps.measureMode,
    selectedMetric,
  )

  const strengthSummary = useMemo(
    () => collectStrengthSummary(ps.workoutLogs),
    [ps.workoutLogs],
  )

  const activeExId = useMemo(() => {
    if (
      selectedExId &&
      strengthSummary.records.some((r) => r.exerciseId === selectedExId)
    ) {
      return selectedExId
    }
    return strengthSummary.records[0]?.exerciseId ?? ""
  }, [selectedExId, strengthSummary.records])

  const activeRecord = useMemo(
    () =>
      strengthSummary.records.find((r) => r.exerciseId === activeExId) ?? null,
    [strengthSummary.records, activeExId],
  )

  const exerciseTrend = useMemo(
    () =>
      activeExId
        ? collectExerciseTrendSeries(ps.workoutLogs, activeExId)
        : { weightPoints: [], e1rmPoints: [], unit: "кг" },
    [ps.workoutLogs, activeExId],
  )

  const strengthPoints =
    strengthMetric === "e1rm"
      ? exerciseTrend.e1rmPoints
      : exerciseTrend.weightPoints

  const setMeasureMode = (mode: MeasureMode) => {
    props.onUpdateProfile((prev) => ({
      ...prev,
      measureMode: mode,
    }))
  }

  const handleSaveEntry = () => {
    const parsed: MeasurementValues = { ...ps.measurements }
    const keys: MeasurementKey[] = [
      "weight",
      "chest",
      "shoulders",
      "waist",
      "sides",
      "glutes",
      "biceps",
      "forearm",
      "thigh",
      "calf",
      "neck",
      "wrist",
    ]
    for (const key of keys) {
      const val = parseFloat(String(formValues[key] ?? "").replace(",", "."))
      if (Number.isFinite(val) && val > 0) {
        parsed[key] = Math.round(val * 10) / 10
      }
    }

    const date = entryDate || todayIsoDate()
    const newEntry: MeasurementEntry = {
      id: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      profileId: cfg.id,
      date,
      note: entryNote.trim() || undefined,
      values: parsed,
    }

    props.onUpdateProfile((prev) => {
      const filtered = prev.measurementsHistory.filter(
        (item) => !(item.date === date && !item.isBaseline),
      )
      const merged = [...filtered, newEntry].sort((a, b) => a.date.localeCompare(b.date))
      const latest = merged[merged.length - 1]
      return {
        ...prev,
        measurements: latest ? { ...latest.values } : parsed,
        measurementsHistory: merged,
      }
    })

    setEntryNote("")
    props.onToast(`Замер за ${date} сохранён`)
  }

  const handleResetDefaults = () => {
    const def = { ...cfg.defaultMeasurements }
    props.onUpdateProfile((prev) => ({
      ...prev,
      measurements: def,
      measurementsHistory: [
        {
          id: `baseline_${cfg.id}`,
          profileId: cfg.id,
          date: DEFAULT_BASELINE_DATE,
          isBaseline: true,
          note: "Исходные замеры",
          values: def,
        },
      ],
    }))
    setConfirmReset(false)
    props.onToast("Возвращены исходные замеры")
  }

  const handleDeleteEntry = (entryId: string) => {
    const target = ps.measurementsHistory.find((e) => e.id === entryId)
    if (target?.isBaseline) {
      props.onToast("Исходные замеры нельзя удалить")
      return
    }
    if (ps.measurementsHistory.length <= 1) {
      props.onToast("Нельзя удалить единственную запись замеров")
      return
    }
    props.onUpdateProfile((prev) => {
      const nextHist = prev.measurementsHistory
        .filter((e) => e.id !== entryId)
        .sort((a, b) => a.date.localeCompare(b.date))
      const latest = nextHist[nextHist.length - 1]
      return {
        ...prev,
        measurementsHistory: nextHist,
        measurements: latest ? { ...latest.values } : prev.measurements,
      }
    })
    props.onToast("Запись замера удалена")
  }

  const fields: Array<[MeasurementKey, string]> = [
    ["weight", "Вес (кг)"],
    ["chest", "Грудь (см)"],
    ["shoulders", "Плечи (см)"],
    ["waist", "Талия (см)"],
    ["sides", isDima ? "Бока (см)" : "Бока ниже пупка (см)"],
    ["glutes", "Ягодицы (см)"],
    ["biceps", "Бицепс (см)"],
    ["forearm", "Предплечье (см)"],
    ["thigh", "Бедро (см)"],
    ["calf", "Голень (см)"],
    ["neck", "Шея (см)"],
    ["wrist", "Запястье (см)"],
  ]

  const formattedTonnage =
    strengthSummary.totalTonnageKg >= 1000
      ? `${(strengthSummary.totalTonnageKg / 1000).toFixed(1)} т`
      : `${Math.round(strengthSummary.totalTonnageKg)} кг`

  return (
    <section className="page active">
      {/* Progress Hero Banner */}
      <div className="page-hero">
        <img
          src="./art/hero-progress.webp"
          alt=""
          className="page-hero-bg"
          aria-hidden="true"
        />
        <div className="page-hero-scrim" aria-hidden="true" />
        <div className="page-hero-content">
          <div className="page-hero-kicker">
            <IconChart size={13} />
            <span>Аналитика прогресса</span>
          </div>
          <div className="page-hero-title">Тело и сила</div>
          <div className="page-hero-sub">
            {cfg.displayName} · {ps.measurements.weight} кг → {cfg.goalWeightLabel}
          </div>
        </div>
      </div>

      {/* 2-Way Segmented Switcher */}
      <div className="seg-tabs" role="tablist" aria-label="Раздел прогресса">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "body"}
          className={`seg-tab ${subTab === "body" ? "active" : ""}`}
          onClick={() => setSubTab("body")}
        >
          <IconRuler size={15} />
          <span>Тело и замеры</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "strength"}
          className={`seg-tab ${subTab === "strength" ? "active" : ""}`}
          onClick={() => setSubTab("strength")}
        >
          <IconTrophy size={15} />
          <span>Сила и рекорды</span>
        </button>
      </div>

      {subTab === "body" && (
        <>
          {/* KPI cards */}
          <div className="kpi-grid">
            {metrics.kpis.map((kpi) => (
              <div key={kpi.label} className="kpi-card">
                <div className="kpi-k">{kpi.label}</div>
                <div className="kpi-v">{kpi.value}</div>
                <div className="kpi-s">
                  {kpi.subLabel} <strong>{kpi.subHighlight}</strong>
                </div>
              </div>
            ))}
          </div>

          {/* Comparison Bars */}
          <div className="card">
            <div className="card-title">
              <span>
                {isDima
                  ? "Модель показателей: сейчас vs цель"
                  : "Женя: сейчас vs стройная цель"}
              </span>
              <div className="level-group">
                <button
                  type="button"
                  className={`level-btn ${ps.measureMode === "stage1" ? "active" : ""}`}
                  onClick={() => setMeasureMode("stage1")}
                >
                  {cfg.modeLabels[0]}
                </button>
                <button
                  type="button"
                  className={`level-btn ${ps.measureMode === "ideal" ? "active" : ""}`}
                  onClick={() => setMeasureMode("ideal")}
                >
                  {cfg.modeLabels[1]}
                </button>
              </div>
            </div>
            <div className="card-sub">{metrics.subtitle}</div>

            <div>
              {metrics.rows.map((row) => {
                const diffStr =
                  row.diff > 0 ? `+${row.diff}` : row.diff < 0 ? `${row.diff}` : "0"
                const diffCls = row.isTrim
                  ? "d-pos"
                  : row.diff > 0
                    ? "d-pos"
                    : row.diff < 0
                      ? "d-neg"
                      : ""
                const curPct = Math.min(100, (row.cur / row.max) * 100)
                const tgtPct = Math.min(100, (row.target / row.max) * 100)
                const pillCls =
                  row.cls === "hi"
                    ? "pill-hi"
                    : row.cls === "warn"
                      ? "pill-warn"
                      : row.cls === "ok"
                        ? "pill-ok"
                        : "pill-muted"

                const baseVal = baselineEntry ? baselineEntry.values[row.key] : row.cur
                const showBase = baseVal !== row.cur

                return (
                  <div key={row.key} className="m-bar-row">
                    <div className="m-bar-head">
                      <span className="m-bar-name">
                        {row.name} <span className={`pill ${pillCls}`}>{row.tag}</span>
                      </span>
                      <span className="m-nums">
                        {showBase && (
                          <span className="base-num-hint">старт {baseVal} → </span>
                        )}
                        <strong>{row.cur}</strong> → {row.target} см{" "}
                        <span className={diffCls}>({diffStr})</span>
                      </span>
                    </div>
                    <div className="track">
                      {row.isTrim ? (
                        row.cur <= row.target ? (
                          <>
                            <div className="fill-tgt" style={{ width: `${tgtPct}%` }} />
                            <div
                              className="fill-cur trim-achieved"
                              style={{ width: `${curPct}%` }}
                            />
                          </>
                        ) : (
                          <>
                            <div
                              className="fill-cur trim-outer"
                              style={{ width: `${curPct}%` }}
                            />
                            <div
                              className="fill-tgt trim-inner"
                              style={{ width: `${tgtPct}%` }}
                            />
                          </>
                        )
                      ) : (
                        <>
                          <div className="fill-tgt" style={{ width: `${tgtPct}%` }} />
                          <div
                            className={`fill-cur ${row.cls}`}
                            style={{ width: `${curPct}%` }}
                          />
                        </>
                      )}
                      <div className="tick" style={{ left: `calc(${tgtPct}% - 1px)` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Trend Chart */}
          <div className="card">
            <div className="card-title">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <IconChart size={16} />
                <span>Динамика: {activeMetricMeta.label}</span>
              </span>
              <span className="pill pill-muted">{sortedHistory.length} запис.</span>
            </div>
            <div className="metric-pills">
              {CHART_METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  className={`metric-pill ${selectedMetric === m.key ? "active" : ""}`}
                  onClick={() => setSelectedMetric(m.key)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <TrendChartSvg
              points={chartPoints}
              targetValue={chartTarget}
              unit={activeMetricMeta.unit}
              label={activeMetricMeta.label}
            />
          </div>

          {/* New Measurement Entry Form */}
          <div className="card">
            <div className="card-title">
              <span>
                {isDima ? "Записать новые замеры Димы" : "Записать новые замеры Жени"}
              </span>
            </div>
            <div className="card-sub">
              Обновляй цифры раз в 2–4 недели — цели, графики, КБЖУ и ориентиры весов
              пересчитаются автоматически.
            </div>

            <div className="edit-grid">
              <div className="field">
                <label htmlFor="m-date">Дата замера</label>
                <input
                  id="m-date"
                  type="date"
                  value={entryDate}
                  onChange={(ev) => setEntryDate(ev.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="m-note">Комментарий</label>
                <input
                  id="m-note"
                  type="text"
                  placeholder="Утром натощак..."
                  value={entryNote}
                  onChange={(ev) => setEntryNote(ev.target.value)}
                />
              </div>
              {fields.map(([key, label]) => (
                <div key={key} className="field">
                  <label htmlFor={`in-${key}`}>{label}</label>
                  <input
                    id={`in-${key}`}
                    type="number"
                    step="0.1"
                    value={formValues[key] ?? ""}
                    onChange={(ev) =>
                      setFormValues((prev) => ({ ...prev, [key]: ev.target.value }))
                    }
                  />
                </div>
              ))}
            </div>

            <div className="day-footer-actions">
              <button type="button" className="btn-primary" onClick={handleSaveEntry}>
                Сохранить замер
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmReset(true)}
              >
                Вернуть исходные
              </button>
            </div>

            {confirmReset && (
              <div className="confirm-bar">
                <span>Сбросить всю историю замеров к исходным?</span>
                <button
                  type="button"
                  className="btn-danger-solid"
                  onClick={handleResetDefaults}
                >
                  Да, сбросить
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-compact"
                  onClick={() => setConfirmReset(false)}
                >
                  Отмена
                </button>
              </div>
            )}
          </div>

          {/* Chronological History */}
          <div className="card">
            <div className="card-title">История замеров</div>
            <div className="history-measure-list">
              {[...sortedHistory].reverse().map((entry) => (
                <div key={entry.id} className="act-item">
                  <div>
                    <strong>
                      {entry.date} · {entry.values.weight} кг
                    </strong>
                    {entry.isBaseline && (
                      <span className="pill pill-muted" style={{ marginLeft: 6 }}>
                        База
                      </span>
                    )}
                    <div className="act-meta">
                      Талия {entry.values.waist} · Бока {entry.values.sides} · Грудь{" "}
                      {entry.values.chest} · Ягодицы {entry.values.glutes} · Бицепс{" "}
                      {entry.values.biceps} см
                    </div>
                    {entry.note && <div className="act-meta">«{entry.note}»</div>}
                  </div>
                  {sortedHistory.length > 1 && !entry.isBaseline && (
                    <button
                      type="button"
                      className="btn-inline danger"
                      onClick={() => handleDeleteEntry(entry.id)}
                      aria-label="Удалить замер"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <IconClose size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {subTab === "strength" && (
        <>
          {/* 3-Card Strength KPI Strip */}
          <div className="stepper-kpi-grid">
            <div className="kpi-card">
              <div className="kpi-k">Всего тренировок</div>
              <div className="kpi-v">{strengthSummary.totalWorkouts}</div>
              <div className="kpi-s">
                <strong>{strengthSummary.uniqueExercises}</strong> упр. в истории
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-k">Поднятый тоннаж</div>
              <div className="kpi-v">{formattedTonnage}</div>
              <div className="kpi-s">за всё время</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-k">Выполнено подходов</div>
              <div className="kpi-v">{strengthSummary.totalSets}</div>
              <div className="kpi-s">рабочих подх.</div>
            </div>
          </div>

          {/* Hall of Personal Records */}
          <div className="card">
            <div className="trophy-banner">
              <img
                src="./art/badge-trophy.webp"
                alt=""
                className="trophy-art"
                aria-hidden="true"
              />
              <div>
                <div className="card-title" style={{ marginBottom: 2 }}>
                  Зал рекордов (PR)
                </div>
                <div className="card-sub" style={{ marginBottom: 0 }}>
                  {strengthSummary.records.length > 0
                    ? `Отслеживается упражнений: ${strengthSummary.records.length}. Выберите запись для графика роста.`
                    : "Ваши лучшие рабочие веса и расчётный максимум e1RM"}
                </div>
              </div>
            </div>

            {strengthSummary.records.length === 0 ? (
              <div className="empty-day-hint">
                Завершите первую тренировку в разделе «Зал», чтобы здесь появились
                ваши личные рекорды и графики силы.
              </div>
            ) : (
              <div className="pr-record-list">
                {strengthSummary.records.map((rec) => {
                  const isSelected = rec.exerciseId === activeExId
                  return (
                    <button
                      key={rec.exerciseId}
                      type="button"
                      className={`pr-record-item ${isSelected ? "active" : ""}`}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedExId(rec.exerciseId)}
                      style={{
                        width: "100%",
                        textAlign: "left",
                        ...(isSelected
                          ? {
                              borderColor: "var(--accent)",
                              background: "var(--accent-soft)",
                            }
                          : {}),
                      }}
                    >
                      <div className="pr-record-main">
                        <strong>{rec.exerciseName}</strong>
                        <span>
                          {rec.sessionsCount} тр. ·{" "}
                          {rec.best1RMDate || rec.bestWeightDate}
                        </span>
                      </div>
                      <div className="pr-record-meta">
                        <strong>
                          {rec.bestWeight} {rec.unit}
                        </strong>
                        <span>
                          {rec.best1RM > 0
                            ? `e1RM ${rec.best1RM} ${rec.unit}`
                            : "макс. вес"}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Strength Growth Chart */}
          {strengthSummary.records.length > 0 && activeRecord && (
            <div className="card">
              <div className="card-title">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <IconChart size={16} />
                  <span>График роста силы</span>
                </span>
                <div className="level-group" role="group" aria-label="Метрика силы">
                  <button
                    type="button"
                    className={`level-btn ${strengthMetric === "e1rm" ? "active" : ""}`}
                    onClick={() => setStrengthMetric("e1rm")}
                  >
                    e1RM
                  </button>
                  <button
                    type="button"
                    className={`level-btn ${strengthMetric === "weight" ? "active" : ""}`}
                    onClick={() => setStrengthMetric("weight")}
                  >
                    Макс. вес
                  </button>
                </div>
              </div>

              <div className="field" style={{ marginBottom: 10 }}>
                <label htmlFor="strength-ex-select">Упражнение</label>
                <select
                  id="strength-ex-select"
                  className="exercise-select"
                  value={activeExId}
                  onChange={(ev) => setSelectedExId(ev.target.value)}
                >
                  {strengthSummary.records.map((rec) => (
                    <option key={rec.exerciseId} value={rec.exerciseId}>
                      {rec.exerciseName} ({rec.bestWeight} {rec.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="vol-chips" style={{ marginBottom: 10 }}>
                <span className="vol-chip">
                  Макс. вес:{" "}
                  <strong>
                    {activeRecord.bestWeight} {activeRecord.unit}
                  </strong>
                </span>
                {activeRecord.best1RM > 0 && (
                  <span className="vol-chip">
                    Лучший e1RM:{" "}
                    <strong>
                      {activeRecord.best1RM} {activeRecord.unit}
                    </strong>
                  </span>
                )}
                <span className="vol-chip">
                  Тренировок: <strong>{activeRecord.sessionsCount}</strong>
                </span>
              </div>

              {strengthPoints.length === 0 ? (
                <div className="chart-empty">
                  Для расчёта e1RM нужны подходы с весом и повторениями. Переключите
                  режим на «Макс. вес».
                </div>
              ) : (
                <TrendChartSvg
                  points={strengthPoints}
                  targetValue={null}
                  unit={exerciseTrend.unit}
                  label={`${activeRecord.exerciseName} (${strengthMetric === "e1rm" ? "e1RM" : "Макс. вес"})`}
                />
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
