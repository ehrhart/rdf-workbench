import 'server-only'

import { getProviderConfig } from '@/lib/runtime/config'
import { createSpecSparqlTransport } from '@/providers/spec/sparql'

export const oxigraphSparqlTransport = createSpecSparqlTransport({
  resolveConnection: () => {
    const value = getProviderConfig('oxigraph')
    return {
      label: 'Oxigraph',
      endpoint: value.SPARQL_ENDPOINT,
      timeoutMs: value.SPARQL_TIMEOUT_MS
    }
  }
})
