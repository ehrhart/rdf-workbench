import 'server-only'

import { getProviderConfig } from '@/lib/runtime/config'
import type { DownloadFormat } from '@/lib/runtime/contracts'
import { createHttpSparqlTransport } from '@/lib/sparql/http-transport'

const GRAPH_FORMATS: readonly DownloadFormat[] = [
  { label: 'Turtle', mime: 'text/turtle', extension: 'ttl' },
  { label: 'N-Triples', mime: 'application/n-triples', extension: 'nt' }
]

export const qleverSparqlTransport = createHttpSparqlTransport({
  connection: (req) => {
    const value = getProviderConfig('qlever')
    return {
      label: 'QLever',
      endpoint: value.SPARQL_ENDPOINT,
      timeoutMs: req.timeoutMs ?? value.SPARQL_TIMEOUT_MS
    }
  },
  body: 'form',
  extraHeaders: (req) =>
    req.queryId ? { 'Query-Id': req.queryId } : undefined,
  graphFormats: GRAPH_FORMATS,
  unknownKindFormats: [],
  supportsUpdate: false
})
