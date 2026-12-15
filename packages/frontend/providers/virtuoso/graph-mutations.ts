import 'server-only'

import { QueryError } from '@/lib/errors'
import type { GraphMutations } from '@/lib/runtime/contracts'
import { adapterRequest } from './adapter-client'
import { executeIsqlCommand } from './odbc-connection'
import { escapeSqlLiteral } from './sql-literal'

export function createVirtuosoGraphMutations(): GraphMutations {
  return {
    async getGraphTripleCount(uri: string): Promise<number> {
      const rows = await executeIsqlCommand<{ triples: number | string }[]>(
        `SELECT COUNT(*) AS triples FROM DB.DBA.RDF_QUAD WHERE g = IRI_TO_ID('${escapeSqlLiteral(uri)}')`
      )
      const triples = rows[0]?.triples ?? 0
      const count =
        typeof triples === 'number'
          ? triples
          : Number.parseInt(String(triples), 10)
      return Number.isFinite(count) ? count : 0
    },

    async deleteGraph(uri: string): Promise<void> {
      const response = await adapterRequest(
        `/api/graphs/${encodeURIComponent(uri)}`,
        { method: 'DELETE', tolerant: true, passthroughStatus: true },
        "Couldn't delete the graph."
      )

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: string
        }
        throw new QueryError(
          body.error ?? `Couldn't delete the graph (${response.status})`
        )
      }
    },

    async clearRepository(): Promise<void> {
      await executeIsqlCommand('log_enable(3,1); RDF_GLOBAL_RESET()')
    }
  }
}
