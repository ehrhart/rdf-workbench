import { describe, expect, it } from 'vitest'
import { formatBytes } from './utils'

describe('formatBytes', () => {
  it('renders the live database size as decimal gigabytes', () => {
    expect(formatBytes(3275751424)).toBe('3.28 GB')
  })

  it('keeps small values and unit boundaries sane', () => {
    expect(formatBytes(0)).toBe('0 Bytes')
    expect(formatBytes(512)).toBe('512 Bytes')
    expect(formatBytes(1000)).toBe('1 KB')
    expect(formatBytes(1500000)).toBe('1.5 MB')
  })

  it('returns 0 Bytes for fractional, negative and non-finite values', () => {
    expect(formatBytes(0.5)).toBe('0 Bytes')
    expect(formatBytes(-1024)).toBe('0 Bytes')
    expect(formatBytes(Number.NaN)).toBe('0 Bytes')
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('0 Bytes')
  })
})
