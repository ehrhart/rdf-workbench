import 'server-only'

import { NextResponse } from 'next/server'
import { getAccessFlags } from '@/lib/access/access-flags'
import {
  ANONYMOUS_OWNER_ID,
  requireAskPrincipal,
  requireConversationOwner,
  requirePrincipal
} from '@/lib/api-auth'
import { isClientRateLimited } from '@/lib/rate-limit'
import { hasFeature } from '@/lib/runtime'
import type { FeatureId, Principal } from '@/lib/runtime/contracts'
import { isSameOriginMutation, sameOriginError } from '@/lib/same-origin'

/**
 * The one API-route wrapper. It composes the boundary policy that routes
 * used to re-implement inline, in the order the routes already run it:
 * same-origin check, feature gate, principal guard, anonymous rate limit,
 * admin check. The handler receives a resolved principal — never a
 * response to unpack — so no route repeats the guard dance.
 */

export type RouteAccessKind =
  | 'principal'
  | 'anonymousRead'
  | 'ask'
  | 'conversationOwner'
  | 'admin'

export interface AnonymousRateLimit {
  bucket: string
  max: number
  windowMs: number
}

export type RoutePolicy<A extends RouteAccessKind> = {
  /** Reject cross-origin mutations with the shared 403 before anything else. */
  mutation?: boolean
  /** Answer 404 with `{ error: 'Not found' }` unless the provider exposes the feature. */
  feature?: FeatureId
  access: A
  /** Rate limit applied only to callers the guard admits as anonymous. */
  anonymousRateLimit?: AnonymousRateLimit
} & (A extends 'admin' ? { admin403: string } : Record<never, never>)

export type RoutePrincipal<A extends RouteAccessKind> = A extends
  | 'ask'
  | 'anonymousRead'
  ? Principal | null
  : A extends 'conversationOwner'
    ? null
    : Principal

export interface RouteContext<A extends RouteAccessKind, P> {
  request: Request
  params: Promise<P>
  /** The resolved principal; null only for guards that admit anonymous callers. */
  principal: RoutePrincipal<A>
  /** Set only for the `conversationOwner` guard. */
  ownerId: A extends 'conversationOwner' ? string : null
}

/**
 * Wraps a route handler with the declared policy. Routes with dynamic
 * segments spell out both type arguments
 * (`defineRoute<{ id: string }, 'principal'>(...)`); routes without
 * params omit them and the access kind is inferred from the policy.
 */
export function defineRoute<
  A extends RouteAccessKind = RouteAccessKind,
  P = Record<string, never>
>(
  policy: RoutePolicy<A>,
  handler: (ctx: RouteContext<A, P>) => Response | Promise<Response>
): (request?: Request, ctx?: { params: Promise<P> }) => Promise<Response> {
  interface LooseRoutePolicy {
    mutation?: boolean
    feature?: FeatureId
    access: RouteAccessKind
    admin403?: string
    anonymousRateLimit?: AnonymousRateLimit
  }
  const loose = policy as LooseRoutePolicy

  return async (request, routeCtx) => {
    if (loose.mutation && !isSameOriginMutation(request as Request)) {
      return sameOriginError()
    }

    if (loose.feature && !(await hasFeature(loose.feature))) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    let resolvedPrincipal: Principal | null = null
    let resolvedOwnerId: string | null = null

    switch (loose.access) {
      case 'principal':
      case 'admin': {
        const auth = await requirePrincipal()
        if (auth.response) return auth.response
        if (loose.access === 'admin' && auth.principal.role !== 'admin') {
          return NextResponse.json({ error: loose.admin403 }, { status: 403 })
        }
        resolvedPrincipal = auth.principal
        break
      }
      case 'ask': {
        const auth = await requireAskPrincipal()
        if (auth.response) return auth.response
        resolvedPrincipal = auth.principal
        break
      }
      case 'conversationOwner': {
        const owner = await requireConversationOwner()
        if (owner.response) return owner.response
        resolvedOwnerId = owner.ownerId
        break
      }
      case 'anonymousRead':
        {
          const { allowAnonymousRead } = await getAccessFlags()
          if (!allowAnonymousRead) {
            const auth = await requirePrincipal()
            if (auth.response) return auth.response
            resolvedPrincipal = auth.principal
          }
        }
        break
    }

    if (loose.anonymousRateLimit) {
      const anonymous =
        loose.access === 'conversationOwner'
          ? resolvedOwnerId === ANONYMOUS_OWNER_ID
          : resolvedPrincipal === null
      const { bucket, max, windowMs } = loose.anonymousRateLimit
      if (
        anonymous &&
        isClientRateLimited(request as Request, bucket, max, windowMs)
      ) {
        return NextResponse.json(
          { error: 'Too many requests. Try again in a minute.' },
          { status: 429 }
        )
      }
    }

    return handler({
      request: request as Request,
      params: routeCtx?.params ?? (Promise.resolve({}) as Promise<P>),
      principal: resolvedPrincipal,
      ownerId: resolvedOwnerId
    } as RouteContext<A, P>)
  }
}
