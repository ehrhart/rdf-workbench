import { NextResponse } from 'next/server'
import { getAccessFlags } from '@/lib/access/access-flags'
import {
  SAVED_QUERIES_UNAVAILABLE,
  savedQueriesErrorResponse
} from '@/lib/action-result'
import {
  requirePrincipal,
  requirePrincipalWithCopy,
  resolveOptionalViewer
} from '@/lib/api-auth'
import { getWorkbenchRuntime } from '@/lib/runtime'
import type { Principal } from '@/lib/runtime/contracts'
import { isSameOriginMutation, sameOriginError } from '@/lib/same-origin'

const errorResponse = (error: unknown, hasSession: boolean) =>
  savedQueriesErrorResponse(
    error,
    hasSession,
    'saved queries API error',
    SAVED_QUERIES_UNAVAILABLE
  )

async function listSavedQueries(
  principal: Principal | null
): Promise<NextResponse> {
  try {
    const runtime = await getWorkbenchRuntime()
    const viewerId = principal ? principal.id : null
    const items = await runtime.savedQueries.list(viewerId)
    const seesOwners = principal?.role === 'admin'
    const visibleItems = seesOwners
      ? items
      : items.map((item) =>
          item.ownerId === viewerId ? item : { ...item, ownerUsername: '' }
        )
    return NextResponse.json({ items: visibleItems })
  } catch (error) {
    return errorResponse(error, Boolean(principal))
  }
}

export async function GET() {
  const { allowAnonymousRead } = await getAccessFlags()
  if (!allowAnonymousRead) {
    const auth = await requirePrincipal()
    if (auth.response) return auth.response
    return listSavedQueries(auth.principal)
  }

  const viewer = await resolveOptionalViewer()
  if (viewer.response) return viewer.response
  return listSavedQueries(viewer.principal)
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return sameOriginError()
  const auth = await requirePrincipalWithCopy('Sign in to save queries')
  if (auth.response) return auth.response

  try {
    const runtime = await getWorkbenchRuntime()
    const payload = await request.json().catch(() => null)
    const name = payload?.name?.toString?.() ?? ''
    const query = payload?.query?.toString?.() ?? ''

    const saved = await runtime.savedQueries.create(
      { name, query },
      auth.principal
    )

    return NextResponse.json(saved, { status: 201 })
  } catch (error) {
    return errorResponse(error, true)
  }
}
