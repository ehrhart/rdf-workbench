'use client'

import { Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { getMonitoredQueries } from '@/app/(dashboard)/monitor/queries/actions'
import { Badge } from '@/components/ui/badge'
import { usePoll } from '@/hooks/use-poll'

export function QueryActivity() {
  const [count, setCount] = useState<number>(0)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await getMonitoredQueries()
      setCount(data.filter((query) => query.state === 'RUNNING').length)
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't load running queries."
      )
    }
  }, [])

  usePoll(load, 1000)

  if (error || count === 0) return null

  return (
    <Badge asChild variant="secondary" className="text-foreground shadow-sm">
      <Link href="/monitor/queries" className="flex items-center gap-3">
        <span className="relative flex h-2.5 w-2.5 items-center justify-center">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500/50" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
        </span>
        <span className="text-xs font-semibold tracking-tight">
          {count === 1 ? '1 query running' : `${count} queries running`}
        </span>
        <Loader2 className="h-3.5 w-3.5 text-primary/90 transition-transform animate-spin" />
      </Link>
    </Badge>
  )
}
