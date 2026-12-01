import type { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const redirectMock = vi.hoisted(() => vi.fn())

vi.mock('next/navigation', () => ({
  redirect: redirectMock
}))

vi.mock('@/lib/runtime', () => ({
  getWorkbenchRuntime: async () => ({
    auth: {
      logout: vi.fn(async () => {})
    }
  })
}))

import { GET } from './route'

const logoutRequest = (query: string): NextRequest =>
  ({
    nextUrl: new URL(`http://workbench.test/logout${query}`)
  }) as unknown as NextRequest

beforeEach(() => {
  redirectMock.mockClear()
})

describe('logout redirect target', () => {
  it('forwards a safe redirect to the login page', async () => {
    await GET(logoutRequest('?redirect=%2Fadmin%2Fusers'))

    expect(redirectMock).toHaveBeenCalledWith(
      `/login?redirect=${encodeURIComponent('/admin/users')}`
    )
  })

  it('lands on /overview without a redirect', async () => {
    await GET(logoutRequest(''))

    expect(redirectMock).toHaveBeenCalledWith('/overview')
  })

  it.each([
    ['a protocol-relative target', '//evil.test'],
    ['a backslashed target', '/admin%5Cevil'],
    ['an absolute url', 'https://evil.test']
  ])('refuses %s', async (_what, requested) => {
    await GET(logoutRequest(`?redirect=${requested}`))

    expect(redirectMock).toHaveBeenCalledWith('/overview')
  })
})
