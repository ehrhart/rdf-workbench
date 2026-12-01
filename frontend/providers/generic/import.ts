import 'server-only'

import { assertSafeSparqlIri, buildLoadQuery } from '@/providers/spec/iri'
import { genericSparqlTransport } from './sparql'

export async function importUrl(url: string, graph?: string): Promise<void> {
  assertSafeSparqlIri(url, 'Source URL')
  if (graph) assertSafeSparqlIri(graph, 'Target graph')

  await genericSparqlTransport.execute(buildLoadQuery(url, graph), {
    kind: 'update'
  })
}
