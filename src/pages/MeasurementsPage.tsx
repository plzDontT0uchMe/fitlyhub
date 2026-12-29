import { useEffect, useMemo, useState } from "react"
import { TrendChartSvg } from "../components/TrendChartSvg"
import { DEFAULT_BASELINE_DATE, todayIsoDate } from "../db/storage"
import {
  calculateDimaMetrics,
  calculateZhenyaMetrics,
  getMeasurementTarget,
} from "../domain/body-metrics"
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

  const [selectedMetric, setSelectedMetric] = useState<MeasurementKey>("weight")
  const [entryDate, setEntryDate] = useState(todayIsoDate())
  const [entryNote, setEntryNote] = useState("")
  const [formValues, setFormValues] = useState<Record<string, string>>({})
  const [confirmReset, setConfirmReset] = useState(false)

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

  return (
    <section className="page active">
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
            {isDima ? "Модель показателей: сейчас vs цель" : "Женя: сейчас vs стройная цель"}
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
          <span>📈 Динамика: {activeMetricMeta.label}</span>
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
          Обновляй цифры раз в 2–4 недели — цели, графики, КБЖУ и ориентиры весов пересчитаются
          автоматически.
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
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
