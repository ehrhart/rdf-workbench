import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DELETE as itemDELETE,
  GET as itemGET,
  PATCH as itemPATCH
} from '@/app/api/saved-queries/[id]/route'
import { POST as reorderPOST } from '@/app/api/saved-queries/reorder/route'
import {
  POST as createPOST,
  GET as listGET
} from '@/app/api/saved-queries/route'
import type { Principal } from '@/lib/runtime/contracts'

const state = vi.hoisted(() => ({
  principal: null as Principal | null,
  allowAnonymousRead: true,
  listViewers: [] as Array<string | null>,
  store: [] as Array<{
    id: string
    name: string
    query: string
    ownerId: string
    ownerUsername: string
    position: number
  }>,
  seq: 0
}))

vi.mock('@/lib/access/access-flags', () => ({
  getAccessFlags: async () => ({
    allowAnonymousRead: state.allowAnonymousRead
  })
}))

vi.mock('@/lib/runtime', () => ({
  getWorkbenchRuntime: async () => ({
    auth: {
      getPrincipal: async () => state.principal
    },
    savedQueries: {
      list: async (viewerId: string | null) => {
        state.listViewers.push(viewerId)
        return state.store.map((item) => ({ ...item }))
      },
      create: async (
        input: { name: string; query: string },
        principal: Principal
      ) => {
        const item = {
          id: `q${++state.seq}`,
          name: input.name,
          query: input.query,
          ownerId: principal.id,
          ownerUsername: principal.username,
          position: state.store.length
        }
        state.store.push(item)
        return { ...item }
      },
      get: async (id: string) =>
        state.store.find((item) => item.id === id) ?? null,
      update: async (id: string, input: { name: string; query: string }) => {
        const item = state.store.find((entry) => entry.id === id)
        if (!item) return null
        return { ...item, name: input.name, query: input.query }
      },
      delete: async (id: string) => {
        const index = state.store.findIndex((entry) => entry.id === id)
        if (index !== -1) state.store.splice(index, 1)
      },
      reorder: async (order: Array<{ id: string; position: number }>) => {
        for (const { id, position } of order) {
          const item = state.store.find((entry) => entry.id === id)
          if (item) item.position = position
        }
      }
    }
  })
}))

const admin: Principal = {
  id: 'admin-1',
  username: 'admin',
  role: 'admin',
  mustChangePassword: false
}

const flaggedAdmin: Principal = { ...admin, mustChangePassword: true }

const user: Principal = {
  id: 'user-1',
  username: 'tester',
  role: 'user',
  mustChangePassword: false
}

const BASE = 'http://workbench.test'

const mutationRequest = (
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: unknown
): Request =>
  new Request(`${BASE}${path}`, {
    method,
    headers: { origin: BASE },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })

const itemParams = (id: string) => ({
  params: Promise.resolve({ id })
})

beforeEach(() => {
  state.principal = user
  state.allowAnonymousRead = true
  state.listViewers = []
  state.store = []
  state.seq = 0
  process.env.TRIPLESTORE_PROVIDER = 'qlever'
  process.env.SPARQL_ENDPOINT = 'http://virtuoso.test:8890/sparql'
  process.env.WORKBENCH_URL = BASE
  process.env.RESOURCE_BASE_URI = `${BASE}/resource`
  process.env.WORKBENCH_DB_PATH = '/tmp/saved-queries-unused.sqlite'
  process.env.BOOTSTRAP_ADMIN_USERNAME = 'admin'
  process.env.BOOTSTRAP_ADMIN_PASSWORD = 'unused-in-this-suite'
})

