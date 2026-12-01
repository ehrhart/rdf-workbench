import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Principal } from '@/lib/runtime/contracts'
import {
  addFTRule,
  deleteFTRule,
  rebuildFTIndex,
  setFTBatchMode
} from './fulltext'

const state = vi.hoisted(() => ({ principal: null as Principal | null }))

vi.mock('@/lib/local-auth', () => ({
  localAuthAdapter: {
    getPrincipal: async () => state.principal
  }
}))

const executeIsqlCommand = vi.hoisted(() =>
  vi.fn(async (): Promise<unknown[]> => [])
)

vi.mock('./odbc-connection', () => ({ executeIsqlCommand }))

vi.mock('@/lib/runtime/config', () => ({
  getRuntimeConfig: () => ({
    SPARQL_ENDPOINT: 'http://virtuoso.test:8890/sparql',
    SPARQL_TIMEOUT_MS: 30_000,
    WORKBENCH_NAME: 'RDF Workbench',
    WORKBENCH_URL: 'http://workbench.test',
    RESOURCE_BASE_URI: 'http://workbench.test',
    WORKBENCH_DB_PATH: '/tmp/fulltext-guard-unused.sqlite',
    NODE_ENV: 'test',
    TRIPLESTORE_PROVIDER: 'qlever',
    BOOTSTRAP_ADMIN_USERNAME: 'admin',
    BOOTSTRAP_ADMIN_PASSWORD: 'unused-in-this-suite'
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

const mutations = [
  { name: 'addFTRule', run: () => addFTRule(null, null, 'reason') },
  { name: 'deleteFTRule', run: () => deleteFTRule(null, null, 'reason') },
  { name: 'rebuildFTIndex', run: () => rebuildFTIndex() },
  { name: 'setFTBatchMode', run: () => setFTBatchMode('off') }
]

beforeEach(() => {
  state.principal = admin
  executeIsqlCommand.mockClear()
})

describe('fulltext admin guard', () => {
  it.each(mutations)('lets an admin call $name', async ({ run, name }) => {
    executeIsqlCommand.mockResolvedValue([{ callret: 1 }])
    if (name === 'addFTRule') {
      await expect(run()).resolves.toEqual({ success: true, added: true })
    } else if (name === 'deleteFTRule') {
      await expect(run()).resolves.toEqual({ success: true, deleted: true })
    } else {
      await expect(run()).resolves.toEqual({ success: true })
    }
  })

  it.each(
    mutations.flatMap(({ name, run }) =>
      [
        ['a user', user, 'Administrator access required'],
        ['an anonymous caller', null, 'Administrator access required'],
        ['a flagged admin', flaggedAdmin, 'Password change required']
      ].map(([who, principal, copy]) => ({
        name: `${name}: rejects ${who}`,
        run,
        principal,
        copy
      }))
    )
  )('$name', async ({ run, principal, copy }) => {
    state.principal = principal as Principal | null

    await expect(run()).rejects.toThrow(copy as string)
    expect(executeIsqlCommand).not.toHaveBeenCalled()
  })
})
