'use client'

import { useQueryRunner } from '@/components/query/use-query-runner'
import { downloadBlob } from '@/lib/client/http'
import { detectQueryKind } from '@/lib/sparql/kind'
import { normalizeSparqlJsonResult } from '@/lib/sparql/results'
import type { SparqlQueryResult } from '@/types'

interface DownloadRequest {
  query?: string
  format: string
  filename?: string
  results?: SparqlQueryResult | null
}

async function parseUpdateResponse(
  response: Response
): Promise<SparqlQueryResult> {
  if (response.status === 204) return { kind: 'boolean', value: true }
  return normalizeSparqlJsonResult(await response.json())
}

async function parseQueryResponse(
  response: Response
): Promise<SparqlQueryResult> {
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
  const mime = contentType.split(';')[0].trim()
  if (mime && !mime.includes('json')) {
    return { kind: 'graph', value: await response.text(), format: mime }
  }
  return normalizeSparqlJsonResult(await response.json())
}

export function useSparqlQuery(endpoint: string) {
  const { executeQuery, abortQuery } = useQueryRunner<SparqlQueryResult>(
    async (query, signal) => {
      const isUpdate = detectQueryKind(query) === 'update'
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': isUpdate
            ? 'application/sparql-update'
            : 'application/sparql-query',
          Accept:
            'application/sparql-results+json, text/turtle, application/n-triples, application/rdf+xml'
        },
        body: query,
        signal
      })

      if (!response.ok) {
        let errorMessage = `SPARQL query failed: ${response.statusText}`
        try {
          const errorData = await response.json()
          if (errorData.error) {
            errorMessage = errorData.error
          }
        } catch {
          // If parsing fails, use the default message
        }
        throw new Error(errorMessage)
      }

      return isUpdate
        ? await parseUpdateResponse(response)
        : await parseQueryResponse(response)
    }
  )

  const downloadResults = async (request: DownloadRequest) => {
    const trimmedQuery = request.query?.trim()
    if (!trimmedQuery) return

    const filename = request.filename?.trim() || 'sparql-results'

    const response = await fetch('/api/console/download', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query: trimmedQuery,
        format: request.format,
        filename,
        results: request.results ?? null
      })
    })

    if (!response.ok) {
      const message = await response.text()
      throw new Error(message || "Couldn't download the results. Try again.")
    }

    downloadBlob(await response.blob(), filename)
  }

  return { executeQuery, downloadResults, abortQuery }
}
