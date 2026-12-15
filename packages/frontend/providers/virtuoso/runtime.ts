import 'server-only'

import { buildNavigation } from '@/config/navigation'
import { dereferenceRepository } from '@/lib/dereference/repository'
import { ConnectionError } from '@/lib/errors'
import { localAuthAdapter } from '@/lib/local-auth'
import { registryQueryMonitor, withQueryMonitoring } from '@/lib/query-monitor'
import { tryCatch } from '@/lib/result'
import { getProviderConfig } from '@/lib/runtime/config'
import type {
  FeatureId,
  SparqlTransport,
  WorkbenchRuntime
} from '@/lib/runtime/contracts'
import { computeFeatures } from '@/lib/runtime/features'
import { savedQueryRepository } from '@/lib/saved-queries'
import type { EndpointStats, NamedGraph } from '@/types'
import { createVirtuosoGraphMutations } from './graph-mutations'
import {
  addPrefix,
  deletePrefix,
  getPrefixes,
  updatePrefix
} from './namespaces'
import { executeIsqlCommand } from './odbc-connection'
import { virtuosoSparqlTransport } from './sparql'
import { getResourceSuggestions } from './text-search'

const sparql: SparqlTransport = withQueryMonitoring(
  virtuosoSparqlTransport,
  'provider:virtuoso'
)

const features: ReadonlySet<FeatureId> = computeFeatures(
  'virtuoso',
  process.env
)

const navigation = buildNavigation('virtuoso', features)

async function getNamedGraphs(): Promise<NamedGraph[]> {
  const result = await tryCatch(async () =>
    executeIsqlCommand<
      {
        graph: string
        triples: number
      }[]
    >(
      'SELECT ID_TO_IRI(g) AS graph, COUNT(*) AS triples FROM DB.DBA.RDF_QUAD GROUP BY g'
    )
  )

  if (!result.success) {
    if (result.error instanceof ConnectionError) {
      console.warn(
        'Virtuoso adapter unavailable - returning empty graphs:',
        result.error.message
      )
    } else {
      console.warn('Error fetching named graphs:', result.error)
    }
    return []
  }

  return result.data.map((row) => ({
    uri: row.graph,
    tripleCount: row.triples
  }))
}

async function getEndpointStats(): Promise<EndpointStats> {
  const result = await tryCatch(async () => getNamedGraphs())

  if (!result.success) {
    console.warn(
      'Error fetching endpoint stats - returning defaults:',
      result.error
    )
    return {
      totalTriples: 0,
      namedGraphs: 0
    }
  }

  const namedGraphs = result.data
  return {
    totalTriples: namedGraphs.reduce(
      (sum, graph) => sum + graph.tripleCount,
      0
    ),
    namedGraphs: namedGraphs.length
  }
}

export const virtuosoRuntime: WorkbenchRuntime = {
  provider: 'virtuoso',
  label: 'Virtuoso',
  sparql,
  graphs: { listNamedGraphs: getNamedGraphs },
  prefixes: {
    list: getPrefixes,
    create: async (prefix, namespace) => {
      await addPrefix(prefix, namespace)
    },
    update: async (oldPrefix, prefix, namespace) => {
      await updatePrefix(oldPrefix, prefix, namespace)
    },
    delete: deletePrefix
  },
  savedQueries: savedQueryRepository,
  dereference: dereferenceRepository,
  auth: localAuthAdapter,
  features,
  navigation,
  queryMonitor: registryQueryMonitor,
  textSearch: { getResourceSuggestions },
  graphMutations: createVirtuosoGraphMutations(),
  async getEndpointOverview() {
    const config = getProviderConfig('virtuoso')
    const [stats, adapter] = await Promise.all([
      getEndpointStats(),
      fetch(new URL('/health', config.VIRTUOSO_ADAPTER_URL), {
        cache: 'no-store'
      })
        .then((response) => response.ok)
        .catch(() => false)
    ])
    return {
      healthy: adapter,
      name: 'Virtuoso',
      provider: 'virtuoso',
      totalTriples: stats.totalTriples,
      stats: {
        'total-triples': stats.totalTriples,
        'named-graphs': stats.namedGraphs
      }
    }
  }
}
