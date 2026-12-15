import { describe, expect, it, vi } from 'vitest'
import type { Principal } from '@/lib/runtime/contracts'
import {
  ANONYMOUS_OWNER_ID,
  passwordChangeRequiredResponse,
  requireAskPrincipal,
  requireConversationOwner,
  serviceUnavailableResponse,
  unauthenticatedResponse
} from './api-auth'
import { isAuthFailureCopy } from './auth-error-copy'

const state = vi.hoisted(() => ({
  principal: null as Principal | null,
  allowAnonymousAsk: true
}))

vi.mock('@/lib/runtime', () => ({
  getWorkbenchRuntime: async () => ({
    auth: {
      getPrincipal: async () => state.principal
    }
  })
}))

vi.mock('@/lib/access/access-flags', () => ({
  getAccessFlags: async () => ({
    allowAnonymousAsk: state.allowAnonymousAsk
  })
}))

const flaggedAdmin: Principal = {
  id: 'admin-1',
  username: 'admin',
  role: 'admin',
  mustChangePassword: true
}

const user: Principal = {
  id: 'user-1',
  username: 'tester',
  role: 'user',
  mustChangePassword: false
}

describe('api-auth response copy', () => {
  it.each([
    ['unauthenticatedResponse', unauthenticatedResponse],
    ['passwordChangeRequiredResponse', passwordChangeRequiredResponse],
    ['serviceUnavailableResponse', serviceUnavailableResponse]
  ] as const)(
    '%s never reads as an auth failure to the dashboard error boundary',
    async (_name, build) => {
      const body = (await build().json()) as { error: string }
      expect(isAuthFailureCopy({ message: body.error })).toBe(false)
    }
  )

  it('flags the copy the boundary must bounce to /logout', () => {
    expect(isAuthFailureCopy({ name: 'AuthError', message: '' })).toBe(true)
    expect(isAuthFailureCopy({ message: 'Session expired' })).toBe(true)
    expect(isAuthFailureCopy({ message: 'Your session has expired' })).toBe(
      true
    )
    expect(isAuthFailureCopy({ message: 'Unauthorized access' })).toBe(true)
  })
})

describe('requireConversationOwner against requireAskPrincipal', () => {
  const cases = [
    ['a signed-in user with the flag on', user, true],
    ['a signed-in user with the flag off', user, false],
    ['an anonymous caller with the flag on', null, true],
    ['an anonymous caller with the flag off', null, false],
    ['a flagged admin with the flag on', flaggedAdmin, true],
    ['a flagged admin with the flag off', flaggedAdmin, false]
  ] as const

  it.each(cases)('agrees for %s', async (_name, principal, flag) => {
    state.principal = principal
    state.allowAnonymousAsk = flag

    const ask = await requireAskPrincipal()
    const owner = await requireConversationOwner()

    if (ask.response && owner.response) {
      expect(owner.response.status).toBe(ask.response.status)
      expect(await owner.response.json()).toEqual(await ask.response.json())
    } else {
      expect(ask.response).toBeUndefined()
      expect(owner.response).toBeUndefined()
      expect(owner.ownerId).toBe(
        ask.principal ? ask.principal.id : ANONYMOUS_OWNER_ID
      )
    }
  })
})
