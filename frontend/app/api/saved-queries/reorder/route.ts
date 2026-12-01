import { NextResponse } from 'next/server'
import { savedQueriesErrorResponse } from '@/lib/action-result'
import { getWorkbenchRuntime } from '@/lib/runtime'
import { isSameOriginMutation, sameOriginError } from '@/lib/same-origin'

const errorResponse = (error: unknown, hasSession: boolean) =>
  savedQueriesErrorResponse(
    error,
    hasSession,
    'saved query reorder API error',
    "Couldn't save the new order"
  )

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return sameOriginError()
  const runtime = await getWorkbenchRuntime()
  const session = await runtime.auth.getPrincipal()

  if (!session) {
    return NextResponse.json(
      { error: 'Sign in to reorder saved queries' },
      { status: 401 }
    )
  }

  if (session.role !== 'admin') {
    return NextResponse.json(
      { error: 'Only admins can reorder saved queries' },
      { status: 403 }
    )
  }

  try {
    const payload = await request.json().catch(() => null)
    const raw = Array.isArray(payload?.order) ? payload.order : []

    const order = raw
      .filter(
        (item: unknown): item is { id: string; position: number } =>
          Boolean(item) &&
          typeof (item as { id?: unknown }).id === 'string' &&
          typeof (item as { position?: unknown }).position === 'number'
      )
      .map((item: { id: string; position: number }) => ({
        id: item.id,
        position: Math.trunc(item.position)
      }))

    if (order.length === 0) {
      return NextResponse.json({ error: 'Nothing to reorder' }, { status: 400 })
    }

    await runtime.savedQueries.reorder(order, session)

    return NextResponse.json({ success: true })
  } catch (error) {
    return errorResponse(error, true)
  }
}
