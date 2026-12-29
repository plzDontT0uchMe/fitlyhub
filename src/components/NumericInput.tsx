import { useEffect, useRef, useState } from "react"

export interface NumericInputProps {
  value: number | null
  onChange: (val: number | null) => void
  allowDecimal?: boolean
  placeholder?: string
  className?: string
  ariaLabel?: string
  inputMode?: "decimal" | "numeric"
  id?: string
}

function sanitizeDecimalRaw(raw: string): string {
  let seenSeparator = false
  let result = ""
  for (const ch of raw) {
    if (ch >= "0" && ch <= "9") {
      result += ch
    } else if ((ch === "." || ch === ",") && !seenSeparator) {
      seenSeparator = true
      result += ch
    }
  }
  return result
}

export function NumericInput(props: NumericInputProps) {
  const allowDecimal = props.allowDecimal ?? true
  const [focused, setFocused] = useState(false)
  const [rawText, setRawText] = useState("")
  const lastEmittedRef = useRef<number | null>(props.value)

  useEffect(() => {
    if (props.value !== lastEmittedRef.current) {
      lastEmittedRef.current = props.value
      if (focused) {
        setRawText(props.value !== null ? String(props.value) : "")
      }
    }
  }, [props.value, focused])

  const emitValue = (next: number | null) => {
    lastEmittedRef.current = next
    props.onChange(next)
  }

  const displayValue = focused
    ? rawText
    : props.value !== null
      ? String(props.value)
      : ""

  const handleFocus = () => {
    lastEmittedRef.current = props.value
    setRawText(props.value !== null ? String(props.value) : "")
    setFocused(true)
  }

  const handleChange = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = ev.target.value

    if (!allowDecimal) {
      const digits = incoming.replace(/[^0-9]/g, "")
      setRawText(digits)
      if (digits === "") {
        emitValue(null)
        return
      }
      const parsedInt = parseInt(digits, 10)
      if (Number.isFinite(parsedInt) && parsedInt >= 0) {
        emitValue(parsedInt)
      }
      return
    }

    const cleaned = sanitizeDecimalRaw(incoming)
    setRawText(cleaned)
    if (cleaned === "") {
      emitValue(null)
      return
    }
    if (cleaned.endsWith(".") || cleaned.endsWith(",")) {
      return
    }
    const parsed = Number(cleaned.replace(",", "."))
    if (Number.isFinite(parsed) && parsed >= 0) {
      emitValue(Math.round(parsed * 10) / 10)
    }
  }

  const handleBlur = () => {
    setFocused(false)
    const trimmed = rawText.trim()
    if (!trimmed) {
      emitValue(null)
      return
    }
    if (!allowDecimal) {
      const digits = trimmed.replace(/[^0-9]/g, "")
      if (!digits) {
        emitValue(null)
        return
      }
      const parsedInt = parseInt(digits, 10)
      emitValue(Number.isFinite(parsedInt) && parsedInt >= 0 ? parsedInt : null)
      return
    }
    const parsed = Number(trimmed.replace(",", "."))
    if (!Number.isFinite(parsed) || parsed < 0) {
      emitValue(null)
      return
    }
    emitValue(Math.round(parsed * 10) / 10)
  }

  return (
    <input
      id={props.id}
      type="text"
      inputMode={props.inputMode ?? (allowDecimal ? "decimal" : "numeric")}
      className={props.className}
      aria-label={props.ariaLabel}
      placeholder={props.placeholder}
      value={displayValue}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  )
}
