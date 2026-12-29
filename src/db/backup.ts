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
      app: "fitlyhub",
      exportedAt: new Date().toISOString(),
      ...state,
    },
    null,
    2,
  )
}

export function downloadBackupFile(state: AppState): string {
  const filename = `fitlyhub-backup-${todayIsoDate()}.json`
  const blob = new Blob([serializeBackup(state)], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
  return filename
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function parseBackupJson(rawText: string): BackupImportResult | BackupImportError {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return { ok: false, error: "Файл не является корректным JSON." }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: "Неверная структура файла бэкапа." }
  }

  if (
    parsed.app !== undefined &&
    parsed.app !== "fitlyhub" &&
    parsed.app !== "fullbody-pro"
  ) {
    return { ok: false, error: "Неизвестный формат бэкапа (ожидается FitlyHub)." }
  }

  if (!isPlainObject(parsed.profiles)) {
    return { ok: false, error: "В бэкапе отсутствует корректный раздел profiles." }
  }

  const hasValidProfile =
    isPlainObject(parsed.profiles.dima) ||
    isPlainObject(parsed.profiles.me) ||
    isPlainObject(parsed.profiles.zhenya)
  if (!hasValidProfile) {
    return {
      ok: false,
      error: "В бэкапе отсутствуют данные профилей (ожидается dima или zhenya).",
    }
  }

  const state = sanitizeAppState(parsed)
  return { ok: true, state }
}
