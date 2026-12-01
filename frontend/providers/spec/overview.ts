import 'server-only'

import type {
  EndpointOverview,
  GraphReader,
  SparqlTransport,
  TriplestoreProvider
} from '@/lib/runtime/contracts'

export interface SparqlEndpointOverviewOptions {
  label: string
  provider: TriplestoreProvider
  /**
   * Stats key the total triple count is reported under. QLever's /stats
   * endpoint names it 'num-triples-normal', and the Oxigraph overview
   * keeps that key (QLEVER_PARITY_TOTAL_TRIPLES_KEY) so dashboard
   * consumers read one shape across providers; the generic overview uses
   * the plainer 'total-triples'.
   */
  totalTriplesKey: string
}

export const QLEVER_PARITY_TOTAL_TRIPLES_KEY = 'num-triples-normal'

export function createSparqlEndpointOverview(
  options: SparqlEndpointOverviewOptions
) {
  const { label, provider, totalTriplesKey } = options
  return async (
    graphs: GraphReader,
    sparql: SparqlTransport
  ): Promise<EndpointOverview> => {
    const [graphList, total] = await Promise.all([
      graphs.listNamedGraphs(),
      sparql.execute(
        'SELECT (COUNT(*) AS ?total) WHERE { ?subject ?predicate ?object }'
      )
    ])
    const totalTriples =
      total.kind === 'bindings'
        ? Number.parseInt(total.bindings[0]?.total?.value ?? '0', 10) || 0
        : 0

    return {
      healthy: true,
      name: label,
      provider,
      totalTriples,
      stats: {
        [totalTriplesKey]: totalTriples,
        'named-graphs': graphList.length
      }
    }
  }
}
