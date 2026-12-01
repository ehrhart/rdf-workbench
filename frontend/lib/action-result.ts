import { NextResponse } from 'next/server'
import { AuthError, ConnectionError, QueryError } from '@/lib/errors'

export interface ActionResult {
  ok: boolean
  message: string
}

export function toMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function jsonError(
  message: string,
  status: number,
  code?: string
): NextResponse {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status }
  )
}

export const SAVED_QUERIES_UNAVAILABLE =
  'Saved queries are unavailable right now'

export function savedQueriesErrorResponse(
  error: unknown,
  hasSession: boolean,
  scope: string,
  fallback: string
): NextResponse {
  if (error instanceof ConnectionError) {
    return NextResponse.json(
      { error: SAVED_QUERIES_UNAVAILABLE },
      { status: 503 }
    )
  }

  if (error instanceof AuthError) {
    return NextResponse.json(
      { error: error.message },
      { status: hasSession ? 403 : 401 }
    )
  }

  if (error instanceof QueryError) {
    const status = /not found/i.test(error.message) ? 404 : 400
    return NextResponse.json({ error: error.message }, { status })
  }

  console.error(`Unexpected ${scope}:`, error)
  return NextResponse.json({ error: fallback }, { status: 500 })
}
