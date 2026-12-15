import 'server-only'

import {
  createSparqlEndpointOverview,
  QLEVER_PARITY_TOTAL_TRIPLES_KEY
} from '@/providers/spec/overview'

export const getOxigraphEndpointOverview = createSparqlEndpointOverview({
  label: 'Oxigraph',
  provider: 'oxigraph',
  totalTriplesKey: QLEVER_PARITY_TOTAL_TRIPLES_KEY
})
