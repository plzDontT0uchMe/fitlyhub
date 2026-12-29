import { useEffect, useState } from "react"
import { MUSCLE_LABELS_RU, getExerciseMedia } from "../data/exercise-media"
import { getSlotOptions } from "../data/profiles"
import { formatRest, getScaledWeightText } from "../domain/progression"
import type {
  MuscleKey,
  ProfileConfig,
  ProfileState,
  UserCustomExercise,
} from "../types/models"
import { ExercisePhotoViewer } from "./ExercisePhotoViewer"

interface SwapExerciseSheetProps {
  slot: string | null
  profileCfg: ProfileConfig
  profileState: ProfileState
  onClose: () => void
  onSelect: (slot: string, exerciseId: string) => void
  onAddCustom: (exercise: UserCustomExercise) => void
  onDeleteCustom: (exerciseId: string, slot: string) => void
}

const MUSCLE_OPTIONS: MuscleKey[] = [
  "chest",
  "lats",
  "middle back",
  "shoulders",
  "quadriceps",
  "hamstrings",
  "glutes",
  "abductors",
  "adductors",
  "biceps",
  "triceps",
  "forearms",
  "abdominals",
  "calves",
  "lower back",
  "traps",
  "neck",
]

export function SwapExerciseSheet(props: SwapExerciseSheetProps) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState("")
  const [sets, setSets] = useState("3")
  const [reps, setReps] = useState("10–12")
  const [rest, setRest] = useState("90")
  const [rir, setRir] = useState("1–2")
  const [unit, setUnit] = useState("кг")
  const [cue, setCue] = useState("")
  const [primaryMuscle, setPrimaryMuscle] = useState<MuscleKey>("chest")

  useEffect(() => {
    setAdding(false)
    setName("")
    setCue("")
  }, [props.slot])

  useEffect(() => {
    if (!props.slot) return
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
  }, [props.slot, props.onClose])

  if (!props.slot) return null

  const pool = props.profileCfg.pools[props.slot]
  if (!pool) return null

  const options = getSlotOptions(props.profileCfg, props.profileState, props.slot)
  const currentId = props.profileState.selections[props.slot]

  const handleCreateCustom = () => {
    const cleanName = name.trim()
    if (!cleanName || !props.slot) return
    const created: UserCustomExercise = {
      id: `custom_${Date.now().toString(36)}`,
      slot: props.slot,
      name: cleanName,
      sets: Math.max(1, Math.min(8, parseInt(sets, 10) || 3)),
      reps: reps.trim() || "10–12",
      rest: Math.max(30, Math.min(300, parseInt(rest, 10) || 90)),
      rir: rir.trim() || "1–2",
      unit: unit.trim() || "кг",
      cue: cue.trim() || "Контролируемое выполнение по полной амплитуде.",
      primaryMuscles: [primaryMuscle],
      secondaryMuscles: [],
    }
    props.onAddCustom(created)
    setAdding(false)
    setName("")
    setCue("")
  }

  return (
    <div
      className="modal-backdrop open"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) props.onClose()
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-label={pool.muscle}>
        <div className="sheet-head">
          <div>
            <div className="sheet-title">{pool.muscle}</div>
            <div className="sheet-sub">
              Подходы, повторения, отдых, RIR и веса пересчитаются автоматически
            </div>
          </div>
          <button type="button" className="close-btn" onClick={props.onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>

        <div className="option-list">
          {options.map((opt) => {
            const selected = opt.id === currentId
            const media = getExerciseMedia(opt.id, props.profileState)
            const weightGuide = getScaledWeightText(
              opt,
              props.profileState.level,
              props.profileCfg.id,
              props.profileState.measurements.weight,
              props.profileCfg.baseWeight,
            )

            return (
              <div
                key={opt.id}
                className={`option-card ${selected ? "selected" : ""}`}
                onClick={() => props.onSelect(props.slot as string, opt.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault()
                    props.onSelect(props.slot as string, opt.id)
                  }
                }}
              >
                <div className="option-row-media">
                  <ExercisePhotoViewer
                    dbId={media?.dbId ?? ""}
                    exerciseName={opt.name}
                    variant="thumbnail"
                  />
                  <div className="option-body">
                    <div className="option-top">
                      <span className="option-name">
                        {opt.name}
                        {opt.isCustom && <span className="pill pill-hi" style={{ marginLeft: 6 }}>Своё</span>}
                      </span>
                      <span className="option-badge">
                        {selected ? "✓ Выбрано" : "Выбрать"}
                      </span>
                    </div>
                    <div className="option-stats">
                      <span>
                        {opt.sets} × {opt.reps}
                      </span>
                      <span>Отдых {formatRest(opt.rest)}</span>
                      <span>RIR {opt.rir}</span>
                      <span>{weightGuide}</span>
                    </div>
                    <div className="option-cue">{opt.cue}</div>
                    {opt.isCustom && (
                      <button
                        type="button"
                        className="btn-danger-link"
                        onClick={(ev) => {
                          ev.stopPropagation()
                          props.onDeleteCustom(opt.id, props.slot as string)
                        }}
                      >
                        Удалить своё упражнение
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className="custom-ex-section">
          {!adding ? (
            <button
              type="button"
              className="btn-secondary"
              style={{ width: "100%" }}
              onClick={() => setAdding(true)}
            >
              + Добавить своё упражнение в этот слот
            </button>
          ) : (
            <div className="custom-ex-form">
              <div className="detail-block-title" style={{ marginBottom: 8 }}>
                Новое упражнение
              </div>
              <div className="field">
                <label htmlFor="cx-name">Название</label>
                <input
                  id="cx-name"
                  type="text"
                  placeholder="Например: Жим в Хаммере на нижнюю грудь"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="edit-grid">
                <div className="field">
                  <label htmlFor="cx-sets">Подходы</label>
                  <input
                    id="cx-sets"
                    type="number"
                    min={1}
                    max={8}
                    value={sets}
                    onChange={(e) => setSets(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cx-reps">Повторы</label>
                  <input
                    id="cx-reps"
                    type="text"
                    value={reps}
                    onChange={(e) => setReps(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cx-rest">Отдых (сек)</label>
                  <input
                    id="cx-rest"
                    type="number"
                    min={30}
                    max={300}
                    step={15}
                    value={rest}
                    onChange={(e) => setRest(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cx-rir">RIR</label>
                  <input
                    id="cx-rir"
                    type="text"
                    value={rir}
                    onChange={(e) => setRir(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cx-unit">Единица веса</label>
                  <select
                    id="cx-unit"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                  >
                    <option value="кг">кг</option>
                    <option value="кг ×2">кг ×2 (гантели)</option>
                    <option value="свой вес">свой вес</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="cx-muscle">Главная мышца</label>
                  <select
                    id="cx-muscle"
                    value={primaryMuscle}
                    onChange={(e) => setPrimaryMuscle(e.target.value as MuscleKey)}
                  >
                    {MUSCLE_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {MUSCLE_LABELS_RU[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field" style={{ marginTop: 8 }}>
                <label htmlFor="cx-cue">Подсказка по технике</label>
                <input
                  id="cx-cue"
                  type="text"
                  placeholder="Лопатки сведены, плавное опускание..."
                  value={cue}
                  onChange={(e) => setCue(e.target.value)}
                />
              </div>
              <div className="day-footer-actions">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={name.trim().length === 0}
                  onClick={handleCreateCustom}
                >
                  Добавить и выбрать
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setAdding(false)}
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
