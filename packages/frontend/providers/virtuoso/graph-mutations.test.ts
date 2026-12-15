import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryError } from '@/lib/errors'
import { createVirtuosoGraphMutations } from './graph-mutations'

process.env.TRIPLESTORE_PROVIDER = 'virtuoso'
process.env.SPARQL_ENDPOINT = 'http://virtuoso.test:8890/sparql'
process.env.SPARQL_TIMEOUT_MS = '60000'
process.env.WORKBENCH_URL = 'http://workbench.test'
process.env.RESOURCE_BASE_URI = 'http://workbench.test'
process.env.WORKBENCH_DB_PATH = '/tmp/virtuoso-graph-mutations-unused.sqlite'
process.env.BOOTSTRAP_ADMIN_USERNAME = 'admin'
process.env.BOOTSTRAP_ADMIN_PASSWORD = 'unused-in-this-suite'
process.env.VIRTUOSO_ADAPTER_URL = 'http://adapter.test:50118'
process.env.VIRTUOSO_ADAPTER_TOKEN =
  'adapter-token-0123456789-0123456789-012345'

const executeIsqlCommand = vi.hoisted(() =>
  vi.fn(async (_command: string): Promise<unknown[]> => [])
)

vi.mock('./odbc-connection', () => ({ executeIsqlCommand }))

const fetchMock = vi.fn()

const mutations = createVirtuosoGraphMutations()

beforeEach(() => {
  executeIsqlCommand.mockReset()
  executeIsqlCommand.mockImplementation(async (): Promise<unknown[]> => [])
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('virtuoso graph mutations: getGraphTripleCount', () => {
  it('counts triples with ISQL over RDF_QUAD, not SPARQL', async () => {
    executeIsqlCommand.mockResolvedValue([{ triples: 12 }])

    await expect(
      mutations.getGraphTripleCount('http://example.org/smoke')
    ).resolves.toBe(12)

    expect(executeIsqlCommand).toHaveBeenCalledWith(
      "SELECT COUNT(*) AS triples FROM DB.DBA.RDF_QUAD WHERE g = IRI_TO_ID('http://example.org/smoke')"
    )
  })

  it('coerces a string count from the ODBC driver', async () => {
    executeIsqlCommand.mockResolvedValue([{ triples: '42' }])

    await expect(
      mutations.getGraphTripleCount('http://example.org/smoke')
    ).resolves.toBe(42)
  })

  it('answers 0 without a count row', async () => {
    executeIsqlCommand.mockResolvedValue([])

    await expect(
      mutations.getGraphTripleCount('http://example.org/smoke')
    ).resolves.toBe(0)
  })

  it('escapes single quotes in the graph URI', async () => {
    executeIsqlCommand.mockResolvedValue([{ triples: 0 }])

    await mutations.getGraphTripleCount("http://example.org/it's")

    const command = executeIsqlCommand.mock.calls[0]?.[0] ?? ''
    expect(command).toContain("IRI_TO_ID('http://example.org/it''s')")
  })

  it('propagates an ISQL failure', async () => {
    executeIsqlCommand.mockRejectedValue(new QueryError('SQL statement failed'))

    await expect(
      mutations.getGraphTripleCount('http://example.org/smoke')
    ).rejects.toThrow('SQL statement failed')
  })
})

describe('virtuoso graph mutations: deleteGraph', () => {
  it('DELETEs the encoded graph URI on the adapter with the service token', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: 'Graph deletion initiated' }), {
        status: 202
      })
    )

    await expect(
      mutations.deleteGraph('http://example.org/rdf-workbench-smoke')
    ).resolves.toBeUndefined()

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit
    ]
    expect(url).toBe(
      'http://adapter.test:50118/api/graphs/http%3A%2F%2Fexample.org%2Frdf-workbench-smoke'
    )
    expect(init.method).toBe('DELETE')
    expect(init.headers).toMatchObject({
      'X-Adapter-Token': 'adapter-token-0123456789-0123456789-012345'
    })
  })

  it('rejects with the adapter error on a failed deletion', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'Invalid graph URI' }), {
        status: 400
      })
    )

    await expect(mutations.deleteGraph('urn:broken')).rejects.toThrow(
      'Invalid graph URI'
    )
  })

  it('keeps the fallback copy when the adapter error body is not JSON', async () => {
    fetchMock.mockResolvedValue(
      new Response('gateway timeout', { status: 504 })
    )

    await expect(mutations.deleteGraph('urn:demo')).rejects.toThrow(QueryError)
    await expect(mutations.deleteGraph('urn:demo')).rejects.toThrow(
      "Couldn't delete the graph."
    )
  })
})

describe('virtuoso graph mutations: clearRepository', () => {
  it('resets the repository through ISQL with logging disabled', async () => {
    await expect(mutations.clearRepository()).resolves.toBeUndefined()

    expect(executeIsqlCommand).toHaveBeenCalledWith(
      'log_enable(3,1); RDF_GLOBAL_RESET()'
    )
  })

  it('propagates an ISQL failure', async () => {
    executeIsqlCommand.mockRejectedValue(
      new QueryError('Virtuoso adapter request failed')
    )

    await expect(mutations.clearRepository()).rejects.toThrow(
      'Virtuoso adapter request failed'
    )
  })
})
