import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getConnection } from './database'
import {
  cancelBulkLoadJob,
  getAllBulkLoadJobs,
  getBulkLoadJobStatus,
  mapStateToStatus,
  registerBulkLoadJob,
  startBulkLoad
} from './bulk-load'

/**
 * Characterization tests for the bulk-load lifecycle. The odbc layer is
 * mocked at the getConnection seam: the fake connection records every SQL
 * statement and close() call so the tests pin exactly which statements
 * run, in which order, and what happens to the connection on each path.
 *
 * The startBulkLoad failure test pins a PRE-FIX STATE on purpose: today
 * the connection is never closed when a query throws mid-load. A later
 * phase changes that deliberately; update the test together with the fix.
 */

vi.mock('./config', () => ({ IMPORTS_PATH: '/imports' }))

vi.mock('./database', () => ({ getConnection: vi.fn() }))

vi.mock('./logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

const { IMPORTS_PATH } = (await import('./config')) as {
  IMPORTS_PATH: string
}

interface FakeConnection {
  query: ReturnType<typeof vi.fn>
  close: ReturnType<typeof vi.fn>
}

function respond(
  responder: (sql: string) => Promise<unknown>
): FakeConnection {
  const connection: FakeConnection = {
    query: vi.fn((sql: string) => responder(sql)),
    close: vi.fn(() => Promise.resolve())
  }
  vi.mocked(getConnection).mockResolvedValue(
    connection as unknown as Awaited<ReturnType<typeof getConnection>>
  )
  return connection
}

const row = (overrides: Record<string, unknown> = {}) => ({
  ll_file: '/imports/data.ttl',
  ll_graph: 'urn:g',
  ll_state: 0,
  ll_started: '2026-01-01 00:00:00',
  ll_done: null,
  ll_host: 1,
  ll_work_time: null,
  ll_error: null,
  ...overrides
})

beforeEach(() => {
  vi.mocked(getConnection).mockReset()
})

describe('mapStateToStatus', () => {
  it('maps the four LOAD_LIST state codes', () => {
    expect(mapStateToStatus(0, null)).toBe('queued')
    expect(mapStateToStatus(1, null)).toBe('in-progress')
    expect(mapStateToStatus(2, null)).toBe('completed')
    expect(mapStateToStatus(3, null)).toBe('failed')
  })

  it('reports failed whenever an error is present, regardless of state', () => {
    expect(mapStateToStatus(2, 'disk full')).toBe('failed')
    expect(mapStateToStatus(1, 'killed')).toBe('failed')
  })

  it('falls back to queued for unknown state codes', () => {
    expect(mapStateToStatus(99, null)).toBe('queued')
  })
})

describe('registerBulkLoadJob', () => {
  it('checks LOAD_LIST, registers the file with ld_dir, then closes', async () => {
    const connection = respond((sql) =>
      sql.includes('SELECT') ? Promise.resolve([]) : Promise.resolve([])
    )

    const jobId = await registerBulkLoadJob('data.ttl', 'urn:g')

    expect(jobId).toBe('data.ttl|urn:g')
    expect(connection.query).toHaveBeenCalledTimes(2)
    const [select, ldDir] = connection.query.mock.calls as string[][]
    expect(select[0]).toContain('SELECT ll_file, ll_graph FROM DB.DBA.LOAD_LIST')
    expect(select[0]).toContain(`ll_file LIKE '%/data.ttl'`)
    expect(ldDir[0]).toBe(
      `ld_dir('${IMPORTS_PATH}', 'data.ttl', 'urn:g')`
    )
    expect(connection.close).toHaveBeenCalledTimes(1)
  })

  it('removes an existing LOAD_LIST entry for the same file before registering', async () => {
    const connection = respond((sql) =>
      sql.includes('SELECT') ? Promise.resolve([row()]) : Promise.resolve([])
    )

    await registerBulkLoadJob('data.ttl', 'urn:g')

    const calls = connection.query.mock.calls as string[][]
    expect(calls).toHaveLength(3)
    expect(calls[1][0]).toContain('DELETE FROM DB.DBA.LOAD_LIST')
    expect(calls[1][0]).toContain(`ll_file LIKE '%/data.ttl'`)
    expect(calls[2][0]).toContain('ld_dir(')
  })

  it('escapes single quotes in the filename and graph IRI', async () => {
    const connection = respond(() => Promise.resolve([]))

    await registerBulkLoadJob("o'brien.ttl", "urn:g'raph")

    const calls = connection.query.mock.calls as string[][]
    expect(calls[0][0]).toContain(`'%/o''brien.ttl'`)
    expect(calls[1][0]).toBe(
      `ld_dir('${IMPORTS_PATH}', 'o''brien.ttl', 'urn:g''raph')`
    )
  })

  it('never closes the connection when a query throws', async () => {
    // Pinned pre-fix state, same as startBulkLoad below: close() only
    // runs on the success path, so a failing query leaks the connection
    // into the pool's hands.
    const connection = respond(() => Promise.reject(new Error('odbc down')))

    await expect(
      registerBulkLoadJob('data.ttl', 'urn:g')
    ).rejects.toThrow('odbc down')
    expect(connection.close).not.toHaveBeenCalled()
  })
})

describe('getBulkLoadJobStatus', () => {
  it('rejects a job id without a pipe before touching the connection', async () => {
    const connection = respond(() => Promise.resolve([]))

    await expect(
      getBulkLoadJobStatus('no-pipe-here')
    ).rejects.toThrow('Invalid job ID')
    expect(getConnection).not.toHaveBeenCalled()
    expect(connection.query).not.toHaveBeenCalled()
  })

  it('maps the LOAD_LIST row to the status shape', async () => {
    respond((sql) =>
      sql.includes('SELECT')
        ? Promise.resolve([
            row({
              ll_state: 1,
              ll_started: '2026-01-01 00:00:01',
              ll_work_time: 42
            })
          ])
        : Promise.resolve([])
    )

    const status = await getBulkLoadJobStatus('data.ttl|urn:g')

    expect(status).toEqual({
      filename: '/imports/data.ttl',
      graphIri: 'urn:g',
      state: 1,
      status: 'in-progress',
      started: '2026-01-01 00:00:01',
      done: null,
      host: 1,
      workTime: 42,
      error: null
    })
  })

  it('matches the file by suffix pattern and the exact graph', async () => {
    const connection = respond((sql) =>
      sql.includes('SELECT') ? Promise.resolve([row()]) : Promise.resolve([])
    )

    await getBulkLoadJobStatus("data.ttl|urn:g'raph")

    const [select] = connection.query.mock.calls as string[][]
    expect(select[0]).toContain(`ll_file LIKE '%/data.ttl'`)
    expect(select[0]).toContain(`ll_graph = 'urn:g''raph'`)
  })

  it('closes the connection, then reports an unknown job id as an error', async () => {
    const connection = respond(() => Promise.resolve([]))

    await expect(
      getBulkLoadJobStatus('ghost.ttl|urn:g')
    ).rejects.toThrow('No bulk load job found with ID ghost.ttl|urn:g')
    expect(connection.close).toHaveBeenCalledTimes(1)
  })

  it('never closes the connection when the status query throws', async () => {
    const connection = respond(() => Promise.reject(new Error('odbc down')))

    await expect(
      getBulkLoadJobStatus('data.ttl|urn:g')
    ).rejects.toThrow('odbc down')
    expect(connection.close).not.toHaveBeenCalled()
  })
})

describe('getAllBulkLoadJobs', () => {
  it('maps every row and derives the job id from the file basename', async () => {
    respond(() =>
      Promise.resolve([
        row({ ll_file: '/imports/one.ttl', ll_graph: 'urn:one' }),
        row({
          ll_file: '/remote/share/two.ttl',
          ll_graph: 'urn:two',
          ll_state: 2,
          ll_done: '2026-01-01 00:05:00'
        })
      ])
    )

    const jobs = await getAllBulkLoadJobs()

    expect(jobs).toEqual([
      {
        filename: '/imports/one.ttl',
        graphIri: 'urn:one',
        state: 0,
        status: 'queued',
        started: '2026-01-01 00:00:00',
        done: null,
        host: 1,
        workTime: null,
        error: null,
        jobId: 'one.ttl|urn:one'
      },
      {
        filename: '/remote/share/two.ttl',
        graphIri: 'urn:two',
        state: 2,
        status: 'completed',
        started: '2026-01-01 00:00:00',
        done: '2026-01-01 00:05:00',
        host: 1,
        workTime: null,
        error: null,
        jobId: 'two.ttl|urn:two'
      }
    ])
  })

  it('closes the connection after reading the list', async () => {
    const connection = respond(() => Promise.resolve([]))

    await getAllBulkLoadJobs()

    expect(connection.close).toHaveBeenCalledTimes(1)
  })
})

describe('cancelBulkLoadJob', () => {
  it('rejects a job id without a pipe before touching the connection', async () => {
    const connection = respond(() => Promise.resolve([]))

    await expect(cancelBulkLoadJob('broken')).rejects.toThrow('Invalid job ID')
    expect(getConnection).not.toHaveBeenCalled()
    expect(connection.query).not.toHaveBeenCalled()
  })

  it('closes the connection, then reports an unknown job id', async () => {
    const connection = respond(() => Promise.resolve([]))

    await expect(
      cancelBulkLoadJob('ghost.ttl|urn:g')
    ).rejects.toThrow('No bulk load job found with ID ghost.ttl|urn:g')
    expect(connection.close).toHaveBeenCalledTimes(1)
  })

  it('refuses to cancel a completed job and never deletes it', async () => {
    const connection = respond(() =>
      Promise.resolve([row({ ll_state: 2 })])
    )

    await expect(
      cancelBulkLoadJob('data.ttl|urn:g')
    ).rejects.toThrow('Job is already in completed state')
    expect(connection.close).toHaveBeenCalledTimes(1)
    const calls = connection.query.mock.calls as string[][]
    expect(calls).toHaveLength(1)
  })

  it('refuses to cancel a failed job', async () => {
    const connection = respond(() =>
      Promise.resolve([row({ ll_state: 2, ll_error: 'disk full' })])
    )

    await expect(
      cancelBulkLoadJob('data.ttl|urn:g')
    ).rejects.toThrow('Job is already in failed state')
  })

  it('removes a queued job from LOAD_LIST without stopping the loader', async () => {
    const connection = respond(() => Promise.resolve([row({ ll_state: 0 })]))

    await cancelBulkLoadJob('data.ttl|urn:g')

    const calls = connection.query.mock.calls as string[][]
    expect(calls).toHaveLength(2)
    expect(calls[0][0]).toContain('SELECT ll_state, ll_error')
    expect(calls[1][0]).toContain('DELETE FROM DB.DBA.LOAD_LIST')
    expect(connection.close).toHaveBeenCalledTimes(1)
  })

  it('stops the loader before removing an in-progress job', async () => {
    const connection = respond(() => Promise.resolve([row({ ll_state: 1 })]))

    await cancelBulkLoadJob('data.ttl|urn:g')

    const calls = connection.query.mock.calls as string[][]
    expect(calls).toHaveLength(3)
    expect(calls[1][0]).toBe('rdf_load_stop()')
    expect(calls[2][0]).toContain('DELETE FROM DB.DBA.LOAD_LIST')
    expect(connection.close).toHaveBeenCalledTimes(1)
  })
})

describe('startBulkLoad', () => {
  it('scales loader threads to 40% of the CPU count, runs them, then checkpoints and closes', async () => {
    const connection = respond((sql) =>
      sql.includes('st_cpu_count')
        ? Promise.resolve([{ st_cpu_count: 16 }])
        : Promise.resolve([])
    )

    await startBulkLoad()

    const calls = connection.query.mock.calls as string[][]
    expect(calls).toHaveLength(6 + 1 + 1)
    expect(calls[0][0]).toContain('st_cpu_count')
    for (let i = 1; i <= 6; i++) {
      expect(calls[i][0]).toBe('rdf_loader_run()')
    }
    expect(calls[7][0]).toBe('checkpoint')
    expect(connection.close).toHaveBeenCalledTimes(1)
  })

  it('runs at least one loader thread even on a single-CPU host', async () => {
    const connection = respond((sql) =>
      sql.includes('st_cpu_count')
        ? Promise.resolve([{ st_cpu_count: 1 }])
        : Promise.resolve([])
    )

    await startBulkLoad()

    const calls = connection.query.mock.calls as string[][]
    expect(calls).toHaveLength(1 + 1 + 1)
  })

  it('leaves the connection open when a loader query throws', async () => {
    // Pinned pre-fix state: the catch block logs and rethrows without
    // closing the connection. Today the close call only exists on the
    // success path. A later phase fixes this deliberately; when that
    // lands, this assertion is expected to change with it.
    const connection = respond((sql) => {
      if (sql.includes('st_cpu_count')) {
        return Promise.resolve([{ st_cpu_count: 16 }])
      }
      return Promise.reject(new Error('rdf_loader_run failed'))
    })

    await expect(startBulkLoad()).rejects.toThrow('rdf_loader_run failed')
    expect(connection.close).not.toHaveBeenCalled()
  })

  it('never starts the loader when reading the CPU count fails', async () => {
    const connection = respond(() => Promise.reject(new Error('odbc down')))

    await expect(startBulkLoad()).rejects.toThrow('odbc down')

    const calls = connection.query.mock.calls as string[][]
    expect(calls).toHaveLength(1)
    expect(connection.close).not.toHaveBeenCalled()
  })
})
