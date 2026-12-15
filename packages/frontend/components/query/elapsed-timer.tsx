'use client'

import { useEffect, useState } from 'react'

export function ElapsedTimer({ startedAt }: { startedAt: number }) {
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    const intervalId = setInterval(() => {
      setElapsed(performance.now() - startedAt)
    }, 50)

    return () => clearInterval(intervalId)
  }, [startedAt])

  return (
    <div className="text-sm text-muted-foreground">
      {(elapsed / 1000).toFixed(2)}s
    </div>
  )
}
