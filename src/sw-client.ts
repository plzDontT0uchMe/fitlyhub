import type { SwCacheStatus } from "./types/models"

type StatusListener = (status: SwCacheStatus) => void

const listeners = new Set<StatusListener>()
let latestStatus: SwCacheStatus = {
  cached: 0,
  total: 0,
  ready: false,
  warming: false,
}

function emitStatus(next: SwCacheStatus): void {
  latestStatus = next
  for (const listener of listeners) {
    listener(next)
  }
}

export function subscribeSwStatus(listener: StatusListener): () => void {
  listeners.add(listener)
  listener(latestStatus)
  return () => {
    listeners.delete(listener)
  }
}

function getActiveWorker(): ServiceWorker | null {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null
  }
  return navigator.serviceWorker.controller
}

async function resolveActiveWorker(timeoutMs = 2000): Promise<ServiceWorker | null> {
  const controller = getActiveWorker()
  if (controller) return controller
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null
  }
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.getRegistration(),
      new Promise<undefined>((resolve) => {
        setTimeout(() => resolve(undefined), timeoutMs)
      }),
    ])
    return reg?.active ?? null
  } catch {
    return null
  }
}

export async function requestSwCacheStatus(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return
  }
  const active = await resolveActiveWorker(2000)
  if (!active) return
  try {
    active.postMessage({ type: "GET_CACHE_STATUS" })
  } catch {
    // SW not ready yet
  }
}

export async function requestWarmSwImages(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return
  }
  const active = await resolveActiveWorker(2000)
  if (!active) {
    emitStatus({ ...latestStatus, warming: false })
    return
  }
  emitStatus({ ...latestStatus, warming: true })
  try {
    active.postMessage({ type: "WARM_IMAGES" })
  } catch {
    emitStatus({ ...latestStatus, warming: false })
  }
}

export function registerAppServiceWorker(): void {
  if (typeof window === "undefined") return

  try {
    if (navigator.storage && typeof navigator.storage.persist === "function") {
      void navigator.storage.persist()
    }
  } catch {
    // Ignore storage persistence errors
  }

  if (!("serviceWorker" in navigator)) return

  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    const data: unknown = event.data
    if (typeof data !== "object" || data === null) return
    const record = data as Record<string, unknown>
    if (record.type !== "SW_IMAGES_PROGRESS") return
    const cached = typeof record.cached === "number" ? record.cached : 0
    const total = typeof record.total === "number" ? record.total : 0
    const warming = record.warming === true
    emitStatus({
      cached,
      total,
      ready: total > 0 && cached >= total,
      warming,
    })
  })

  const registerNow = async () => {
    try {
      const reg = await navigator.serviceWorker.register("./sw.js", {
        scope: "./",
      })
      if (reg.waiting) {
        reg.waiting.postMessage({ type: "SKIP_WAITING" })
      }
      reg.addEventListener("updatefound", () => {
        const installing = reg.installing
        if (!installing) return
        installing.addEventListener("statechange", () => {
          if (installing.state === "activated") {
            void requestSwCacheStatus()
          }
        })
      })
      await requestSwCacheStatus()
    } catch {
      // Dev mode or unsupported context
    }
  }

  if (document.readyState === "complete") {
    void registerNow()
  } else {
    window.addEventListener(
      "load",
      () => {
        void registerNow()
      },
      { once: true },
    )
  }
}
