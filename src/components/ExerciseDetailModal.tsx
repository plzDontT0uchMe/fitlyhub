import { useEffect, useState } from "react"
import {
  DIFFICULTY_META,
  EQUIPMENT_LABELS_RU,
  MECHANIC_LABELS_RU,
  buildYouTubeTechniqueUrl,
  getExerciseGuide,
} from "../data/exercise-guides"
import { getExerciseMedia } from "../data/exercise-media"
import { formatRest, getExerciseHistory } from "../domain/progression"
import { calculateBarbellPlates } from "../domain/workout-helpers"
import type {
  CustomExerciseOverride,
  ExerciseDef,
  ProfileId,
  ProfileState,
} from "../types/models"
import { ExercisePhotoViewer } from "./ExercisePhotoViewer"
import {
  IconAlert,
  IconChevronRight,
  IconClose,
  IconDisc,
  IconEdit,
  IconInfo,
  IconLightbulb,
  IconShield,
  IconVideo,
  IconWifiOff,
} from "./Icons"
import { MuscleMapSvg } from "./MuscleMapSvg"

type DetailTab = "technique" | "beginner" | "video"
type BarWeightKg = 20 | 15 | 10

export interface ExerciseDetailModalProps {
  open: boolean
  profileId: ProfileId
  profileState: ProfileState
  slotMuscle: string
  exercise: (ExerciseDef & { coachNote?: string }) | null
  baseExercise: ExerciseDef | null
  isOnline?: boolean
  beginnerMode?: boolean
  readOnlyParams?: boolean
  onClose: () => void
  onSaveOverride: (exerciseId: string, override: CustomExerciseOverride | null) => void
}

const BAR_WEIGHT_OPTIONS: Array<{ kg: BarWeightKg; label: string }> = [
  { kg: 20, label: "20 кг" },
  { kg: 15, label: "15 кг" },
  { kg: 10, label: "10 кг EZ" },
]

