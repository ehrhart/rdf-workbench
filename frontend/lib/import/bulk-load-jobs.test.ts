import { describe, expect, it } from 'vitest'
import {
  calculateDurationSeconds,
  deriveStatus,
  extractFilename,
  formatDuration,
  formatTimestamp,
  getJobMessage,
  isImportStatus,
  normalizeJob,
  resolveExtensionForFormat
} from '@/lib/import/bulk-load-jobs'
import type { BulkLoadJobApiPayload } from '@/types/import'

const payload = (overrides: Partial<BulkLoadJobApiPayload> = {}) => ({
  ...overrides
})

describe('isImportStatus', () => {
  it('accepts the four known statuses and rejects the rest', () => {
    expect(isImportStatus('queued')).toBe(true)
    expect(isImportStatus('in-progress')).toBe(true)
    expect(isImportStatus('completed')).toBe(true)
    expect(isImportStatus('failed')).toBe(true)
    expect(isImportStatus('running')).toBe(false)
    expect(isImportStatus(2)).toBe(false)
    expect(isImportStatus(null)).toBe(false)
  })
})

describe('extractFilename', () => {
  it('keeps the basename of posix and windows paths', () => {
    expect(extractFilename('/uploads/data.ttl')).toBe('data.ttl')
    expect(extractFilename('C:\\uploads\\data.ttl')).toBe('data.ttl')
  })

  it('passes through bare names and empty values', () => {
    expect(extractFilename('data.ttl')).toBe('data.ttl')
    expect(extractFilename('')).toBe('')
    expect(extractFilename(null)).toBe('')
    expect(extractFilename(42)).toBe('')
  })
})

describe('resolveExtensionForFormat', () => {
  it('maps a format id to its extension and drops auto', () => {
    expect(resolveExtensionForFormat('ttl')).toBe('.ttl')
    expect(resolveExtensionForFormat('jsonld')).toBe('.jsonld')
    expect(resolveExtensionForFormat('auto')).toBeUndefined()
    expect(resolveExtensionForFormat(undefined)).toBeUndefined()
  })
})

describe('deriveStatus', () => {
  it('prefers an explicit valid status', () => {
    expect(deriveStatus(payload({ status: 'failed', state: 0 }))).toBe('failed')
  })

  it('maps the raw state and ll_state counters', () => {
    expect(deriveStatus(payload({ state: 1 }))).toBe('in-progress')
    expect(deriveStatus(payload({ ll_state: 2 }))).toBe('completed')
    expect(deriveStatus(payload({ ll_state: 3 }))).toBe('failed')
  })

  it('defaults to queued without a readable state', () => {
    expect(deriveStatus(payload({}))).toBe('queued')
    expect(deriveStatus(payload({ state: 99 }))).toBe('queued')
  })
})

describe('normalizeJob', () => {
  it('falls back through the virtuoso ll_* payload fields', () => {
    const job = normalizeJob(
      payload({
        ll_file: '/scratch/inferred.ttl',
        ll_graph: 'http://ex.org/g',
        ll_state: 1,
        ll_started: '2026-01-01T00:00:00Z',
        ll_done: '2026-01-01T00:01:00Z',
        ll_work_time: 42,
        ll_error: 'nope'
      })
    )

    expect(job).toMatchObject({
      filename: 'inferred.ttl',
      graphIri: 'http://ex.org/g',
      status: 'in-progress',
      workTime: 42,
      error: 'nope'
    })
  })

  it('synthesizes a stable jobId from file and graph', () => {
    const job = normalizeJob(
      payload({ filename: 'a.ttl', graphIri: 'http://ex.org/g' })
    )
    expect(job.jobId).toBe('a.ttl|http://ex.org/g')
  })

  it('keeps string messages and empty error fields verbatim', () => {
    const job = normalizeJob(payload({ message: 'done', error: '' }))
    expect(job.message).toBe('done')
    expect(job.error).toBe('')
    expect(getJobMessage(job)).toBe('done')
  })
})

describe('formatTimestamp', () => {
  it('renders an em dash for missing and invalid values', () => {
    expect(formatTimestamp(null)).toBe('—')
    expect(formatTimestamp('')).toBe('—')
    expect(formatTimestamp('not-a-date')).toBe('—')
  })

  it('renders a locale string for real dates', () => {
    expect(formatTimestamp('2026-01-01T00:00:00Z')).not.toBe('—')
  })
})

describe('calculateDurationSeconds', () => {
  it('prefers the reported workTime', () => {
    expect(
      calculateDurationSeconds({
        jobId: 'j',
        filename: 'a.ttl',
        graphIri: '',
        status: 'completed',
        started: '2026-01-01T00:00:00Z',
        done: '2026-01-01T01:00:00Z',
        workTime: 7,
        message: null,
        error: null
      })
    ).toBe(7)
  })

  it('derives the duration from start and end timestamps', () => {
    const job = normalizeJob(
      payload({
        started: '2026-01-01T00:00:00Z',
        done: '2026-01-01T00:00:30Z',
        workTime: null
      })
    )
    expect(calculateDurationSeconds(job)).toBe(30)
  })

  it('returns null without both timestamps or with unparsable ones', () => {
    expect(calculateDurationSeconds(normalizeJob(payload({})))).toBeNull()
    expect(
      calculateDurationSeconds(
        normalizeJob(payload({ started: 'oops', done: '2026-01-01T00:00:00Z' }))
      )
    ).toBeNull()
  })
})

describe('formatDuration', () => {
  it('formats sub-second and longer durations', () => {
    expect(formatDuration(0)).toBe('< 1s')
    expect(formatDuration(0.5)).toBe('< 1s')
    expect(formatDuration(1)).toBe('1.0s')
    expect(formatDuration(12.34)).toBe('12.3s')
  })
})

describe('getJobMessage', () => {
  it('prefers the error over the message and hides empties', () => {
    expect(
      getJobMessage(normalizeJob(payload({ error: 'boom', message: 'fine' })))
    ).toBe('boom')
    expect(
      getJobMessage(normalizeJob(payload({ error: '', message: 'fine' })))
    ).toBe('fine')
    expect(
      getJobMessage(normalizeJob(payload({ error: '', message: '' })))
    ).toBeNull()
  })
})
