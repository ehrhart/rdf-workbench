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
import { isSameOriginMutation, sameOriginError } from '@/lib/same-origin'

const errorResponse = (error: unknown, hasSession: boolean) =>
  savedQueriesErrorResponse(
    error,
    hasSession,
    'saved query API error',
    SAVED_QUERIES_UNAVAILABLE
  )

async function getSavedQuery(
  id: string,
  viewerId: string | null,
  hasSession: boolean
): Promise<NextResponse> {
  try {
    const runtime = await getWorkbenchRuntime()
    const saved = await runtime.savedQueries.get(id, viewerId)

    if (!saved) {
      return NextResponse.json(
        { error: 'That saved query does not exist' },
        { status: 404 }
      )
    }

    return NextResponse.json(saved)
  } catch (error) {
    return errorResponse(error, hasSession)
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { allowAnonymousRead } = await getAccessFlags()
  if (!allowAnonymousRead) {
    const auth = await requirePrincipal()
    if (auth.response) return auth.response
    const { id } = await params
    return getSavedQuery(id, auth.principal.id, true)
  }

  const viewer = await resolveOptionalViewer()
  if (viewer.response) return viewer.response
  const { id } = await params
  return getSavedQuery(id, viewer.principal?.id ?? null, false)
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginMutation(request)) return sameOriginError()
  const auth = await requirePrincipalWithCopy('Sign in to update saved queries')
  if (auth.response) return auth.response

  try {
    const runtime = await getWorkbenchRuntime()
    const payload = await request.json().catch(() => null)
    const name = payload?.name?.toString?.() ?? ''
    const query = payload?.query?.toString?.() ?? ''

    const { id } = await params

    const updated = await runtime.savedQueries.update(
      id,
      { name, query },
      auth.principal
    )

    return NextResponse.json(updated)
  } catch (error) {
    return errorResponse(error, true)
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginMutation(request)) return sameOriginError()
  const auth = await requirePrincipalWithCopy('Sign in to delete saved queries')
  if (auth.response) return auth.response

  try {
    const runtime = await getWorkbenchRuntime()
    const { id } = await params
    await runtime.savedQueries.delete(id, auth.principal)

    return NextResponse.json({ success: true })
  } catch (error) {
    return errorResponse(error, true)
  }
}
