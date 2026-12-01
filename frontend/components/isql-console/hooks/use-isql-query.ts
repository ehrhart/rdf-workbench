'use client'

import type { DownloadRequest } from '@/components/query/query-workbench'
import { useQueryRunner } from '@/components/query/use-query-runner'
import { downloadBlob } from '@/lib/client/http'

export type SqlQueryRow = Record<string, unknown>

export type SqlStatementStatus = 'success' | 'error'

export interface SqlStatementResult {
  statement: string
  rows: SqlQueryRow[]
  rowCount: number
  status: SqlStatementStatus
  errorMessage?: string
  errorCode?: string
}

interface IsqlResponseBody {
  results?: SqlQueryRow[]
  statements?: SqlStatementResult[]
  error?: string
  hasErrors?: boolean
  errorMessage?: string
}

export function useIsqlQuery() {
  const { executeQuery, abortQuery } = useQueryRunner<SqlStatementResult[]>(
    async (query, signal) => {
      const response = await fetch('/api/isql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ query }),
        signal
      })

      const payload = (await response.json()) as IsqlResponseBody

      if (!response.ok) {
        const message = payload?.error || 'ISQL query failed'
        throw new Error(message)
      }

      return Array.isArray(payload.statements) && payload.statements.length > 0
        ? payload.statements
        : [
            {
              statement: query.trim() || 'Statement 1',
              rows: Array.isArray(payload.results) ? payload.results : [],
              rowCount: Array.isArray(payload.results)
                ? payload.results.length
                : 0,
              status: (payload.hasErrors
                ? 'error'
                : 'success') as SqlStatementStatus,
              errorMessage: payload.errorMessage
            }
          ]
    }
  )

  const downloadResults = (request: DownloadRequest<SqlStatementResult[]>) => {
    const payload = request.results
    if (!payload || payload.length === 0) return

    const jsonString = JSON.stringify(payload, null, 2)
    downloadBlob(
      new Blob([jsonString], { type: request.format ?? 'application/json' }),
      request.filename || 'isql-results.json'
    )
  }

  return { executeQuery, downloadResults, abortQuery }
}
