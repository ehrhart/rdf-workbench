import { NextResponse } from 'next/server'
import {
  deleteConversation,
  getConversation,
  getMessages,
  renameConversation
} from '@/lib/ai/conversation-store'
import { defineRoute } from '@/lib/route'
import { errorResponse, notFound } from '../shared'

export const GET = defineRoute<'principal', { id: string }>(
  { access: 'principal' },
  async ({ params, principal }) => {
    try {
      const { id } = await params
      const conversation = await getConversation(id, principal.id)
      if (!conversation) return notFound()
      const messages = await getMessages(id, principal.id)
      return NextResponse.json({ conversation, messages })
    } catch (error) {
      return errorResponse('conversation', error)
    }
  }
)

export const PATCH = defineRoute<'principal', { id: string }>(
  { mutation: true, access: 'principal' },
  async ({ request, params, principal }) => {
    try {
      const payload = (await request.json().catch(() => null)) as {
        title?: unknown
      } | null
      const title = typeof payload?.title === 'string' ? payload.title : ''

      const { id } = await params
      const conversation = await renameConversation(id, principal.id, title)
      if (!conversation) return notFound()
      return NextResponse.json({ conversation })
    } catch (error) {
      return errorResponse('conversation', error)
    }
  }
)

export const DELETE = defineRoute<'principal', { id: string }>(
  { mutation: true, access: 'principal' },
  async ({ params, principal }) => {
    try {
      const { id } = await params
      const deleted = await deleteConversation(id, principal.id)
      if (!deleted) return notFound()
      return NextResponse.json({ ok: true })
    } catch (error) {
      return errorResponse('conversation', error)
    }
  }
)
