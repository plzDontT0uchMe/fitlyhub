import { useEffect, useState } from "react"
import { getExerciseImageUrl } from "../data/exercise-media"

type ViewerMode = "start" | "peak" | "auto"

interface ExercisePhotoViewerProps {
  dbId: string
  exerciseName: string
  variant?: "full" | "thumbnail"
}

export function ExercisePhotoViewer(props: ExercisePhotoViewerProps) {
  const variant = props.variant ?? "full"
  const [mode, setMode] = useState<ViewerMode>("auto")
  const [autoFrame, setAutoFrame] = useState<0 | 1>(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [props.dbId])

  useEffect(() => {
    if (variant !== "full" || mode !== "auto" || !props.dbId) return
    const timer = window.setInterval(() => {
      setAutoFrame((prev) => (prev === 0 ? 1 : 0))
    }, 1100)
    return () => window.clearInterval(timer)
  }, [variant, mode, props.dbId])

  const activeFrame: 0 | 1 =
    variant === "thumbnail" ? 0 : mode === "start" ? 0 : mode === "peak" ? 1 : autoFrame

  const hasPhoto = props.dbId.length > 0 && !failed

  if (variant === "thumbnail") {
    if (!hasPhoto) {
      return (
        <div className="ex-thumb fallback" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="28" height="28">
            <rect x="8" y="21" width="32" height="6" rx="3" fill="currentColor" opacity="0.55" />
            <rect x="11" y="13" width="6" height="22" rx="3" fill="currentColor" />
            <rect x="31" y="13" width="6" height="22" rx="3" fill="currentColor" />
          </svg>
        </div>
      )
    }
    return (
      <div className="ex-thumb">
        <img
          src={getExerciseImageUrl(props.dbId, 0)}
          alt={props.exerciseName}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      </div>
    )
  }

  return (
    <div className="photo-viewer">
      <div className="photo-stage">
        {hasPhoto ? (
          <>
            <img
              src={getExerciseImageUrl(props.dbId, activeFrame)}
              alt={`${props.exerciseName} — ${activeFrame === 0 ? "Старт" : "Пик"}`}
              className="photo-img"
              onError={() => setFailed(true)}
            />
            <span className="photo-phase-badge">
              {activeFrame === 0 ? "1 · Старт" : "2 · Пик"}
            </span>
          </>
        ) : (
          <div className="photo-fallback">
            <svg viewBox="0 0 96 64" width="76" height="52" aria-hidden="true">
              <rect x="16" y="28" width="64" height="8" rx="4" fill="currentColor" opacity="0.45" />
              <rect x="22" y="14" width="10" height="36" rx="4" fill="currentColor" />
              <rect x="64" y="14" width="10" height="36" rx="4" fill="currentColor" />
              <rect x="10" y="20" width="8" height="24" rx="3" fill="currentColor" opacity="0.7" />
              <rect x="78" y="20" width="8" height="24" rx="3" fill="currentColor" opacity="0.7" />
            </svg>
            <span>Свое упражнение (без фото)</span>
          </div>
        )}
      </div>

      {hasPhoto && (
        <div className="photo-controls" role="group" aria-label="Фаза движения">
          <button
            type="button"
            className={`photo-ctrl-btn ${mode === "start" ? "active" : ""}`}
            onClick={() => setMode("start")}
          >
            Старт
          </button>
          <button
            type="button"
            className={`photo-ctrl-btn ${mode === "peak" ? "active" : ""}`}
            onClick={() => setMode("peak")}
          >
            Пик
          </button>
          <button
            type="button"
            className={`photo-ctrl-btn ${mode === "auto" ? "active" : ""}`}
            onClick={() => setMode("auto")}
          >
            Авто ↻
          </button>
        </div>
      )}
    </div>
  )
}
