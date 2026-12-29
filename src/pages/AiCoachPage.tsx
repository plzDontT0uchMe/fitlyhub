import { useEffect, useMemo, useState } from "react"
import { ExerciseDetailModal } from "../components/ExerciseDetailModal"
import { ExercisePhotoViewer } from "../components/ExercisePhotoViewer"
import {
  IconBook,
  IconCheck,
  IconChevronDown,
  IconCoach,
  IconCopy,
  IconDownload,
  IconLayers,
  IconSearch,
  IconShare,
  IconSparkles,
  IconUndo,
} from "../components/Icons"
import {
  DIFFICULTY_META,
  EQUIPMENT_LABELS_RU,
} from "../data/exercise-guides"
import { MUSCLE_LABELS_RU } from "../data/exercise-media"
import { todayIsoDate } from "../db/storage"
import {
  applyAiPatch,
  buildAiCoachReport,
  parseAndValidateAiPatch,
  undoAiPatch,
  type PatchParseResult,
  type ReportPeriodDays,
} from "../domain/ai-coach"
import {
  filterExerciseLibrary,
  type ExerciseLibraryItem,
} from "../domain/workout-helpers"
import type {
  ExerciseDifficulty,
  MuscleKey,
  ProfileConfig,
  ProfileState,
} from "../types/models"
import { GuidePage } from "./GuidePage"

interface AiCoachPageProps {
  profileCfg: ProfileConfig
  profileState: ProfileState
  isOnline: boolean
  beginnerMode: boolean
  onOpenSettings: () => void
  onUpdateProfile: (updater: (prev: ProfileState) => ProfileState) => void
  onToast: (message: string) => void
}

type CoachSubTab = "coach" | "library" | "academy"

const PERIOD_OPTIONS: Array<{ days: ReportPeriodDays; label: string }> = [
  { days: 14, label: "14 дн" },
  { days: 30, label: "30 дн" },
  { days: 90, label: "90 дн" },
  { days: 0, label: "Всё время" },
]

const DIFFICULTY_FILTERS: Array<{
  key: ExerciseDifficulty | "all"
  label: string
}> = [
  { key: "all", label: "Все уровни" },
  { key: "beginner", label: "Новичок" },
  { key: "intermediate", label: "Средний" },
  { key: "advanced", label: "Продвинутый" },
]

const MUSCLE_FILTERS: Array<{
  key: MuscleKey | "all"
  label: string
}> = [
  { key: "all", label: "Все мышцы" },
  { key: "chest", label: "Грудь" },
  { key: "lats", label: "Спина" },
  { key: "quadriceps", label: "Квадрицепсы" },
  { key: "hamstrings", label: "Бицепс бедра" },
  { key: "glutes", label: "Ягодицы" },
  { key: "shoulders", label: "Плечи" },
  { key: "biceps", label: "Бицепс" },
  { key: "triceps", label: "Трицепс" },
  { key: "abdominals", label: "Кор" },
]

