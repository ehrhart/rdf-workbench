import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Principal } from '@/lib/runtime/contracts'
import {
  clearRepository,
  deleteGraph,
  getGraphTripleCount
} from './graph-actions'

/**
 * Guard tests for the graph server actions. deleteGraph and clearRepository
 * route through the admin kernel (requireAdminPrincipal); getGraphTripleCount
 * is reached from non-admin UI and only requires a signed-in principal.
 */

const state = vi.hoisted(() => {
  process.env.TRIPLESTORE_PROVIDER = 'generic'
  process.env.SPARQL_ENDPOINT = 'http://virtuoso.test:8890/sparql'
  process.env.WORKBENCH_URL = 'http://workbench.test'
  process.env.RESOURCE_BASE_URI = 'http://workbench.test'
  process.env.WORKBENCH_DB_PATH = '/tmp/graph-actions-guard-unused.sqlite'
  process.env.BOOTSTRAP_ADMIN_USERNAME = 'admin'
  process.env.BOOTSTRAP_ADMIN_PASSWORD = 'unused-in-this-suite'
  return { principal: null as Principal | null }
})

vi.mock('@/lib/local-auth', () => ({
  localAuthAdapter: {
    getPrincipal: async () => state.principal
  }
}))

const admin: Principal = {
  id: 'admin-1',
  username: 'admin',
  role: 'admin',
  mustChangePassword: false
}

const user: Principal = {
  id: 'user-1',
  username: 'tester',
  role: 'user',
  mustChangePassword: false
}

const fetchMock = vi.fn()

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/sparql-results+json' }
  })
}

beforeEach(() => {
  state.principal = null
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

describe('graph action guards', () => {
  it('rejects a non-admin principal on deleteGraph', async () => {
    state.principal = user

    await expect(deleteGraph('urn:demo')).rejects.toThrow(
      'Administrator access required'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a non-admin principal on clearRepository', async () => {
    state.principal = user

    await expect(clearRepository()).rejects.toThrow(
      'Administrator access required'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects an anonymous principal on getGraphTripleCount', async () => {
    state.principal = null

    await expect(getGraphTripleCount('urn:demo')).rejects.toThrow(
      'Authentication required'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('still lets an admin delete a graph through the provider mutations', async () => {
    state.principal = admin
    fetchMock.mockResolvedValue(
      jsonResponse({ head: { vars: [] }, results: { bindings: [] } })
    )

    await deleteGraph('urn:demo')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(String(init.body)).toContain('DROP GRAPH <urn:demo>')
  })
})
