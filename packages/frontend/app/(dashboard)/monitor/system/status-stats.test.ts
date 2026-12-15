import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseStatusStats } from './status-stats'

const fixture = readFileSync(
  new URL('./status-fixture.txt', import.meta.url),
  'utf8'
)

describe('parseStatusStats', () => {
  it('parses the figures from a live status() capture', () => {
    expect(parseStatusStats(fixture)).toEqual({
      st_db_file_size: 3275751424,
      st_db_pages: 399872,
      st_db_free_pages: 97443,
      st_db_buffers: 20000,
      st_db_used_buffers: 19648,
      st_db_dirty_buffers: 1465,
      st_db_wired_buffers: 0
    })
  })

  it('parses thousands separators when the engine prints them', () => {
    const text = [
      'Database Status:',
      '  File size 3,275,751,424, 399,872 pages, 97,443 free.',
      '  20,000 buffers, 19,650 used, 1,465 dirty 5 wired down, repl age 0.'
    ].join('\n')

    expect(parseStatusStats(text)).toEqual({
      st_db_file_size: 3275751424,
      st_db_pages: 399872,
      st_db_free_pages: 97443,
      st_db_buffers: 20000,
      st_db_used_buffers: 19650,
      st_db_dirty_buffers: 1465,
      st_db_wired_buffers: 5
    })
  })

  it('leaves every figure unavailable when the Database Status section is missing', () => {
    const text = 'OpenLink Virtuoso Server\nVersion 07.20.3242\nCPU: 0.00%\n'

    expect(parseStatusStats(text)).toEqual({
      st_db_file_size: null,
      st_db_pages: null,
      st_db_free_pages: null,
      st_db_buffers: null,
      st_db_used_buffers: null,
      st_db_dirty_buffers: null,
      st_db_wired_buffers: null
    })
  })

  it('leaves the buffer figures unavailable when the buffer line is truncated', () => {
    const text = 'Database Status:\n  File size 3275751424, 399872 pages.\n'

    expect(parseStatusStats(text)).toEqual({
      st_db_file_size: 3275751424,
      st_db_pages: 399872,
      st_db_free_pages: null,
      st_db_buffers: null,
      st_db_used_buffers: null,
      st_db_dirty_buffers: null,
      st_db_wired_buffers: null
    })
  })
})
