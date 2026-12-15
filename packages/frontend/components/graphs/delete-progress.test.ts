import { describe, expect, it } from 'vitest'

import {
  calculateTotals,
  overallProgressPercent,
  perGraphProgressPercent,
  progressPercent
} from './delete-progress'

describe('progressPercent', () => {
  it('rounds the completed share and caps at 100', () => {
    expect(progressPercent(25, 100)).toBe(25)
    expect(progressPercent(1, 3)).toBe(33)
    expect(progressPercent(0, 100)).toBe(0)
    expect(progressPercent(100, 100)).toBe(100)
    expect(progressPercent(150, 100)).toBe(100)
  })
})

describe('overallProgressPercent', () => {
  it('reports 100 while no initial count is known', () => {
    expect(overallProgressPercent(0, 0)).toBe(100)
  })

  it('measures the deleted share against the initial total', () => {
    expect(overallProgressPercent(400, 100)).toBe(75)
    expect(overallProgressPercent(400, 0)).toBe(100)
    expect(overallProgressPercent(400, 400)).toBe(0)
  })
})

describe('perGraphProgressPercent', () => {
  it('measures the deleted share for a known initial count', () => {
    expect(perGraphProgressPercent(200, 50)).toBe(75)
    expect(perGraphProgressPercent(200, 0)).toBe(100)
    expect(perGraphProgressPercent(200, undefined)).toBe(0)
  })

  it('never leaves the 0-100 range', () => {
    expect(perGraphProgressPercent(10, 25)).toBe(0)
    expect(perGraphProgressPercent(10, -5)).toBe(100)
  })

  it('reports 100 for a finished graph with no known initial count', () => {
    expect(perGraphProgressPercent(undefined, 0)).toBe(100)
  })

  it('returns undefined while counts are still missing', () => {
    expect(perGraphProgressPercent(undefined, undefined)).toBeUndefined()
    expect(perGraphProgressPercent(undefined, 12)).toBeUndefined()
    expect(perGraphProgressPercent(0, 12)).toBeUndefined()
  })
})

describe('calculateTotals', () => {
  it('sums initial counts and clamped remainders across graphs', () => {
    const totals = calculateTotals({
      'urn:a': { initial: 100, remaining: 40 },
      'urn:b': { initial: 50, remaining: 0 },
      'urn:c': { initial: 30 }
    })

    expect(totals).toEqual({ initial: 180, remaining: 70 })
  })

  it('falls back to the initial count when the remainder is missing', () => {
    const totals = calculateTotals({ 'urn:a': { initial: 7 } })

    expect(totals).toEqual({ initial: 7, remaining: 7 })
  })

  it('treats non-finite initial counts as zero', () => {
    const totals = calculateTotals({
      'urn:a': { initial: Number.NaN, remaining: 3 }
    })

    expect(totals).toEqual({ initial: 0, remaining: 3 })
  })
})
