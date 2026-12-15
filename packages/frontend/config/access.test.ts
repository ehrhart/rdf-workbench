import { describe, expect, it } from 'vitest'
import { safeInternalRedirect, safeInternalRedirectOrNull } from './access'

describe('safeInternalRedirect', () => {
  it('keeps in-app paths', () => {
    expect(safeInternalRedirect('/admin/users')).toBe('/admin/users')
    expect(safeInternalRedirect('/')).toBe('/')
  })

  it('falls back to /overview for everything else', () => {
    expect(safeInternalRedirect('//evil.test')).toBe('/overview')
    expect(safeInternalRedirect('/a\\b')).toBe('/overview')
    expect(safeInternalRedirect('https://evil.test')).toBe('/overview')
    expect(safeInternalRedirect(null)).toBe('/overview')
    expect(safeInternalRedirect(undefined)).toBe('/overview')
  })
})

describe('safeInternalRedirectOrNull', () => {
  it('keeps in-app paths', () => {
    expect(safeInternalRedirectOrNull('/admin/users')).toBe('/admin/users')
  })

  it('answers null for everything else', () => {
    expect(safeInternalRedirectOrNull('//evil.test')).toBeNull()
    expect(safeInternalRedirectOrNull('/a\\b')).toBeNull()
    expect(safeInternalRedirectOrNull('https://evil.test')).toBeNull()
    expect(safeInternalRedirectOrNull(null)).toBeNull()
    expect(safeInternalRedirectOrNull(undefined)).toBeNull()
  })
})
