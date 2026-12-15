import 'server-only'

import type { DownloadFormat } from '@/lib/runtime/contracts'
import { createHttpSparqlTransport } from '@/lib/sparql/http-transport'

const SPEC_GRAPH_FORMATS: readonly DownloadFormat[] = [
  { label: 'Turtle', mime: 'text/turtle', extension: 'ttl' },
  { label: 'N-Triples', mime: 'application/n-triples', extension: 'nt' },
  { label: 'RDF/XML', mime: 'application/rdf+xml', extension: 'rdf' }
]

export interface SpecConnection {
  label: string
  endpoint: string
  timeoutMs: number
}

export interface SpecSparqlTransportOptions {
  resolveConnection(): SpecConnection
}

export function createSpecSparqlTransport(options: SpecSparqlTransportOptions) {
  return createHttpSparqlTransport({
    connection: () => options.resolveConnection(),
    body: 'raw',
    graphFormats: SPEC_GRAPH_FORMATS,
    unknownKindFormats: [],
    supportsUpdate: true
  })
}
