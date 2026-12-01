'use client'

import { useRef } from 'react'
import { abortQuery as abortRunningQuery } from '@/app/(dashboard)/monitor/queries/actions'
import { normalizeError } from '@/lib/client/http'
export interface QueryExecution<TResult> {
  data: TResult | null
  error: Error | null
}

export interface QueryExecutor<TResult> {
  executeQuery: (query: string) => Promise<QueryExecution<TResult>>
  abortQuery: () => Promise<void>
}

/**
 * Shared executor skeleton for the query workbench hooks. Call it from
 * inside a hook: it owns the abort controller of one mounted editor. `run`
 * performs the hook's own fetch and parse; an AbortError caught from it
 * reports as 'Query aborted'.
 */
export function useQueryRunner<TResult>(
  run: (query: string, signal: AbortSignal) => Promise<TResult>
): QueryExecutor<TResult> {
  const abortControllerRef = useRef<AbortController | null>(null)

  const executeQuery = async (
    query: string
  ): Promise<QueryExecution<TResult>> => {
    abortControllerRef.current = new AbortController()

    try {
      const data = await run(query, abortControllerRef.current.signal)
      return { data, error: null }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { data: null, error: new Error('Query aborted') }
      }

      return { data: null, error: normalizeError(err) }
    } finally {
      abortControllerRef.current = null
    }
  }

  const abortQuery = async (): Promise<void> => {
    abortControllerRef.current?.abort()

    try {
      await abortRunningQuery()
    } catch {
      // The fetch is already aborted; a failed server-side cancel must not
      // surface as a different error than the abort itself.
    } finally {
      abortControllerRef.current = null
    }
  }

  return { executeQuery, abortQuery }
}
