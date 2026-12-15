'use client'

import { useCallback, useMemo, useState } from 'react'
import { usePoll } from '@/hooks/use-poll'
import { readJsonOrThrow } from '@/lib/client/http'
import { type ImportJob, normalizeJob } from '@/lib/import/bulk-load-jobs'
import { tryCatch } from '@/lib/result'
import type { BulkLoadJobsResponse } from '@/types/import'

export function useImportJobs() {
  const [jobs, setJobs] = useState<ImportJob[]>([])

  const fetchJobs = useCallback(async () => {
    const result = await tryCatch(async () => {
      const response = await fetch('/api/import')
      return readJsonOrThrow<BulkLoadJobsResponse>(
        response,
        "Couldn't load import jobs."
      )
    })

    if (!result.success) {
      console.warn('Error fetching import jobs:', result.error)
      return
    }

    const rawJobs = Array.isArray(result.data.jobs) ? result.data.jobs : []
    setJobs(rawJobs.map((job) => normalizeJob(job)))
  }, [])

  usePoll(fetchJobs, 5000)

  const sortedJobs = useMemo(
    () =>
      [...jobs].sort((a, b) => {
        const aTime = a.started ? new Date(a.started).getTime() : 0
        const bTime = b.started ? new Date(b.started).getTime() : 0
        return bTime - aTime
      }),
    [jobs]
  )

  return { fetchJobs, sortedJobs }
}
