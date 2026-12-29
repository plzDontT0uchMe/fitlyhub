import { useEffect, useRef, useState } from "react"
import { IconClock, IconClose } from "./Icons"

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext
  }
}

export interface RestTimerState {
  endTime: number
  totalSec: number
  label: string
}

export interface RestTimerBarProps {
  timer: RestTimerState | null
  soundEnabled?: boolean
  onAdjust: (deltaSec: number) => void
  onStop: () => void
}

let sharedAudioCtx: AudioContext | null = null

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null
  const AudioCtx = window.AudioContext ?? window.webkitAudioContext
  if (!AudioCtx) return null
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new AudioCtx()
  }
  return sharedAudioCtx
}

export function unlockTimerAudio(): void {
  try {
    const ctx = getSharedAudioContext()
    if (ctx && ctx.state !== "running") {
      void ctx.resume()
    }
  } catch {
    // Web Audio may be blocked without user gesture
  }
}

export function playMilestoneChime(): void {
  try {
    const ctx = getSharedAudioContext()
    if (!ctx) return
    if (ctx.state !== "running") {
      void ctx.resume()
    }
    const notes: Array<{ freq: number; offset: number; duration: number }> = [
      { freq: 523.25, offset: 0, duration: 0.22 },
      { freq: 659.25, offset: 0.16, duration: 0.26 },
      { freq: 783.99, offset: 0.34, duration: 0.36 },
    ]
    for (const note of notes) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.value = note.freq
      const startAt = ctx.currentTime + note.offset
      gain.gain.setValueAtTime(0.001, startAt)
      gain.gain.linearRampToValueAtTime(0.11, startAt + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + note.duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(startAt)
      osc.stop(startAt + note.duration + 0.02)
    }
  } catch {
    // Web Audio may be blocked without user gesture
  }
  try {
    if (navigator.vibrate) {
      navigator.vibrate([120, 70, 140])
    }
  } catch {
    // Ignore unsupported vibration
  }
}

function playFinishBeep(): void {
  try {
    const ctx = getSharedAudioContext()
    if (!ctx) return
    if (ctx.state !== "running") {
      void ctx.resume()
    }
    for (const offset of [0, 0.22]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.14, ctx.currentTime + offset)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.18)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(ctx.currentTime + offset)
      osc.stop(ctx.currentTime + offset + 0.19)
    }
  } catch {
    // Web Audio may be blocked without user gesture
  }
  try {
    if (navigator.vibrate) {
      navigator.vibrate([180, 90, 180])
    }
  } catch {
    // Ignore unsupported vibration
  }
}

export function RestTimerBar(props: RestTimerBarProps) {
  const [remainingSec, setRemainingSec] = useState(0)
  const beepedEndRef = useRef<number | null>(null)
  const soundEnabledRef = useRef(props.soundEnabled !== false)
  soundEnabledRef.current = props.soundEnabled !== false

  useEffect(() => {
    if (!props.timer) {
      setRemainingSec(0)
      beepedEndRef.current = null
      return
    }

    const activeTimer = props.timer
    const sync = () => {
      const now = Date.now()
      const left = Math.ceil((activeTimer.endTime - now) / 1000)
      const clamped = Math.max(0, left)
      setRemainingSec(clamped)
      if (clamped === 0 && beepedEndRef.current !== activeTimer.endTime) {
        beepedEndRef.current = activeTimer.endTime
        if (now - activeTimer.endTime < 3000 && soundEnabledRef.current) {
          playFinishBeep()
        }
      }
    }

    sync()
    const interval = window.setInterval(sync, 250)
    const onVisibility = () => {
      if (document.visibilityState === "visible") sync()
    }
    document.addEventListener("visibilitychange", onVisibility)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [props.timer])

  if (!props.timer) return null

  const done = remainingSec <= 0
  const mins = Math.floor(remainingSec / 60)
  const secs = remainingSec % 60
  const clockStr = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
  const pct =
    props.timer.totalSec > 0
      ? Math.max(0, Math.min(100, (remainingSec / props.timer.totalSec) * 100))
      : 0

  return (
    <div className={`timer-bar visible ${done ? "done" : ""}`} role="status" aria-live="polite">
      <div className="timer-progress-track">
        <div className="timer-progress-fill" style={{ width: `${done ? 100 : pct}%` }} />
      </div>
      <div className="timer-content">
        <div className="timer-info">
          <span className="timer-lbl">
            <IconClock size={13} className="timer-lbl-ico" />
            <span>
              {done ? "Отдых завершён — можно к подходу!" : `Отдых · ${props.timer.label}`}
            </span>
          </span>
          <span className="timer-clock">{clockStr}</span>
        </div>
        <div className="timer-btns">
          <button type="button" className="t-btn" onClick={() => props.onAdjust(-15)}>
            −15с
          </button>
          <button type="button" className="t-btn" onClick={() => props.onAdjust(15)}>
            +15с
          </button>
          <button
            type="button"
            className="t-btn t-btn-icon"
            onClick={props.onStop}
            aria-label="Закрыть таймер"
          >
            <IconClose size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
