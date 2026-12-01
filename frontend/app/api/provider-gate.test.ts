import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requirePrincipal } from '@/lib/api-auth'
import * as graphsRoute from './graphs/route'
import * as importRoute from './import/route'

process.env.TRIPLESTORE_PROVIDER = 'oxigraph'
process.env.SPARQL_ENDPOINT = 'http://oxigraph.test:7878/query'
process.env.SPARQL_TIMEOUT_MS = '60000'
process.env.WORKBENCH_URL = 'http://workbench.test'
process.env.RESOURCE_BASE_URI = 'http://workbench.test'
process.env.WORKBENCH_DB_PATH = '/tmp/provider-gate-unused.sqlite'
process.env.BOOTSTRAP_ADMIN_USERNAME = 'admin'
process.env.BOOTSTRAP_ADMIN_PASSWORD = 'unused-in-this-suite'

vi.mock('@/lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-auth')>()
  return { ...actual, requirePrincipal: vi.fn() }
})

// Hold the feature gates open: the provider gate under test is the only
// remaining guard between these requests and the Virtuoso adapter.
vi.mock('@/lib/runtime', () => ({
  hasFeature: async () => true
}))

const principal = {
  id: 'user-1',
  username: 'tester',
  role: 'admin' as const,
  mustChangePassword: false
}

beforeEach(() => {
  vi.mocked(requirePrincipal).mockResolvedValue({ principal })
})

describe('virtuoso-only proxy routes', () => {
  it('gives a non-virtuoso deployment a 404 on /api/import and /api/graphs DELETE', async () => {
    const importResponse = await importRoute.GET(
      new NextRequest('http://workbench.test/api/import')
    )

    expect(importResponse.status).toBe(404)
    await expect(importResponse.json()).resolves.toEqual({
      error: 'Not found'
    })

    const graphsResponse = await graphsRoute.DELETE(
      new NextRequest('http://workbench.test/api/graphs?uri=urn:g', {
        method: 'DELETE',
        headers: { origin: 'http://workbench.test' }
      })
    )

    expect(graphsResponse.status).toBe(404)
    await expect(graphsResponse.json()).resolves.toEqual({
      error: 'Not found'
    })
  })
})
