import { useEffect, useState } from 'react'

export function useElapsedSeconds(startedAt: string | null): number {
  const [elapsedSeconds, setElapsedSeconds] = useState(0)

  useEffect(() => {
    if (!startedAt) {
      setElapsedSeconds(0)
      return
    }
    const tick = () =>
      setElapsedSeconds(
        Math.max(0, Math.round((Date.now() - Date.parse(startedAt)) / 1000))
      )
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [startedAt])

  return elapsedSeconds
}
