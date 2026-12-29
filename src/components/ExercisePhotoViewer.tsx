import { useEffect, useMemo, useState } from "react"
import { getExerciseAnimUrl, getExerciseThumbUrl } from "../data/exercise-media"
import { IconDumbbell, IconPause, IconPlay } from "./Icons"

export interface ExercisePhotoViewerProps {
  dbId: string
  exerciseName: string
  variant?: "full" | "thumbnail"
  tempo?: string
  tempoPhases?: [number, number, number]
  breathing?: string
}

interface TempoSegment {
  key: "ecc" | "pause" | "con"
  label: string
  sec: number
}

function formatPhaseSec(sec: number): string {
  return Number.isInteger(sec) ? String(sec) : String(sec).replace(".", ",")
}

function prefersAutoPlay(): boolean {
  return (
    typeof window === "undefined" ||
    !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  )
}

export function ExercisePhotoViewer(props: ExercisePhotoViewerProps) {
  const variant = props.variant ?? "full"
  const [playing, setPlaying] = useState(prefersAutoPlay)
  const [failed, setFailed] = useState(false)
  const [activePhaseIdx, setActivePhaseIdx] = useState(0)

  const ecc = props.tempoPhases?.[0]
  const pause = props.tempoPhases?.[1]
  const con = props.tempoPhases?.[2]

  const tempoSegments = useMemo<TempoSegment[]>(() => {
    if (ecc === undefined || pause === undefined || con === undefined) return []
    const items: TempoSegment[] = [
      { key: "ecc", label: `Опускание ${formatPhaseSec(ecc)}с`, sec: Math.max(0.5, ecc) },
    ]
    if (pause > 0) {
      items.push({ key: "pause", label: `Пауза ${formatPhaseSec(pause)}с`, sec: pause })
    }
    items.push({
      key: "con",
      label: `Подъём ${formatPhaseSec(con)}с`,
      sec: Math.max(0.5, con),
    })
    return items
  }, [ecc, pause, con])

  useEffect(() => {
    setFailed(false)
    setPlaying(prefersAutoPlay())
    setActivePhaseIdx(0)
  }, [props.dbId])

  useEffect(() => {
    setActivePhaseIdx(0)
  }, [ecc, pause, con])

  useEffect(() => {
    if (variant !== "full" || !playing || tempoSegments.length === 0) return
    const current = tempoSegments[activePhaseIdx % tempoSegments.length]
    const durationMs = Math.max(450, Math.round(current.sec * 1000))
    const timer = window.setTimeout(() => {
      setActivePhaseIdx((prev) => (prev + 1) % tempoSegments.length)
    }, durationMs)
    return () => window.clearTimeout(timer)
  }, [variant, playing, activePhaseIdx, tempoSegments])

  const hasPhoto = props.dbId.length > 0 && !failed

  if (variant === "thumbnail") {
    if (!hasPhoto) {
      return (
        <div className="ex-thumb fallback" aria-hidden="true">
          <IconDumbbell size={24} />
        </div>
      )
    }
    return (
      <div className="ex-thumb">
        <img
          src={getExerciseThumbUrl(props.dbId)}
          alt={props.exerciseName}
          loading="lazy"
          onError={() => setFailed(true)}
        />
        <span className="ex-thumb-play" aria-hidden="true">
          <IconPlay size={9} />
        </span>
      </div>
    )
  }

  const currentIdx = tempoSegments.length > 0 ? activePhaseIdx % tempoSegments.length : 0
  const tempoText =
    props.tempo ??
    (props.tempoPhases
      ? `${formatPhaseSec(props.tempoPhases[0])}-${formatPhaseSec(props.tempoPhases[1])}-${formatPhaseSec(props.tempoPhases[2])}`
      : undefined)

  return (
    <div className="photo-viewer">
      <div className="photo-stage">
        {hasPhoto ? (
          <>
            <img
              src={playing ? getExerciseAnimUrl(props.dbId) : getExerciseThumbUrl(props.dbId)}
              alt={`${props.exerciseName} — ${playing ? "анимация техники" : "стоп-кадр"}`}
              className="photo-img"
              onError={() => setFailed(true)}
            />
            <div className="photo-overlay-top">
              <span className={`photo-phase-badge ${playing ? "live" : ""}`}>
                {playing ? "Анимация · Плавно" : "Стоп-кадр"}
              </span>
              <button
                type="button"
                className="photo-toggle-btn"
                onClick={() => setPlaying((prev) => !prev)}
                aria-label={playing ? "Остановить анимацию" : "Запустить анимацию"}
              >
                {playing ? <IconPause size={14} /> : <IconPlay size={14} />}
                <span>{playing ? "Пауза" : "Анимация"}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="photo-fallback">
            <IconDumbbell size={44} />
            <span>
              {props.dbId.length > 0
                ? "Анимация недоступна офлайн"
                : "Своё упражнение (без анимации)"}
            </span>
          </div>
        )}
      </div>

      {tempoSegments.length > 0 && (
        <div className="tempo-bar-card">
          <div className="tempo-bar-head">
            <span className="tempo-label">Темп: {tempoText}</span>
            <span className="tempo-phase-hint">
              {playing ? tempoSegments[currentIdx].label : "На паузе"}
            </span>
          </div>
          <div className="tempo-track" role="status" aria-live="off">
            {tempoSegments.map((seg, idx) => (
              <div
                key={seg.key}
                className={`tempo-seg ${playing && idx === currentIdx ? "active" : ""}`}
                style={{ flex: seg.sec }}
              >
                {seg.label}
              </div>
            ))}
          </div>
          {props.breathing && <div className="tempo-breath">{props.breathing}</div>}
        </div>
      )}
    </div>
  )
}
