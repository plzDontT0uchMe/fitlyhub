import { useEffect, useState } from "react"
import { getExerciseMedia } from "../data/exercise-media"
import { formatRest, getExerciseHistory } from "../domain/progression"
import type {
  CustomExerciseOverride,
  ExerciseDef,
  ProfileId,
  ProfileState,
} from "../types/models"
import { ExercisePhotoViewer } from "./ExercisePhotoViewer"
import { MuscleMapSvg } from "./MuscleMapSvg"

interface ExerciseDetailModalProps {
  open: boolean
  profileId: ProfileId
  profileState: ProfileState
  slotMuscle: string
  exercise: (ExerciseDef & { coachNote?: string }) | null
  baseExercise: ExerciseDef | null
  onClose: () => void
  onSaveOverride: (exerciseId: string, override: CustomExerciseOverride | null) => void
}

export function ExerciseDetailModal(props: ExerciseDetailModalProps) {
  const [editing, setEditing] = useState(false)
  const [setsVal, setSetsVal] = useState("3")
  const [repsVal, setRepsVal] = useState("8–12")
  const [restVal, setRestVal] = useState("90")
  const [rirVal, setRirVal] = useState("1–2")
  const [coachNoteVal, setCoachNoteVal] = useState("")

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
  const history = getExerciseHistory(props.profileState.workoutLogs, ex.id, 5)
  const bestWeight = history.reduce((m, h) => Math.max(m, h.bestWeight), 0)
  const best1RM = history.reduce((m, h) => Math.max(m, h.best1RM), 0)
  const hasOverride = Boolean(props.profileState.overrides[ex.id])

  const tempoHint =
    props.profileId === "dima"
      ? "2–3 сек опускание → 0.5–1 сек контроль внизу → 1 сек мощный подъем → 0.5 сек выдох"
      : "2 сек плавное опускание → 0.5–1 сек фиксация/сжатие → 1 сек подъем без рывков"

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
          <button type="button" className="close-btn" onClick={props.onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>

        <ExercisePhotoViewer dbId={media?.dbId ?? ""} exerciseName={ex.name} variant="full" />

        {ex.coachNote && (
          <div className="coach-note-banner">
            <strong>Заметка тренера:</strong> {ex.coachNote}
          </div>
        )}

        <div className="detail-block">
          <div className="detail-block-title">Техника и темп</div>
          <p className="detail-text">{ex.cue}</p>
          <p className="detail-subtext">
            <strong>Темп:</strong> {tempoHint}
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

        <div className="detail-block">
          <div className="detail-block-head">
            <div className="detail-block-title">Параметры в плане</div>
            <button
              type="button"
              className="btn-inline"
              onClick={() => setEditing((v) => !v)}
            >
              {editing ? "Скрыть" : "✎ Редактировать параметры"}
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
      </div>
    </div>
  )
}
