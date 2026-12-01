import 'server-only'

import type {
  DownloadFormat,
  SparqlRequestOptions,
  SparqlTransport
} from '@/lib/runtime/contracts'
import { SparqlTimeoutError } from '@/lib/sparql/errors'
import { TABULAR_FORMATS } from '@/lib/sparql/negotiation'
import { normalizeSparqlJsonResult } from '@/lib/sparql/results'
import type { SparqlQueryResult } from '@/types'

/**
 * One parameterized HTTP SPARQL transport. The three provider transports
 * (spec, virtuoso, qlever) differ only in the flags below; this module
 * owns the shared timeout/abort plumbing, the forwardParams merge, the
 * execute body, the JSON-content-type guard, and the download()
 * pass-through, each written once.
 */

export interface HttpSparqlConnection {
  label: string
  endpoint: string
  timeoutMs: number
}

export interface HttpSparqlTransportOptions {
  /**
   * Resolved per request so request-level timeout overrides stay possible;
   * providers read their runtime config here.
   */
  connection(req: SparqlRequestOptions): HttpSparqlConnection
  /**
   * 'raw' POSTs the query string as the body and appends forwardParams to
   * the endpoint URL. 'form' URL-encodes the query and forwardParams into
   * an application/x-www-form-urlencoded body.
   */
  body: 'raw' | 'form'
  /** Header additions from the request, such as QLever's Query-Id. */
  extraHeaders?(req: SparqlRequestOptions): Record<string, string> | undefined
  /** Formats offered for construct and describe. */
  graphFormats: readonly DownloadFormat[]
  /** Formats offered for every kind other than construct, describe, select. */
  unknownKindFormats: readonly DownloadFormat[]
  /**
   * When true, an update request sends application/sparql-update and
   * answers { kind: 'boolean', value: true } without reading the body.
   * When false, an update is sent as a plain query and parsed as SPARQL
   * JSON results.
   */
  supportsUpdate: boolean
}

async function post(
  options: HttpSparqlTransportOptions,
  connection: HttpSparqlConnection,
  query: string,
  contentType: string,
  accept: string,
  req: SparqlRequestOptions
): Promise<Response> {
  const { endpoint, timeoutMs } = connection
  const signals: AbortSignal[] = []
  if (req.signal) signals.push(req.signal)
  let timeout: ReturnType<typeof setTimeout> | null = null
  let timeoutController: AbortController | null = null
  if (timeoutMs > 0) {
    timeoutController = new AbortController()
    timeout = setTimeout(() => timeoutController?.abort(), timeoutMs)
    signals.push(timeoutController.signal)
  }
  const signal =
    signals.length === 0
      ? undefined
      : signals.length === 1
        ? signals[0]
        : AbortSignal.any(signals)

  const headers: Record<string, string> = {
    Accept: accept,
    'Content-Type': contentType,
    ...(options.extraHeaders?.(req) ?? {})
  }

  try {
    if (options.body === 'form') {
      const body = new URLSearchParams({ query })
      for (const [name, value] of req.forwardParams ?? []) {
        body.append(name, value)
      }
      return await fetch(endpoint, {
        method: 'POST',
        headers,
        body,
        signal,
        cache: 'no-store'
      })
    }

    const url = new URL(endpoint)
    for (const [name, value] of req.forwardParams ?? []) {
      url.searchParams.append(name, value)
    }
    return await fetch(url, {
      method: 'POST',
      headers,
      body: query,
      signal,
      cache: 'no-store'
    })
  } catch (error) {
    if (timeoutController?.signal.aborted) {
      throw new SparqlTimeoutError(timeoutMs)
    }
    throw error
  } finally {
    if (timeout) clearTimeout(timeout)
  }
}

export function createHttpSparqlTransport(
  options: HttpSparqlTransportOptions
): SparqlTransport {
  return {
    async execute(query, req = {}): Promise<SparqlQueryResult> {
      const kind = req.kind
      const isGraph = kind === 'construct' || kind === 'describe'
      const isUpdate = kind === 'update' && options.supportsUpdate
      const contentType =
        options.body === 'form'
          ? 'application/x-www-form-urlencoded'
          : isUpdate
            ? 'application/sparql-update'
            : 'application/sparql-query'
      const connection = options.connection(req)
      const response = await post(
        options,
        connection,
        query,
        contentType,
        isGraph ? 'text/turtle' : 'application/sparql-results+json',
        req
      )
      if (!response.ok) {
        const body = await response.text()
        throw new Error(
          body ||
            `${connection.label} query failed with status ${response.status}`
        )
      }

      if (isUpdate) {
        return { kind: 'boolean', value: true }
      }

      if (isGraph) {
        return {
          kind: 'graph',
          value: await response.text(),
          format: 'text/turtle'
        }
      }

      const responseContentType = response.headers.get('content-type') ?? ''
      if (!responseContentType.includes('json')) {
        throw new Error(
          `Expected SPARQL JSON results but received ${responseContentType || 'no content type'}`
        )
      }

      return normalizeSparqlJsonResult(await response.json())
    },

    download(query, format, req = {}) {
      return post(
        options,
        options.connection(req),
        query,
        options.body === 'form'
          ? 'application/x-www-form-urlencoded'
          : 'application/sparql-query',
        format,
        req
      )
    },

    getDownloadFormats(kind) {
      if (kind === 'construct' || kind === 'describe') {
        return options.graphFormats
      }
      if (kind === 'select') return TABULAR_FORMATS
      return options.unknownKindFormats
    }
  }
}
