import { useMemo, useState } from "react"
import {
  applyAiPatch,
  buildAiCoachReport,
  parseAndValidateAiPatch,
  undoAiPatch,
  type PatchParseResult,
  type ReportPeriodDays,
} from "../domain/ai-coach"
import { todayIsoDate } from "../db/storage"
import type { ProfileConfig, ProfileState } from "../types/models"

interface AiCoachPageProps {
  profileCfg: ProfileConfig
  profileState: ProfileState
  onUpdateProfile: (updater: (prev: ProfileState) => ProfileState) => void
  onToast: (message: string) => void
}

const PERIOD_OPTIONS: Array<{ days: ReportPeriodDays; label: string }> = [
  { days: 14, label: "14 дн" },
  { days: 30, label: "30 дн" },
  { days: 90, label: "90 дн" },
  { days: 0, label: "Всё время" },
]

export function AiCoachPage(props: AiCoachPageProps) {
  const cfg = props.profileCfg
  const ps = props.profileState

  const [periodDays, setPeriodDays] = useState<ReportPeriodDays>(30)
  const [userNote, setUserNote] = useState("")
  const [previewExpanded, setPreviewExpanded] = useState(false)
  const [rawReply, setRawReply] = useState("")
  const [parseResult, setParseResult] = useState<PatchParseResult | null>(null)

  const reportText = useMemo(
    () =>
      buildAiCoachReport({
        profileCfg: cfg,
        profileState: ps,
        periodDays,
        userNote,
      }),
    [cfg, ps, periodDays, userNote],
  )

  const periodStats = useMemo(() => {
    const cutoff =
      periodDays === 0
        ? null
        : (() => {
            const d = new Date()
            d.setDate(d.getDate() - periodDays)
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
          })()
    const ws = ps.workoutLogs.filter((w) => !cutoff || w.date >= cutoff)
    const tonnage = Math.round(ws.reduce((s, w) => s + w.totalTonnageKg, 0))
    const acts = ps.activities.filter((a) => !cutoff || a.date >= cutoff).length
    const history = [...ps.measurementsHistory].sort((a, b) => a.date.localeCompare(b.date))
    const baseline = history.find((e) => e.isBaseline) ?? history[0]
    const periodStartEntry = cutoff
      ? history.find((e) => e.date >= cutoff) ?? baseline
      : baseline
    const latestEntry = history[history.length - 1]
    const startWeight = periodStartEntry?.values.weight ?? ps.measurements.weight
    const endWeight = latestEntry?.values.weight ?? ps.measurements.weight
    const weightDelta = Number((endWeight - startWeight).toFixed(1))
    return {
      workouts: ws.length,
      tonnage,
      acts,
      weightDelta,
    }
  }, [ps, periodDays])

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(reportText)
      props.onToast("Промт для ИИ-тренера скопирован")
    } catch {
      const area = document.createElement("textarea")
      area.value = reportText
      document.body.appendChild(area)
      area.select()
      document.execCommand("copy")
      document.body.removeChild(area)
      props.onToast("Промт скопирован")
    }
  }

  const handleSharePrompt = async () => {
    if (typeof navigator.share !== "function") {
      await handleCopyPrompt()
      return
    }
    try {
      await navigator.share({
        title: `Отчёт ИИ-тренеру — ${cfg.displayName}`,
        text: reportText,
      })
    } catch {
      // User cancelled share sheet
    }
  }

  const handleDownloadMd = () => {
    const blob = new Blob([reportText], { type: "text/markdown;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `ai-coach-${cfg.id}-${todayIsoDate()}.md`
    link.click()
    URL.revokeObjectURL(url)
    props.onToast("Файл .md скачан")
  }

  const handleValidatePatch = () => {
    const result = parseAndValidateAiPatch(rawReply, cfg, ps)
    setParseResult(result)
  }

  const handleApplyPatch = () => {
    if (!parseResult || !parseResult.ok) return
    const patch = parseResult.patch
    props.onUpdateProfile((prev) => applyAiPatch(prev, patch, cfg).nextState)
    setRawReply("")
    setParseResult(null)
    props.onToast("План и рекомендации ИИ применены!")
  }

  const handleUndoPatch = (recordId: string) => {
    props.onUpdateProfile((prev) => undoAiPatch(prev, recordId, cfg))
    props.onToast("Патч отменён, план восстановлен")
  }

  const quickNotes =
    cfg.id === "dima"
      ? [
          "Оцени прогресс рабочих весов и объем на грудь/руки",
          "Чувствую дискомфорт в плече на жиме, предложи замену",
          "Нужен ли делоуд на следующей неделе?",
        ]
      : [
          "Оцени темп снижения веса и объем на ягодицы",
          "Совмещаю 2 силовые + 1 групповую, как лучше распределить нагрузку?",
          "Бока уходят медленно — нужна ли коррекция шагов или калорий?",
        ]

  return (
    <section className="page active">
      {/* Step 1: Generate Report */}
      <div className="card">
        <div className="card-title">
          <span>🤖 1. Сформировать отчёт для ИИ-тренера</span>
          <span className="pill pill-hi">{cfg.displayName}</span>
        </div>
        <div className="card-sub">
          Соберём ваши замеры, тренировки, тоннаж, RIR и текущую программу в готовый промт для
          ChatGPT / Claude / Gemini — в конце ИИ вернёт JSON-патч для автообновления плана.
        </div>

        <div className="level-group" style={{ marginBottom: 10 }}>
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.days}
              type="button"
              className={`level-btn ${periodDays === opt.days ? "active" : ""}`}
              onClick={() => setPeriodDays(opt.days)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="vol-chips" style={{ marginBottom: 10 }}>
          <span className="vol-chip">
            Тренировок: <strong>{periodStats.workouts}</strong>
          </span>
          <span className="vol-chip">
            Тоннаж: <strong>{periodStats.tonnage} кг</strong>
          </span>
          <span className="vol-chip">
            Активностей: <strong>{periodStats.acts}</strong>
          </span>
          <span className="vol-chip">
            Вес Δ:{" "}
            <strong>
              {periodStats.weightDelta > 0 ? "+" : ""}
              {periodStats.weightDelta} кг
            </strong>
          </span>
        </div>

        <div className="field">
          <label htmlFor="coach-note">Вопрос или комментарий тренеру (необязательно)</label>
          <textarea
            id="coach-note"
            rows={2}
            placeholder="Например: болит плечо на жиме, нет прогресса на бицепсе..."
            value={userNote}
            onChange={(ev) => setUserNote(ev.target.value)}
          />
        </div>

        <div className="quick-chip-row">
          {quickNotes.map((text) => (
            <button
              key={text}
              type="button"
              className="quick-chip"
              onClick={() => setUserNote(text)}
            >
              {text}
            </button>
          ))}
        </div>

        <div className="day-footer-actions" style={{ marginTop: 10 }}>
          <button type="button" className="btn-primary" onClick={handleCopyPrompt}>
            📋 Скопировать промт
          </button>
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button type="button" className="btn-secondary" onClick={handleSharePrompt}>
              📤 Поделиться
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={handleDownloadMd}>
            ⬇ Скачать .md
          </button>
        </div>

        <div className="prompt-preview-wrap">
          <button
            type="button"
            className="btn-inline"
            onClick={() => setPreviewExpanded((v) => !v)}
          >
            {previewExpanded ? "▲ Скрыть предпросмотр промта" : "▼ Показать предпросмотр промта"}
          </button>
          {previewExpanded && (
            <pre className="prompt-preview">{reportText}</pre>
          )}
        </div>
      </div>

      {/* Step 2: Apply JSON Patch */}
      <div className="card">
        <div className="card-title">⚡ 2. Применить рекомендации ИИ (JSON-патч)</div>
        <div className="card-sub">
          Вставьте весь ответ ИИ целиком — приложение само найдёт блок <code>```json```</code>,
          проверит все ID и границы, и покажет точные изменения перед применением.
        </div>

        <div className="field">
          <label htmlFor="ai-patch-input">Ответ ИИ или JSON-патч</label>
          <textarea
            id="ai-patch-input"
            rows={5}
            placeholder='Вставьте ответ ИИ с блоком ```json { "version": 1, ... } ```'
            value={rawReply}
            onChange={(ev) => {
              setRawReply(ev.target.value)
              setParseResult(null)
            }}
          />
        </div>

        <div className="day-footer-actions" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="btn-primary"
            disabled={rawReply.trim().length === 0}
            onClick={handleValidatePatch}
          >
            🔍 Проверить патч
          </button>
          {rawReply.length > 0 && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setRawReply("")
                setParseResult(null)
              }}
            >
              Очистить
            </button>
          )}
        </div>

        {parseResult && !parseResult.ok && (
          <div className="patch-error-box">
            <strong>Ошибки проверки патча:</strong>
            <ul>
              {parseResult.errors.map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {parseResult && parseResult.ok && (
          <div className="patch-preview-box">
            <div className="patch-summary">
              <strong>Резюме ИИ:</strong> {parseResult.patch.summary}
            </div>
            {parseResult.diffs.length === 0 ? (
              <p className="detail-subtext">
                Патч валиден, но не меняет текущие параметры плана.
              </p>
            ) : (
              <div className="patch-diff-list">
                {parseResult.diffs.map((diff, idx) => (
                  <div key={idx} className="patch-diff-item">
                    <div className="patch-diff-title">{diff.title}</div>
                    <ul>
                      {diff.details.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              className="btn-primary"
              style={{ width: "100%", marginTop: 10 }}
              onClick={handleApplyPatch}
            >
              ✅ Применить к плану
            </button>
          </div>
        )}
      </div>

      {/* Applied Patches History & Undo */}
      {ps.appliedPatches.length > 0 && (
        <div className="card">
          <div className="card-title">История применённых патчей (Undo)</div>
          <div className="act-list">
            {ps.appliedPatches.map((rec, idx) => (
              <div key={rec.id} className="act-item">
                <div>
                  <strong>{rec.patch.summary}</strong>
                  <div className="act-meta">
                    Применено: {rec.appliedAt.slice(0, 10)} · изменений слотов:{" "}
                    {rec.patch.slotChanges?.length ?? 0}
                  </div>
                </div>
                {idx === 0 && (
                  <button
                    type="button"
                    className="btn-secondary btn-compact"
                    onClick={() => handleUndoPatch(rec.id)}
                  >
                    ↩ Отменить
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
