import type { AppState } from "../types/models"
import { sanitizeAppState, todayIsoDate } from "./storage"

export interface BackupImportResult {
  ok: true
  state: AppState
}

export interface BackupImportError {
  ok: false
  error: string
}

export function serializeBackup(state: AppState): string {
  return JSON.stringify(
    {
      app: "fullbody-pro",
      exportedAt: new Date().toISOString(),
      ...state,
    },
    null,
    2,
  )
}

export function downloadBackupFile(state: AppState): string {
  const filename = `fullbody-pro-backup-${todayIsoDate()}.json`
  const blob = new Blob([serializeBackup(state)], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
  return filename
}

export function parseBackupJson(rawText: string): BackupImportResult | BackupImportError {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return { ok: false, error: "Файл не является корректным JSON." }
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: "Неверная структура файла бэкапа." }
  }

  const record = parsed as Record<string, unknown>
  if (typeof record.profiles !== "object" || record.profiles === null) {
    return { ok: false, error: "В бэкапе отсутствует раздел profiles." }
  }

  const state = sanitizeAppState(record)
  return { ok: true, state }
}