export function ExerciseDetailModal(props: ExerciseDetailModalProps) {
  const [detailTab, setDetailTab] = useState<DetailTab>("technique")
  const [editing, setEditing] = useState(false)
  const [setsVal, setSetsVal] = useState("3")
  const [repsVal, setRepsVal] = useState("8–12")
  const [restVal, setRestVal] = useState("90")
  const [rirVal, setRirVal] = useState("1–2")
  const [coachNoteVal, setCoachNoteVal] = useState("")
  const [plateTargetVal, setPlateTargetVal] = useState("40")
  const [barWeightKg, setBarWeightKg] = useState<BarWeightKg>(20)

  const exerciseId = props.exercise?.id ?? null

  useEffect(() => {
    if (!props.exercise) return
    setEditing(false)
    setSetsVal(String(props.exercise.sets))
    setRepsVal(props.exercise.reps)
    setRestVal(String(props.exercise.rest))
    setRirVal(props.exercise.rir)
    setCoachNoteVal(props.exercise.coachNote ?? "")
  }, [props.exercise, props.open])

  useEffect(() => {
    if (!props.open || !props.exercise) return
    setDetailTab("technique")
    const hist = getExerciseHistory(props.profileState.workoutLogs, props.exercise.id, 5)
    const bestW = hist.reduce((m, h) => Math.max(m, h.bestWeight), 0)
    const initialWeight =
      bestW > 0
        ? bestW
        : props.exercise.w
          ? props.exercise.w[props.profileState.level][0]
          : 40
    setPlateTargetVal(String(initialWeight))
    setBarWeightKg(props.exercise.name.toLowerCase().includes("ez") ? 10 : 20)
  }, [exerciseId, props.open])

  useEffect(() => {
    if (!props.open || !props.exercise) return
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
  }, [props.open, props.exercise, props.onClose])

  if (!props.open || !props.exercise) return null

  const ex = props.exercise
  const media = getExerciseMedia(ex.id, props.profileState)
  const guide = getExerciseGuide(ex.id, props.profileState)
  const diffMeta = DIFFICULTY_META[guide.difficulty]
  const history = getExerciseHistory(props.profileState.workoutLogs, ex.id, 5)
  const bestWeight = history.reduce((m, h) => Math.max(m, h.bestWeight), 0)
  const best1RM = history.reduce((m, h) => Math.max(m, h.best1RM), 0)
  const hasOverride = Boolean(props.profileState.overrides[ex.id])

  const parsedTargetWeight = Number(plateTargetVal.replace(",", ".").trim())
  const platePlan =
    guide.equipment === "barbell" && Number.isFinite(parsedTargetWeight)
      ? calculateBarbellPlates(parsedTargetWeight, barWeightKg)
      : null

  const handleSave = () => {
    const parsedSets = Math.max(1, Math.min(8, parseInt(setsVal, 10) || ex.sets))
    const parsedRest = Math.max(30, Math.min(300, parseInt(restVal, 10) || ex.rest))
    props.onSaveOverride(ex.id, {
      sets: parsedSets,
      reps: repsVal.trim() || ex.reps,
      rest: parsedRest,
      rir: rirVal.trim() || ex.rir,
      coachNote: coachNoteVal.trim() || undefined,
    })
    setEditing(false)
  }

  return (
    <div
      className="modal-backdrop open"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) props.onClose()
      }}
    >
      <div className="sheet detail-sheet" role="dialog" aria-modal="true" aria-label={ex.name}>
        <div className="sheet-head">
          <div>
            <div className="ex-muscle">{props.slotMuscle}</div>
            <div className="sheet-title">{ex.name}</div>
            <div className="sheet-sub">
              {ex.sets} × {ex.reps} · Отдых {formatRest(ex.rest)} · RIR {ex.rir}
            </div>
          </div>
          <button
            type="button"
            className="close-btn"
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
            onClick={props.onClose}
            aria-label="Закрыть"
          >
            <IconClose size={16} />
          </button>
        </div>

        <div className="detail-meta-row">
          <span className={`diff-badge diff-${guide.difficulty}`}>
            <span className="diff-bars" aria-hidden="true">
              {([1, 2, 3] as const).map((lvl) => (
                <span
                  key={lvl}
                  className={`diff-bar ${lvl <= diffMeta.level ? "on" : ""}`}
                />
              ))}
            </span>
            {diffMeta.label}
          </span>
          <span className="meta-chip">{EQUIPMENT_LABELS_RU[guide.equipment]}</span>
          <span className="meta-chip">{MECHANIC_LABELS_RU[guide.mechanic]}</span>
        </div>

        <ExercisePhotoViewer
          dbId={media?.dbId ?? ""}
          exerciseName={ex.name}
          variant="full"
          tempo={guide.tempo}
          tempoPhases={guide.tempoPhases}
          breathing={guide.breathing}
        />

        {ex.coachNote && (
          <div className="coach-note-banner">
            <strong>Заметка тренера:</strong> {ex.coachNote}
          </div>
        )}

        <div className="seg-tabs" role="tablist" aria-label="Разделы упражнения">
          <button
            type="button"
            role="tab"
            aria-selected={detailTab === "technique"}
            className={`seg-tab ${detailTab === "technique" ? "active" : ""}`}
            onClick={() => setDetailTab("technique")}
          >
            Техника
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={detailTab === "beginner"}
            className={`seg-tab ${detailTab === "beginner" ? "active" : ""}`}
            onClick={() => setDetailTab("beginner")}
          >
            Новичку
            {props.beginnerMode && (
              <span
                aria-hidden="true"
                style={{
                  display: "inline-block",
                  width: 6,
                  height: 6,
                  borderRadius: 99,
                  background: "var(--accent)",
                  marginLeft: 5,
                  verticalAlign: "middle",
                }}
              />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={detailTab === "video"}
            className={`seg-tab ${detailTab === "video" ? "active" : ""}`}
            onClick={() => setDetailTab("video")}
          >
            Видео и прогресс
          </button>
        </div>

        {detailTab === "technique" && (
          <>
            <div className="detail-block">
              <div className="detail-block-title">Пошаговая техника</div>
              <ol className="detail-steps-list">
                {guide.steps.map((step, idx) => (
                  <li key={idx} className="detail-step">
                    <span className="detail-step-num">{idx + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="detail-block">
              <div className="detail-block-title">Дыхание и ключевой фокус</div>
              <p className="detail-text">
                <strong>Фокус:</strong> {ex.cue}
              </p>
              <p className="detail-subtext">
                <strong>Дыхание:</strong> {guide.breathing}
              </p>
              <p className="detail-subtext" style={{ marginTop: 4 }}>
                <strong>Темп:</strong> {guide.tempo}
              </p>
            </div>

            {media && (media.primaryMuscles.length > 0 || media.secondaryMuscles.length > 0) && (
              <div className="detail-block">
                <div className="detail-block-title">Целевые мышцы</div>
                <MuscleMapSvg
                  primaryMuscles={media.primaryMuscles}
                  secondaryMuscles={media.secondaryMuscles}
                />
              </div>
            )}
          </>
        )}

        {detailTab === "beginner" && (
          <>
            <div className="detail-block">
              <div className="detail-callout detail-callout-info">
                <div style={{ width: "100%" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontWeight: 750,
                      marginBottom: 4,
                    }}
                  >
                    <IconShield size={15} />
                    <span>Уровень сложности: {diffMeta.label}</span>
                  </div>
                  <p className="detail-text" style={{ marginBottom: 4 }}>
                    {guide.difficultyNote}
                  </p>
                  <p className="detail-subtext">{diffMeta.summary}</p>
                </div>
              </div>
            </div>

            <div className="detail-block">
              <div className="detail-callout detail-callout-tip">
                <div style={{ width: "100%" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontWeight: 750,
                      marginBottom: 6,
                    }}
                  >
                    <IconLightbulb size={15} />
                    <span>Советы для новичка</span>
                  </div>
                  <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                    {guide.beginnerTips.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            <div className="detail-block">
              <div className="detail-callout detail-callout-warn">
                <div style={{ width: "100%" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontWeight: 750,
                      marginBottom: 6,
                    }}
                  >
                    <IconAlert size={15} />
                    <span>Частые ошибки</span>
                  </div>
                  <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                    {guide.commonMistakes.map((mistake, idx) => (
                      <li key={idx}>{mistake}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            <div className="detail-block">
              <div className="detail-callout detail-callout-info">
                <div style={{ width: "100%" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontWeight: 750,
                      marginBottom: 4,
                    }}
                  >
                    <IconInfo size={15} />
                    <span>Что такое RIR?</span>
                  </div>
                  <p className="detail-text" style={{ marginBottom: 0 }}>
                    RIR — сколько повторений осталось в запасе до отказа. RIR 2 значит, что вы
                    закончили подход, когда могли бы сделать ещё 2 техничных повтора.
                  </p>
                </div>
              </div>
            </div>

            {guide.equipment === "barbell" && (
              <div className="detail-block">
                <div className="plate-calc-box">
                  <div
                    className="detail-block-title"
                    style={{ display: "flex", alignItems: "center", gap: 6 }}
                  >
                    <IconDisc size={15} />
                    <span>Калькулятор блинов</span>
                  </div>

                  <div className="plate-calc-row">
                    <div className="field" style={{ flex: 1, minWidth: 110 }}>
                      <label htmlFor="plate-target-kg">Целевой вес (кг)</label>
                      <input
                        id="plate-target-kg"
                        type="number"
                        inputMode="decimal"
                        min={10}
                        max={400}
                        step={2.5}
                        value={plateTargetVal}
                        onChange={(ev) => setPlateTargetVal(ev.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label>Вес грифа</label>
                      <div className="level-group" role="group" aria-label="Вес грифа">
                        {BAR_WEIGHT_OPTIONS.map((opt) => (
                          <button
                            key={opt.kg}
                            type="button"
                            className={`level-btn ${barWeightKg === opt.kg ? "active" : ""}`}
                            onClick={() => setBarWeightKg(opt.kg)}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {platePlan === null ? (
                    <p className="detail-subtext" style={{ marginTop: 8 }}>
                      Укажи целевой вес от {barWeightKg} кг (вес выбранного грифа).
                    </p>
                  ) : platePlan.platesPerSide.length === 0 ? (
                    <p className="detail-subtext" style={{ marginTop: 8 }}>
                      {platePlan.remainderKg > 0
                        ? `Только пустой гриф ${platePlan.barKg} кг (остаток ${platePlan.remainderKg} кг не собрать стандартными блинами).`
                        : `Только пустой гриф ${platePlan.barKg} кг — дополнительные блины не нужны.`}
                    </p>
                  ) : (
                    <div style={{ marginTop: 8 }}>
                      <div className="detail-subtext" style={{ marginBottom: 6 }}>
                        На каждую сторону (гриф {platePlan.barKg} кг, итого{" "}
                        <strong>{platePlan.achievableKg} кг</strong>):
                      </div>
                      <div className="plate-chips">
                        {platePlan.platesPerSide.map((plate) => (
                          <span key={plate.weight} className="plate-chip">
                            {plate.weight} кг{plate.count > 1 ? ` × ${plate.count}` : ""}
                          </span>
                        ))}
                      </div>
                      {platePlan.remainderKg > 0 && (
                        <div className="detail-subtext" style={{ marginTop: 5 }}>
                          Ближайший собираемый вес: {platePlan.achievableKg} кг (разница{" "}
                          {platePlan.remainderKg} кг).
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {detailTab === "video" && (
          <>
            <div className="detail-block">
              <div className="detail-block-title">Видео-разборы техники</div>
              {props.isOnline !== false ? (
                <div className="video-card-list">
                  <a
                    className="video-card"
                    href={buildYouTubeTechniqueUrl(guide.videoQuery, false)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="video-card-icon">
                      <IconVideo size={18} />
                    </span>
                    <span className="video-card-body">
                      <strong>Подробный видео-разбор на YouTube</strong>
                      <span>Полная техника, углы и разбор ошибок</span>
                    </span>
                    <IconChevronRight size={16} />
                  </a>
                  <a
                    className="video-card"
                    href={buildYouTubeTechniqueUrl(guide.videoQuery, true)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="video-card-icon">
                      <IconVideo size={18} />
                    </span>
                    <span className="video-card-body">
                      <strong>Быстрый разбор Shorts (60 сек)</strong>
                      <span>Короткий повтор перед подходом в зале</span>
                    </span>
                    <IconChevronRight size={16} />
                  </a>
                </div>
              ) : (
                <div className="video-offline-box">
                  <IconWifiOff size={18} />
                  <span>
                    Видео-ссылки на YouTube доступны при подключении к интернету. Анимации движения
                    и пошаговая техника работают офлайн.
                  </span>
                </div>
              )}
            </div>

            <div className="detail-block">
              <div className="detail-block-head">
                <div className="detail-block-title">Личная история (последние 5)</div>
                {bestWeight > 0 && (
                  <span className="pill pill-hi">
                    Макс: {bestWeight} {ex.unit ?? "кг"} · e1RM {best1RM} {ex.unit ?? "кг"}
                  </span>
                )}
              </div>
              {history.length === 0 ? (
                <p className="detail-subtext">
                  Пока нет сохраненных тренировок с этим упражнением — запиши первую сегодня.
                </p>
              ) : (
                <div className="history-mini-list">
                  {history.map((item, idx) => (
                    <div key={`${item.date}-${idx}`} className="history-mini-row">
                      <span className="history-date">
                        {item.date} · День {item.day}
                      </span>
                      <span className="history-sets">
                        {item.sets
                          .map((s) => `${s.weightKg ?? "BW"}×${s.reps ?? "?"}`)
                          .join(" · ")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {!props.readOnlyParams && (
              <div className="detail-block">
                <div className="detail-block-head">
                  <div className="detail-block-title">Параметры в плане</div>
                  <button
                    type="button"
                    className="btn-inline"
                    style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                    onClick={() => setEditing((v) => !v)}
                  >
                    {editing ? (
                      "Скрыть"
                    ) : (
                      <>
                        <IconEdit size={13} />
                        <span>Редактировать параметры</span>
                      </>
                    )}
                  </button>
                </div>

                {editing && (
                  <div className="inline-edit-form">
                    <div className="edit-grid">
                      <div className="field">
                        <label htmlFor="ed-sets">Подходы (1–8)</label>
                        <input
                          id="ed-sets"
                          type="number"
                          min={1}
                          max={8}
                          value={setsVal}
                          onChange={(e) => setSetsVal(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="ed-reps">Повторы</label>
                        <input
                          id="ed-reps"
                          type="text"
                          value={repsVal}
                          onChange={(e) => setRepsVal(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="ed-rest">Отдых (сек)</label>
                        <input
                          id="ed-rest"
                          type="number"
                          min={30}
                          max={300}
                          step={15}
                          value={restVal}
                          onChange={(e) => setRestVal(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="ed-rir">RIR / Зона</label>
                        <input
                          id="ed-rir"
                          type="text"
                          value={rirVal}
                          onChange={(e) => setRirVal(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="field" style={{ marginTop: 8 }}>
                      <label htmlFor="ed-note">Заметка тренера / своя пометка</label>
                      <input
                        id="ed-note"
                        type="text"
                        placeholder="Например: пауза 1 сек внизу, беречь плечо"
                        value={coachNoteVal}
                        onChange={(e) => setCoachNoteVal(e.target.value)}
                      />
                    </div>
                    <div className="day-footer-actions">
                      <button type="button" className="btn-primary" onClick={handleSave}>
                        Сохранить параметры
                      </button>
                      {hasOverride && props.baseExercise && (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => {
                            props.onSaveOverride(ex.id, null)
                            setEditing(false)
                          }}
                        >
                          Сбросить к базе
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