describe('saved-queries mutations', () => {
  it('answers the legacy 401 copy to an anonymous create', async () => {
    state.principal = null

    const response = await createPOST(
      mutationRequest('/api/saved-queries', 'POST', {
        name: 'q',
        query: 'SELECT 1'
      })
    )

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      error: 'Sign in to save queries'
    })
    expect(state.store).toEqual([])
  })

  it('answers the legacy 401 copy to an anonymous update and delete', async () => {
    state.principal = null

    const patched = await itemPATCH(
      mutationRequest('/api/saved-queries/q1', 'PATCH', { name: 'n' }),
      itemParams('q1')
    )
    expect(patched.status).toBe(401)
    expect(await patched.json()).toEqual({
      error: 'Sign in to update saved queries'
    })

    const deleted = await itemDELETE(
      mutationRequest('/api/saved-queries/q1', 'DELETE'),
      itemParams('q1')
    )
    expect(deleted.status).toBe(401)
    expect(await deleted.json()).toEqual({
      error: 'Sign in to delete saved queries'
    })
  })

  it('answers the legacy 401 copy to an anonymous reorder', async () => {
    state.principal = null

    const response = await reorderPOST(
      mutationRequest('/api/saved-queries/reorder', 'POST', { order: [] })
    )

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      error: 'Sign in to reorder saved queries'
    })
  })

  it('sends a flagged admin to the password change on every mutation', async () => {
    state.principal = flaggedAdmin

    const created = await createPOST(
      mutationRequest('/api/saved-queries', 'POST', { name: 'q' })
    )
    expect(created.status).toBe(403)
    expect(await created.json()).toEqual({
      error: 'Password change required'
    })

    const patched = await itemPATCH(
      mutationRequest('/api/saved-queries/q1', 'PATCH', { name: 'n' }),
      itemParams('q1')
    )
    expect(patched.status).toBe(403)

    const deleted = await itemDELETE(
      mutationRequest('/api/saved-queries/q1', 'DELETE'),
      itemParams('q1')
    )
    expect(deleted.status).toBe(403)

    const reordered = await reorderPOST(
      mutationRequest('/api/saved-queries/reorder', 'POST', {
        order: [{ id: 'q1', position: 0 }]
      })
    )
    expect(reordered.status).toBe(403)
    expect(await reordered.json()).toEqual({
      error: 'Password change required'
    })
    expect(state.store).toEqual([])
  })

  it('creates, updates and deletes for a signed-in user', async () => {
    const created = await createPOST(
      mutationRequest('/api/saved-queries', 'POST', {
        name: 'My query',
        query: 'SELECT 1'
      })
    )
    expect(created.status).toBe(201)
    const saved = await created.json()
    expect(saved).toMatchObject({
      name: 'My query',
      ownerId: 'user-1',
      ownerUsername: 'tester'
    })

    const patched = await itemPATCH(
      mutationRequest(`/api/saved-queries/${saved.id}`, 'PATCH', {
        name: 'Renamed',
        query: 'SELECT 2'
      }),
      itemParams(saved.id)
    )
    expect(patched.status).toBe(200)
    expect(await patched.json()).toMatchObject({ name: 'Renamed' })

    const deleted = await itemDELETE(
      mutationRequest(`/api/saved-queries/${saved.id}`, 'DELETE'),
      itemParams(saved.id)
    )
    expect(deleted.status).toBe(200)
    expect(await deleted.json()).toEqual({ success: true })
    expect(state.store).toEqual([])
  })

  it('keeps the reorder admin check behind the sign-in guard', async () => {
    const response = await reorderPOST(
      mutationRequest('/api/saved-queries/reorder', 'POST', {
        order: [{ id: 'q1', position: 0 }]
      })
    )
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({
      error: 'Only admins can reorder saved queries'
    })

    state.principal = admin
    state.store.push({
      id: 'q1',
      name: 'q',
      query: 'SELECT 1',
      ownerId: 'admin-1',
      ownerUsername: 'admin',
      position: 0
    })
    const ok = await reorderPOST(
      mutationRequest('/api/saved-queries/reorder', 'POST', {
        order: [{ id: 'q1', position: 3 }]
      })
    )
    expect(ok.status).toBe(200)
    expect(state.store[0].position).toBe(3)

    const empty = await reorderPOST(
      mutationRequest('/api/saved-queries/reorder', 'POST', { order: [] })
    )
    expect(empty.status).toBe(400)
    expect(await empty.json()).toEqual({ error: 'Nothing to reorder' })
  })
})

describe('saved-queries list viewer passthrough', () => {
  it('passes an anonymous viewer when the flag allows anonymous reads', async () => {
    state.principal = null

    state.store.push({
      id: 'q1',
      name: 'q',
      query: 'SELECT 1',
      ownerId: 'user-1',
      ownerUsername: 'tester',
      position: 0
    })

    const response = await listGET()
    expect(response.status).toBe(200)
    const { items } = await response.json()
    expect(state.listViewers).toEqual([null])
    expect(items[0].ownerUsername).toBe('')
  })

  it('passes the signed-in viewer through, admins see owners', async () => {
    state.store.push(
      {
        id: 'q1',
        name: 'mine',
        query: 'SELECT 1',
        ownerId: 'user-1',
        ownerUsername: 'tester',
        position: 0
      },
      {
        id: 'q2',
        name: 'theirs',
        query: 'SELECT 2',
        ownerId: 'someone-else',
        ownerUsername: 'someone',
        position: 1
      }
    )

    const response = await listGET()
    const { items } = await response.json()
    expect(state.listViewers).toEqual(['user-1'])
    expect(items[0].ownerUsername).toBe('tester')
    expect(items[1].ownerUsername).toBe('')

    state.principal = admin
    const adminResponse = await listGET()
    const adminItems = (await adminResponse.json()).items
    expect(state.listViewers).toEqual(['user-1', 'admin-1'])
    expect(adminItems[1].ownerUsername).toBe('someone')
  })

  it('keeps the sign-in requirement while the flag is off', async () => {
    state.allowAnonymousRead = false

    state.principal = null
    const anonymous = await listGET()
    expect(anonymous.status).toBe(401)
    expect(await anonymous.json()).toEqual({ error: 'Authentication required' })

    state.principal = user
    const signedIn = await listGET()
    expect(signedIn.status).toBe(200)
    expect(state.listViewers).toEqual(['user-1'])
  })
})

describe('saved-queries single-item viewer', () => {
  it('passes the optional viewer id while the flag is on', async () => {
    state.store.push({
      id: 'q1',
      name: 'q',
      query: 'SELECT 1',
      ownerId: 'user-1',
      ownerUsername: 'tester',
      position: 0
    })

    const anonymous = await itemGET(
      new Request(`${BASE}/api/saved-queries/q1`),
      itemParams('q1')
    )
    expect(anonymous.status).toBe(200)

    const signedIn = await itemGET(
      new Request(`${BASE}/api/saved-queries/q1`),
      itemParams('q1')
    )
    expect(signedIn.status).toBe(200)
    expect(await signedIn.json()).toMatchObject({ id: 'q1' })
  })

  it('keeps the sign-in requirement while the flag is off', async () => {
    state.allowAnonymousRead = false
    state.principal = null

    const response = await itemGET(
      new Request(`${BASE}/api/saved-queries/q1`),
      itemParams('q1')
    )
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'Authentication required' })
  })
})
