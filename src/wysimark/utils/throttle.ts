export type ThrottledFunction = (() => void) & {
  flush: () => void
  cancel: () => void
}

export function throttle(
  fn: () => void,
  wait: number,
  options: { leading?: boolean; trailing?: boolean; debounceIdle?: boolean; maxWait?: number } = {}
): ThrottledFunction {
  if (options.debounceIdle) {
    return debounceIdle(fn, wait, options.maxWait ?? Math.max(wait * 4, 5000))
  }
  const leading = options.leading ?? true
  const trailing = options.trailing ?? true
  let timeout: number | null = null
  let lastCallTime = 0
  let pending = false

  const invoke = () => {
    lastCallTime = Date.now()
    pending = false
    fn()
  }

  const clearPendingTimeout = () => {
    if (timeout !== null) {
      window.clearTimeout(timeout)
      timeout = null
    }
  }

  const throttled = (() => {
    const now = Date.now()

    if (!lastCallTime && !leading) {
      lastCallTime = now
    }

    const remaining = wait - (now - lastCallTime)
    pending = true

    if (remaining <= 0 || remaining > wait) {
      clearPendingTimeout()
      invoke()
      return
    }

    if (trailing && timeout === null) {
      timeout = window.setTimeout(() => {
        timeout = null
        if (pending) {
          invoke()
        }
      }, remaining)
    }
  }) as ThrottledFunction

  throttled.flush = () => {
    if (!pending) return
    clearPendingTimeout()
    invoke()
  }

  throttled.cancel = () => {
    clearPendingTimeout()
    pending = false
  }

  return throttled
}

/**
 * Debounce trailing work until input pauses, bounded by `maxWait`, and run
 * inside `requestIdleCallback` when available so full-document serialization
 * does not interrupt active typing frames. `flush()` remains synchronous.
 */
export function debounceIdle(
  fn: () => void,
  wait: number,
  maxWait = 5000,
): ThrottledFunction {
  let timer: number | null = null
  let idleId: number | null = null
  let firstPendingAt = 0
  let pending = false

  type IdleWindow = Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
    cancelIdleCallback?: (id: number) => void
  }

  const clearScheduled = () => {
    if (timer !== null) { window.clearTimeout(timer); timer = null }
    if (idleId !== null) {
      ;(window as IdleWindow).cancelIdleCallback?.(idleId)
      idleId = null
    }
  }

  const invoke = () => {
    clearScheduled()
    pending = false
    firstPendingAt = 0
    fn()
  }

  const scheduleIdle = () => {
    timer = null
    if (!pending) return
    const win = window as IdleWindow
    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(() => {
        idleId = null
        if (pending) invoke()
      }, { timeout: 250 })
    } else {
      invoke()
    }
  }

  const debounced = (() => {
    const now = Date.now()
    if (!pending) firstPendingAt = now
    pending = true
    clearScheduled()
    const elapsed = now - firstPendingAt
    const remainingMax = Math.max(0, maxWait - elapsed)
    const delay = Math.min(wait, remainingMax)
    timer = window.setTimeout(scheduleIdle, delay)
  }) as ThrottledFunction

  debounced.flush = () => {
    if (!pending) return
    invoke()
  }

  debounced.cancel = () => {
    clearScheduled()
    pending = false
    firstPendingAt = 0
  }

  return debounced
}
