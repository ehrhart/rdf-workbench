import { useEffect } from 'react'

interface UsePollOptions {
  enabled?: boolean
  immediate?: boolean
}

export function usePoll(
  load: () => Promise<void> | void,
  intervalMs: number,
  options: UsePollOptions = {}
): void {
  const { enabled = true, immediate = true } = options

  useEffect(() => {
    if (!enabled) return

    if (immediate) {
      void load()
    }

    const intervalId = window.setInterval(() => {
      void load()
    }, intervalMs)

    return () => window.clearInterval(intervalId)
  }, [load, intervalMs, enabled, immediate])
}
