import 'server-only'

import { createSparqlEndpointOverview } from '@/providers/spec/overview'
import { GENERIC_LABEL } from './config'

export const getGenericEndpointOverview = createSparqlEndpointOverview({
  label: GENERIC_LABEL,
  provider: 'generic',
  totalTriplesKey: 'total-triples'
})
