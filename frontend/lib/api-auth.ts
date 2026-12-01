import 'server-only'

import { NextResponse } from 'next/server'
import { getAccessFlags } from '@/lib/access/access-flags'
import { getWorkbenchRuntime } from '@/lib/runtime'
import type { Principal } from '@/lib/runtime/contracts'

/** 401 body shared by every API-layer auth denial. */
export function unauthenticatedResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Authentication required' },
    { status: 401 }
  )
}

export function passwordChangeRequiredResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Password change required' },
    { status: 403 }
  )
}

/** 503 for an auth adapter or session store failure. */
export function serviceUnavailableResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Authentication service is temporarily unavailable' },
    { status: 503 }
  )
}

/**
 * Either a resolved principal or a ready-to-return 401 response, so API
 * handlers write:
 *
 * const auth = await requirePrincipal()
 * if (auth.response) return auth.response
 */
export type PrincipalGuard =
  | { principal: Principal; response?: undefined }
  | { principal?: undefined; response: NextResponse }

/**
 * Either a resolved viewer principal (`null` when anonymous or flagged)
 * or a ready-to-return response, for handlers that treat anonymous
 * callers as valid viewers.
 */
export type OptionalViewerGuard =
  | { principal: Principal | null; response?: undefined }
  | { principal?: undefined; response: NextResponse }

/**
 * API-level access guard. Resolves the principal through the runtime auth
 * adapter (adapter-validated for virtuoso, SQLite-backed for the local
 * providers). A missing principal answers 401; a throwing adapter answers
 * 503 so an outage is not mistaken for an anonymous caller.
 */
export async function requirePrincipal(): Promise<PrincipalGuard> {
  const resolved = await resolvePrincipal()
  if (resolved.response) return { response: resolved.response }
  if (!resolved.principal) return { response: unauthenticatedResponse() }
  if (resolved.principal.mustChangePassword) {
    return { response: passwordChangeRequiredResponse() }
  }
  return { principal: resolved.principal }
}

export type MaybeAnonymousGuard =
  | { principal: Principal | null; response?: undefined }
  | { principal?: undefined; response: NextResponse }

/**
 * Like requirePrincipal, but resolves to a null principal for
 * unauthenticated callers when the anonymous-ask flag is on. Auth
 * adapter failures still answer 503: an outage is not the same as an
 * anonymous caller.
 */
export async function requireAskPrincipal(): Promise<MaybeAnonymousGuard> {
  const resolved = await resolvePrincipal()
  if (resolved.response) return { response: resolved.response }
  // A flagged principal holds no session privileges on this surface:
  // degrade to anonymous, matching the surface's own anonymous semantics.
  const principal = resolved.principal?.mustChangePassword
    ? null
    : (resolved.principal ?? null)
  if (!principal) {
    const { allowAnonymousAsk } = await getAccessFlags()
    if (!allowAnonymousAsk) {
      return { response: unauthenticatedResponse() }
    }
  }
  return { principal }
}

export const ANONYMOUS_OWNER_ID = 'anonymous'

export type ConversationOwnerGuard =
  | { ownerId: string; response?: undefined }
  | { ownerId?: undefined; response: NextResponse }

export async function requireConversationOwner(): Promise<ConversationOwnerGuard> {
  const resolved = await resolvePrincipal()
  if (resolved.response) return { response: resolved.response }
  const principal = resolved.principal?.mustChangePassword
    ? null
    : resolved.principal
  if (principal) return { ownerId: principal.id }
  const { allowAnonymousAsk } = await getAccessFlags()
  if (!allowAnonymousAsk) {
    return { response: unauthenticatedResponse() }
  }
  return { ownerId: ANONYMOUS_OWNER_ID }
}

/**
 * Resolves the viewer without requiring one: `null` when anonymous or
 * flagged, 503 when the auth adapter itself fails.
 */
export async function resolveOptionalViewer(): Promise<OptionalViewerGuard> {
  const resolved = await resolvePrincipal()
  if (resolved.response) return { response: resolved.response }
  const principal =
    resolved.principal && !resolved.principal.mustChangePassword
      ? resolved.principal
      : null
  return { principal }
}

/**
 * requirePrincipal with a per-surface 401 copy, for the surfaces whose
 * sign-in denial predates the shared body. Everything else matches the
 * shared guard: adapter failures 503, a flagged principal 403s to
 * finish the password change.
 */
export async function requirePrincipalWithCopy(
  unauthenticatedCopy: string
): Promise<PrincipalGuard> {
  const resolved = await resolvePrincipal()
  if (resolved.response) return { response: resolved.response }
  if (!resolved.principal) {
    return {
      response: NextResponse.json(
        { error: unauthenticatedCopy },
        { status: 401 }
      )
    }
  }
  if (resolved.principal.mustChangePassword) {
    return { response: passwordChangeRequiredResponse() }
  }
  return { principal: resolved.principal }
}

async function resolvePrincipal(): Promise<
  | { principal: Principal | null; response?: undefined }
  | { principal?: undefined; response: NextResponse }
> {
  try {
    const principal = await (await getWorkbenchRuntime()).auth.getPrincipal()
    return { principal }
  } catch (error) {
    console.error('Principal lookup failed:', error)
    return { response: serviceUnavailableResponse() }
  }
}
