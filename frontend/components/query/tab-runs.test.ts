import { describe, expect, it } from 'vitest'

import {
  abortTabRun,
  emptyTabRun,
  finishTabRun,
  setTabRunError,
  startTabRun,
  type TabRuns
} from './tab-runs'

type Results = string[]

const runsWith = (
  tabId: string,
  run: Partial<TabRuns<Results>[string]>
): TabRuns<Results> => ({
  [tabId]: { results: null, error: null, loading: false, ...run }
})

describe('startTabRun', () => {
  it('marks the tab loading and stamps the start time', () => {
    const runs = runsWith('t1', { results: ['old'], error: new Error('stale') })

    const next = startTabRun(runs, 't1', 1000)

    expect(next.t1.loading).toBe(true)
    expect(next.t1.startedAt).toBe(1000)
    expect(next.t1.error).toBeNull()
  })

  it('starts a run for a tab with no prior state', () => {
    const next = startTabRun<Results>({}, 't2', 5)

    expect(next.t2).toMatchObject({
      loading: true,
      startedAt: 5,
      error: null
    })
    expect(next.t2.results).toBeNull()
  })

  it('keeps the previous lastQuery and duration until a new run succeeds', () => {
    const runs = runsWith('t1', { lastQuery: 'SELECT 1', duration: 12 })

    const next = startTabRun(runs, 't1', 1000)

    expect(next.t1.lastQuery).toBe('SELECT 1')
    expect(next.t1.duration).toBe(12)
  })

  it('leaves other tabs untouched', () => {
    const runs = runsWith('t1', { loading: true })
    const next = startTabRun(runs, 't2', 1)

    expect(next.t1.loading).toBe(true)
    expect(next.t2.loading).toBe(true)
  })
})

describe('finishTabRun', () => {
  it('records results, the executed query and the duration on success', () => {
    const runs = startTabRun<Results>(runsWith('t1', {}), 't1', 1000)

    const next = finishTabRun(runs, 't1', {
      data: ['row'],
      error: null,
      duration: 250,
      query: 'SELECT 2'
    })

    const run = next.t1
    expect(run.loading).toBe(false)
    expect(run.startedAt).toBeUndefined()
    expect(run.results).toEqual(['row'])
    expect(run.error).toBeNull()
    expect(run.lastQuery).toBe('SELECT 2')
    expect(run.duration).toBe(250)
  })

  it('records the error and the returned data without a new lastQuery', () => {
    const runs = startTabRun<Results>(
      runsWith('t1', { lastQuery: 'SELECT 1' }),
      't1',
      1000
    )
    const failure = new Error('bad query')

    const next = finishTabRun(runs, 't1', {
      data: null,
      error: failure,
      duration: 40,
      query: 'SELECT broken'
    })

    const run = next.t1
    expect(run.loading).toBe(false)
    expect(run.startedAt).toBeUndefined()
    expect(run.error).toBe(failure)
    expect(run.results).toBeNull()
    expect(run.lastQuery).toBe('SELECT 1')
    expect(run.duration).toBeUndefined()
  })

  it('finishes a run for a tab with no prior state', () => {
    const next = finishTabRun<Results>({}, 't9', {
      data: ['x'],
      error: null,
      duration: 1,
      query: 'q'
    })

    expect(next.t9.results).toEqual(['x'])
    expect(next.t9.loading).toBe(false)
  })
})

describe('abortTabRun', () => {
  it('stops the run and records the abort error, keeping results', () => {
    const runs = runsWith('t1', {
      results: ['kept'],
      loading: true,
      startedAt: 9
    })

    const next = abortTabRun(runs, 't1', new Error('Query aborted'))

    const run = next.t1
    expect(run.loading).toBe(false)
    expect(run.startedAt).toBeUndefined()
    expect(run.error?.message).toBe('Query aborted')
    expect(run.results).toEqual(['kept'])
  })

  it('aborts a tab that has no run state', () => {
    const next = abortTabRun<Results>({}, 't1', new Error('Query aborted'))

    expect(next.t1.error?.message).toBe('Query aborted')
    expect(next.t1.loading).toBe(false)
  })
})

describe('setTabRunError', () => {
  it('records an error without touching loading or results', () => {
    const runs = runsWith('t1', { loading: true, results: ['r'] })
    const failure = new Error('download failed')

    const next = setTabRunError(runs, 't1', failure)

    expect(next.t1.error).toBe(failure)
    expect(next.t1.loading).toBe(true)
    expect(next.t1.results).toEqual(['r'])
    expect(next.t1.startedAt).toBeUndefined()
  })
})

describe('emptyTabRun', () => {
  it('produces a resting run state', () => {
    expect(emptyTabRun()).toEqual({
      results: null,
      error: null,
      loading: false
    })
  })
})
