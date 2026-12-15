import 'server-only'

import { getProviderConfig } from '@/lib/runtime/config'
import { createHttpSparqlTransport } from '@/lib/sparql/http-transport'
import { GRAPH_FORMATS, TABULAR_FORMATS } from '@/lib/sparql/negotiation'

export const virtuosoSparqlTransport = createHttpSparqlTransport({
  connection: (req) => {
    const value = getProviderConfig('virtuoso')
    return {
      label: 'Virtuoso',
      endpoint: value.SPARQL_ENDPOINT,
      timeoutMs: req.timeoutMs ?? value.SPARQL_TIMEOUT_MS
    }
  },
  body: 'raw',
  graphFormats: GRAPH_FORMATS,
  unknownKindFormats: TABULAR_FORMATS,
  // No update branch: updates go through ISQL elsewhere, and an update
  // request is sent as a plain query (pinned by the transport tests).
  supportsUpdate: false
})
