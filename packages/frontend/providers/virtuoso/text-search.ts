'use server'

import { tryCatch } from '@/lib/result'
import { finalizeSuggestions } from '@/lib/sparql/suggestions'
import type { ResourceSuggestion } from '@/types'
import { virtuosoSparqlTransport } from './sparql'

export async function getResourceSuggestions(
  searchTerm: string
): Promise<ResourceSuggestion[]> {
  if (!searchTerm || searchTerm.length < 2) {
    return []
  }

  const result = await tryCatch(async () => {
    const escapedTerm = searchTerm
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "''")
      .replace(/"/g, '\\"')

    const query = `
      DEFINE input:same-as "SAME_AS_OFF"
      SELECT ?resource,
         (bif:search_excerpt (bif:vector ('${escapedTerm}'), ?o)) AS ?excerpt,
         ?sc,
         ?graph
      WHERE {
        GRAPH ?graph {
          ?resource ?p ?o .
          ?o bif:contains '"${escapedTerm}"' OPTION (score ?sc) .
        }
      }
      ORDER BY DESC(?sc)
      LIMIT 30
    `

    return virtuosoSparqlTransport.execute(query)
  })

  if (!result.success) {
    console.error('Error fetching resource suggestions:', result.error)
    return []
  }

  if (result.data?.kind !== 'bindings') {
    return []
  }

  return finalizeSuggestions(
    result.data.bindings.map((binding) => ({
      id: '',
      resource: binding.resource?.value || '',
      excerpt: binding.excerpt?.value || '',
      score: parseFloat(binding.sc?.value || '0'),
      rank: 0,
      graph: binding.graph?.value || ''
    }))
  )
}
