import { NextResponse } from 'next/server'
import {
  MAX_CONVERSATION_MESSAGES,
  replaceMessages
} from '@/lib/ai/conversation-store'
import { defineRoute } from '@/lib/route'
import { errorResponse, notFound } from '../../shared'

export const PUT = defineRoute<'conversationOwner', { id: string }>(
  {
    mutation: true,
    access: 'conversationOwner',
    anonymousRateLimit: {
      bucket: 'conversation-messages',
      max: 30,
      windowMs: 60_000
    }
  },
  async ({ request, params, ownerId }) => {
    try {
      const payload = (await request.json().catch(() => null)) as {
        messages?: unknown
      } | null
      const { messages } = payload ?? {}
      if (!Array.isArray(messages)) {
        return NextResponse.json(
          { error: 'messages must be an array' },
          { status: 400 }
        )
      }
      if (messages.length > MAX_CONVERSATION_MESSAGES) {
        return NextResponse.json(
          {
            error: `messages must contain at most ${MAX_CONVERSATION_MESSAGES} items`
          },
          { status: 400 }
        )
      }

      const { id } = await params
      const messageCount = await replaceMessages(id, ownerId, messages)
      if (messageCount === null) return notFound()
      return NextResponse.json({ ok: true, messageCount })
    } catch (error) {
      return errorResponse('conversation messages', error)
    }
  }
)