export function AiCoachPage(props: AiCoachPageProps) {
  const cfg = props.profileCfg
  const ps = props.profileState

  const [subTab, setSubTab] = useState<CoachSubTab>("coach")

  // AI Coach state
  const [periodDays, setPeriodDays] = useState<ReportPeriodDays>(30)
  const [userNote, setUserNote] = useState("")
  const [previewExpanded, setPreviewExpanded] = useState(false)
  const [rawReply, setRawReply] = useState("")
  const [parseResult, setParseResult] = useState<PatchParseResult | null>(null)

  // Exercise Library state
  const [libQuery, setLibQuery] = useState("")
  const [libDifficulty, setLibDifficulty] = useState<ExerciseDifficulty | "all">("all")
  const [libMuscle, setLibMuscle] = useState<MuscleKey | "all">("all")
  const [includeOtherProfile, setIncludeOtherProfile] = useState(true)
  const [selectedLibItem, setSelectedLibItem] = useState<ExerciseLibraryItem | null>(null)

  useEffect(() => {
    setSelectedLibItem(null)
  }, [cfg.id, subTab])

  useEffect(() => {
    setParseResult(null)
    setRawReply("")
    setUserNote("")
  }, [cfg.id])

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

  const libraryItems = useMemo(
    () =>
      filterExerciseLibrary(cfg, ps, {
        query: libQuery,
        difficulty: libDifficulty,
        muscle: libMuscle,
        includeOtherProfile,
      }),
    [cfg, ps, libQuery, libDifficulty, libMuscle, includeOtherProfile],
  )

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
    if (patch.profileId !== cfg.id) return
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

  const hasActiveLibFilters =
    libQuery.trim().length > 0 || libDifficulty !== "all" || libMuscle !== "all"

  return (
    <section className="page active">
      {/* Top 3-Way Segmented Bar */}
      <div className="seg-tabs" role="tablist" aria-label="Раздел коуча">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "coach"}
          className={`seg-tab ${subTab === "coach" ? "active" : ""}`}
          onClick={() => setSubTab("coach")}
        >
          <IconCoach size={15} />
          <span>ИИ-Тренер</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "library"}
          className={`seg-tab ${subTab === "library" ? "active" : ""}`}
          onClick={() => setSubTab("library")}
        >
          <IconLayers size={15} />
          <span>Библиотека</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "academy"}
          className={`seg-tab ${subTab === "academy" ? "active" : ""}`}
          onClick={() => setSubTab("academy")}
        >
          <IconBook size={15} />
          <span>Академия</span>
        </button>
      </div>

      {/* Sub-tab 1: AI Coach */}
      {subTab === "coach" && (
        <>
          <div className="page-hero">
            <img
              src="./art/hero-coach.webp"
              alt=""
              className="page-hero-bg"
              aria-hidden="true"
            />
            <div className="page-hero-scrim" aria-hidden="true" />
            <div className="page-hero-content">
              <div className="page-hero-kicker">
                <IconSparkles size={13} />
                <span>Персональный анализ</span>
              </div>
              <div className="page-hero-title">ИИ-Тренер</div>
              <div className="page-hero-sub">
                Экспорт прогресса {cfg.displayName} и автообновление плана через JSON-патч
              </div>
            </div>
          </div>

          {/* Step 1: Generate Report */}
          <div className="card">
            <div className="card-title">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <IconCoach size={16} />
                <span>1. Сформировать отчёт для ИИ-тренера</span>
              </span>
              <span className="pill pill-hi">{cfg.displayName}</span>
            </div>
            <div className="card-sub">
              Соберём ваши замеры, тренировки, тоннаж, RIR и текущую программу в готовый
              промт для ChatGPT / Claude / Gemini — в конце ИИ вернёт JSON-патч для
              автообновления плана.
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
              <label htmlFor="coach-note">
                Вопрос или комментарий тренеру (необязательно)
              </label>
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
              <button
                type="button"
                className="btn-primary"
                onClick={handleCopyPrompt}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <IconCopy size={15} />
                <span>Скопировать промт</span>
              </button>
              {typeof navigator !== "undefined" &&
                typeof navigator.share === "function" && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleSharePrompt}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <IconShare size={15} />
                    <span>Поделиться</span>
                  </button>
                )}
              <button
                type="button"
                className="btn-secondary"
                onClick={handleDownloadMd}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <IconDownload size={15} />
                <span>Скачать .md</span>
              </button>
            </div>

            <div className="prompt-preview-wrap">
              <button
                type="button"
                className="btn-inline"
                onClick={() => setPreviewExpanded((v) => !v)}
                style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    display: "inline-flex",
                    transform: previewExpanded ? "rotate(180deg)" : undefined,
                    transition: "transform 0.15s ease",
                  }}
                >
                  <IconChevronDown size={14} />
                </span>
                <span>
                  {previewExpanded
                    ? "Скрыть предпросмотр промта"
                    : "Показать предпросмотр промта"}
                </span>
              </button>
              {previewExpanded && (
                <pre className="prompt-preview">{reportText}</pre>
              )}
            </div>
          </div>

          {/* Step 2: Apply JSON Patch */}
          <div className="card">
            <div className="card-title">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <IconSparkles size={16} />
                <span>2. Применить рекомендации ИИ (JSON-патч)</span>
              </span>
            </div>
            <div className="card-sub">
              Вставьте весь ответ ИИ целиком — приложение само найдёт блок{" "}
              <code>```json```</code>, проверит все ID и границы, и покажет точные
              изменения перед применением.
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
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <IconSearch size={15} />
                <span>Проверить патч</span>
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
                  style={{
                    width: "100%",
                    marginTop: 10,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                  onClick={handleApplyPatch}
                >
                  <IconCheck size={16} />
                  <span>Применить к плану</span>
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
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                        }}
                      >
                        <IconUndo size={14} />
                        <span>Отменить</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Sub-tab 2: Exercise Library */}
      {subTab === "library" && (
        <>
          <div className="card">
            <div className="card-title">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <IconLayers size={16} />
                <span>Энциклопедия упражнений</span>
              </span>
              <span className="pill pill-hi">{libraryItems.length} упр.</span>
            </div>
            <div className="card-sub">
              Анимации техники, пошаговый разбор, дыхание, ошибки и карта целевых мышц.
            </div>

            {/* Search Input */}
            <div className="lib-search-wrap">
              <IconSearch size={16} />
              <input
                type="search"
                className="lib-search-input"
                placeholder="Поиск упражнения, мышцы или тренажёра..."
                aria-label="Поиск упражнения, мышцы или тренажёра"
                value={libQuery}
                onChange={(ev) => setLibQuery(ev.target.value)}
              />
            </div>

            {/* Difficulty Filter Chips */}
            <div
              className="filter-chips-row"
              role="group"
              aria-label="Фильтр по сложности"
            >
              {DIFFICULTY_FILTERS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={libDifficulty === opt.key}
                  className={`filter-chip ${libDifficulty === opt.key ? "active" : ""}`}
                  onClick={() => setLibDifficulty(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Muscle Group Filter Chips */}
            <div
              className="filter-chips-row"
              role="group"
              aria-label="Фильтр по группе мышц"
            >
              {MUSCLE_FILTERS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={libMuscle === opt.key}
                  className={`filter-chip ${libMuscle === opt.key ? "active" : ""}`}
                  onClick={() => setLibMuscle(opt.key)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Both Profiles Toggle Chip */}
            <div className="filter-chips-row">
              <button
                type="button"
                aria-pressed={includeOtherProfile}
                className={`filter-chip ${includeOtherProfile ? "active" : ""}`}
                onClick={() => setIncludeOtherProfile((v) => !v)}
              >
                Показать базу обоих профилей
              </button>
              {hasActiveLibFilters && (
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => {
                    setLibQuery("")
                    setLibDifficulty("all")
                    setLibMuscle("all")
                  }}
                >
                  Сбросить фильтры
                </button>
              )}
            </div>
          </div>

          {libraryItems.length === 0 ? (
            <div className="card">
              <div className="empty-day-hint">
                По вашему запросу упражнения не найдены. Попробуйте изменить
                поисковую строку или сбросить фильтры.
              </div>
            </div>
          ) : (
            <div className="lib-grid">
              {libraryItems.map((item) => {
                const diffMeta = DIFFICULTY_META[item.guide.difficulty]
                const eqLabel = EQUIPMENT_LABELS_RU[item.guide.equipment]
                const primaryNames = item.media?.primaryMuscles.length
                  ? item.media.primaryMuscles
                      .map((m) => MUSCLE_LABELS_RU[m])
                      .join(", ")
                  : item.slotMuscle

                return (
                  <button
                    key={`${item.profileId}-${item.id}`}
                    type="button"
                    className="lib-card"
                    onClick={() => setSelectedLibItem(item)}
                  >
                    <ExercisePhotoViewer
                      dbId={item.media?.dbId ?? ""}
                      exerciseName={item.name}
                      variant="thumbnail"
                    />
                    <div className="lib-card-body">
                      <div className="lib-card-title">{item.name}</div>
                      <div className="lib-card-muscles">{primaryNames}</div>
                      <div className="meta-chip-row">
                        <span
                          className={`diff-badge diff-${item.guide.difficulty}`}
                        >
                          <span className="diff-bars" aria-hidden="true">
                            <span
                              className={`diff-bar ${diffMeta.level >= 1 ? "on" : ""}`}
                            />
                            <span
                              className={`diff-bar ${diffMeta.level >= 2 ? "on" : ""}`}
                            />
                            <span
                              className={`diff-bar ${diffMeta.level >= 3 ? "on" : ""}`}
                            />
                          </span>
                          <span>{diffMeta.label}</span>
                        </span>
                        <span className="meta-chip">{eqLabel}</span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          <ExerciseDetailModal
            open={Boolean(selectedLibItem)}
            profileId={cfg.id}
            profileState={ps}
            slotMuscle={selectedLibItem?.slotMuscle ?? ""}
            exercise={selectedLibItem?.exercise ?? null}
            baseExercise={selectedLibItem?.exercise ?? null}
            isOnline={props.isOnline}
            beginnerMode={props.beginnerMode}
            readOnlyParams={true}
            onClose={() => setSelectedLibItem(null)}
            onSaveOverride={() => {}}
          />
        </>
      )}

      {/* Sub-tab 3: Academy */}
      {subTab === "academy" && (
        <GuidePage
          profileCfg={cfg}
          profileState={ps}
          onOpenSettings={props.onOpenSettings}
        />
      )}
    </section>
  )
}
