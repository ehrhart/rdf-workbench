import { NextResponse } from 'next/server'
import {
  createConversation,
  listConversations
} from '@/lib/ai/conversation-store'
import { defineRoute } from '@/lib/route'
import { errorResponse } from './shared'

export const GET = defineRoute(
  { access: 'principal' },
  async ({ principal }) => {
    try {
      const conversations = await listConversations(principal.id)
      return NextResponse.json({ conversations })
    } catch (error) {
      return errorResponse('conversations', error)
    }
  }
)

export const POST = defineRoute(
  {
    mutation: true,
    access: 'conversationOwner',
    anonymousRateLimit: { bucket: 'conversations', max: 10, windowMs: 60_000 }
  },
  async ({ request, ownerId }) => {
    try {
      const payload = (await request.json().catch(() => null)) as {
        id?: unknown
        title?: unknown
      } | null
      const title =
        typeof payload?.title === 'string' ? payload.title : undefined
      const requestedId =
        typeof payload?.id === 'string' ? payload.id : undefined
      const conversation = await createConversation(ownerId, title, {
        id: requestedId
      })
      return NextResponse.json({ conversation }, { status: 201 })
    } catch (error) {
      return errorResponse('conversations', error)
    }
  }
)
