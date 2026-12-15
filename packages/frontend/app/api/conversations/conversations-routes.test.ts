import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import {
  getShareById,
  getShareForConversation
} from '@/lib/ai/conversation-share-store'
import {
  requireConversationOwner,
  requirePrincipal,
  unauthenticatedResponse
} from '@/lib/api-auth'
import * as messagesRoute from './[id]/messages/route'
import * as conversationIdRoute from './[id]/route'
import * as shareRoute from './[id]/share/route'
import * as conversationsRoute from './route'

const tempDir = mkdtempSync(join(tmpdir(), 'conversations-test-'))
process.env.TRIPLESTORE_PROVIDER = 'generic'
process.env.SPARQL_ENDPOINT = 'http://sparql.test:8830/sparql'
process.env.WORKBENCH_URL = 'http://workbench.test'
process.env.RESOURCE_BASE_URI = 'http://workbench.test'
process.env.WORKBENCH_DB_PATH = join(tempDir, 'workbench.sqlite')
process.env.BOOTSTRAP_ADMIN_USERNAME = 'bootstrap-admin'
process.env.BOOTSTRAP_ADMIN_PASSWORD = 'bootstrap-password-not-used'

vi.mock('@/lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-auth')>()
  return {
    ...actual,
    requirePrincipal: vi.fn(),
    requireConversationOwner: vi.fn()
  }
})

function principalFor(id: string) {
  return { id, username: id, role: 'user' as const, mustChangePassword: false }
}

beforeEach(() => {
  vi.mocked(requirePrincipal).mockResolvedValue({
    principal: principalFor('user-1')
  })
  vi.mocked(requireConversationOwner).mockResolvedValue({
    ownerId: 'user-1'
  })
})

afterEach(() => {
  vi.mocked(requirePrincipal).mockReset()
  vi.mocked(requireConversationOwner).mockReset()
})

afterAll(() => {
  try {
    rmSync(tempDir, { recursive: true, force: true })
  } catch {
    // The SQLite file may still be open on some platforms; the temp
    // directory is outside the repo either way.
  }
})

function request(
  url: string,
  init: { method?: string; body?: string; origin?: string; ip?: string } = {}
): Request {
  const headers: Record<string, string> = {}
  if (init.origin) headers.origin = init.origin
  if (init.ip) headers['x-forwarded-for'] = init.ip
  return new Request(`http://workbench.test${url}`, {
    method: init.method ?? 'GET',
    ...(init.body === undefined ? {} : { body: init.body }),
    headers
  })
}

function idProps(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) }
}

async function postConversation(
  body?: unknown,
  ip?: string
): Promise<Response> {
  return conversationsRoute.POST(
    request('/api/conversations', {
      method: 'POST',
      origin: 'http://workbench.test',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(ip ? { ip } : {})
    })
  )
}

interface ConversationPayload {
  id: string
  title: string
  ownerId: string
  createdAt: string
  updatedAt: string
  messageCount: number
}

async function conversationOf(
  response: Response
): Promise<ConversationPayload> {
  const body = (await response.json()) as {
    conversation: ConversationPayload
  }
  return body.conversation
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function message(id: string, content: string) {
  return { id, role: 'user', content }
}

describe('POST /api/conversations (create)', () => {
  it('answers 201 with the full conversation shape and the default title', async () => {
    const response = await postConversation({})

    expect(response.status).toBe(201)
    const conversation = await conversationOf(response)
    expect(conversation.title).toBe('New chat')
    expect(conversation.ownerId).toBe('user-1')
    expect(conversation.messageCount).toBe(0)
    expect(conversation.id).toMatch(UUID_PATTERN)
    expect(conversation.createdAt).toBe(conversation.updatedAt)
  })

  it('honors a well-formed client-supplied UUID as the id', async () => {
    const requestedId = 'a1b2c3d4-e5f6-4a1b-8c2d-000000000001'

    const conversation = await conversationOf(
      await postConversation({ id: requestedId })
    )

    expect(conversation.id).toBe(requestedId)
  })

  it('silently replaces a malformed client id with a generated UUID', async () => {
    const conversation = await conversationOf(
      await postConversation({ id: 'not-a-uuid' })
    )

    expect(conversation.id).not.toBe('not-a-uuid')
    expect(conversation.id).toMatch(UUID_PATTERN)
  })

  it('trims the title and caps it at 120 characters', async () => {
    const conversation = await conversationOf(
      await postConversation({ title: `  ${'x'.repeat(300)}  ` })
    )

    expect(conversation.title).toBe('x'.repeat(120))
  })

  it('falls back to the default title for a blank or non-string title', async () => {
    for (const title of ['   ', 42, null]) {
      const conversation = await conversationOf(
        await postConversation({ title })
      )
      expect(conversation.title).toBe('New chat')
    }
  })

  it('treats an unparseable body as no title and still creates', async () => {
    const response = await conversationsRoute.POST(
      request('/api/conversations', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: 'not json'
      })
    )

    expect(response.status).toBe(201)
    const conversation = await conversationOf(response)
    expect(conversation.title).toBe('New chat')
  })

  it('rejects a cross-origin mutation with 403', async () => {
    const response = await conversationsRoute.POST(
      request('/api/conversations', {
        method: 'POST',
        origin: 'http://evil.test',
        body: JSON.stringify({})
      })
    )

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({
      error: 'Cross-origin mutations are not allowed'
    })
  })

  it('rejects a mutation with no Origin header at all', async () => {
    const response = await conversationsRoute.POST(
      request('/api/conversations', { method: 'POST', body: '{}' })
    )

    expect(response.status).toBe(403)
  })

  it('answers 401 from the owner guard without creating anything', async () => {
    vi.mocked(requireConversationOwner).mockResolvedValue({
      response: unauthenticatedResponse()
    })

    const response = await postConversation({})

    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toEqual({
      error: 'Authentication required'
    })
  })

  it('rate-limits anonymous creation after 10 requests per minute', async () => {
    vi.mocked(requireConversationOwner).mockResolvedValue({
      ownerId: 'anonymous'
    })

    for (let i = 0; i < 10; i++) {
      const response = await postConversation({}, '10.9.9.9')
      expect(response.status).toBe(201)
    }

    const limited = await postConversation({}, '10.9.9.9')
    expect(limited.status).toBe(429)
    await expect(limited.json()).resolves.toEqual({
      error: 'Too many requests. Try again in a minute.'
    })

    const otherClient = await postConversation({}, '10.9.9.10')
    expect(otherClient.status).toBe(201)
  })
})

describe('GET /api/conversations (list)', () => {
  it('lists only the caller conversations, newest update first', async () => {
    const first = await conversationOf(
      await postConversation({ title: 'first' })
    )
    // updated_at has millisecond precision; leave a real gap so the DESC
    // order is deterministic.
    await new Promise((resolve) => setTimeout(resolve, 5))
    const second = await conversationOf(
      await postConversation({ title: 'second' })
    )

    const response = await conversationsRoute.GET()

    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      conversations: Array<ConversationPayload>
    }
    const listed = body.conversations.map((c) => c.id)
    expect(listed).toContain(first.id)
    expect(listed).toContain(second.id)
    expect(listed.indexOf(second.id)).toBeLessThan(listed.indexOf(first.id))
    for (const entry of body.conversations) {
      expect(entry.ownerId).toBe('user-1')
      expect(entry).toHaveProperty('messageCount')
    }
  })
})

describe('GET /api/conversations/[id]', () => {
  it('returns the conversation with its stored messages in order', async () => {
    const created = await conversationOf(await postConversation({}))
    await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({
          messages: [message('m1', 'one'), message('m2', 'two')]
        })
      }),
      idProps(created.id)
    )

    const response = await conversationIdRoute.GET(
      request(`/api/conversations/${created.id}`),
      idProps(created.id)
    )

    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      conversation: ConversationPayload
      messages: Array<{ id: string; content: string }>
    }
    expect(body.conversation.id).toBe(created.id)
    expect(body.conversation.messageCount).toBe(2)
    expect(body.messages.map((m) => m.id)).toEqual(['m1', 'm2'])
    expect(body.messages[0].content).toBe('one')
  })

  it('answers 404 for another owner conversation', async () => {
    vi.mocked(requireConversationOwner).mockResolvedValue({
      ownerId: 'user-2'
    })
    const created = await conversationOf(await postConversation({}))

    vi.mocked(requirePrincipal).mockResolvedValue({
      principal: principalFor('user-1')
    })
    const response = await conversationIdRoute.GET(
      request(`/api/conversations/${created.id}`),
      idProps(created.id)
    )

    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({
      error: 'Conversation not found'
    })
  })

  it('answers 404 for an unknown id', async () => {
    const response = await conversationIdRoute.GET(
      request('/api/conversations/nope'),
      idProps('nope')
    )

    expect(response.status).toBe(404)
  })
})

describe('PUT /api/conversations/[id]/messages (replace)', () => {
  it('replaces the whole message list and reports the new count', async () => {
    const created = await conversationOf(await postConversation({}))
    await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({
          messages: [message('m1', 'one'), message('m2', 'two')]
        })
      }),
      idProps(created.id)
    )

    const response = await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({ messages: [message('m3', 'three')] })
      }),
      idProps(created.id)
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      ok: true,
      messageCount: 1
    })
    const fetched = await conversationIdRoute.GET(
      request(`/api/conversations/${created.id}`),
      idProps(created.id)
    )
    const body = (await fetched.json()) as {
      conversation: ConversationPayload
      messages: Array<{ id: string }>
    }
    expect(body.messages.map((m) => m.id)).toEqual(['m3'])
    expect(body.conversation.messageCount).toBe(1)
  })

  it('accepts assistant and system roles and arbitrary extra fields', async () => {
    const created = await conversationOf(await postConversation({}))

    const response = await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({
          messages: [
            { id: 'a', role: 'assistant', content: 'hi', toolCalls: [1, 2] },
            { id: 's', role: 'system', content: 'ctx' }
          ]
        })
      }),
      idProps(created.id)
    )

    expect(response.status).toBe(200)
    const fetched = await conversationIdRoute.GET(
      request(`/api/conversations/${created.id}`),
      idProps(created.id)
    )
    const body = (await fetched.json()) as {
      messages: Array<Record<string, unknown>>
    }
    expect(body.messages[0].toolCalls).toEqual([1, 2])
  })

  it('answers 400 with a fixed copy for a non-array messages payload', async () => {
    const created = await conversationOf(await postConversation({}))

    for (const payload of [{}, { messages: 'nope' }, null]) {
      const response = await messagesRoute.PUT(
        request('/api/conversations/x/messages', {
          method: 'PUT',
          origin: 'http://workbench.test',
          body: payload === null ? 'not json' : JSON.stringify(payload)
        }),
        idProps(created.id)
      )
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
        error: 'messages must be an array'
      })
    }
  })

  it('answers 400 when more than 200 messages are sent', async () => {
    const created = await conversationOf(await postConversation({}))
    const tooMany = Array.from({ length: 201 }, (_, i) => message(`m${i}`, 'x'))

    const response = await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({ messages: tooMany })
      }),
      idProps(created.id)
    )

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      error: 'messages must contain at most 200 items'
    })
  })

  it('answers 400 with the store copy when a message lacks a valid id or role', async () => {
    const created = await conversationOf(await postConversation({}))

    const response = await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({
          messages: [{ id: 'm1', role: 'tool', content: 'x' }]
        })
      }),
      idProps(created.id)
    )

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      error:
        'Messages must be an array of at most 200 objects with a string id and a user, assistant, or system role'
    })
  })

  it('answers 400 when the serialized messages total over 4M characters', async () => {
    const created = await conversationOf(await postConversation({}))
    const oversized = [
      message('m1', 'x'.repeat(4_000_000)),
      message('m2', 'y'.repeat(96))
    ]

    const response = await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({ messages: oversized })
      }),
      idProps(created.id)
    )

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      error: 'Messages must total at most 4000000 characters'
    })
  })

  it('answers 404 for an unknown conversation', async () => {
    const response = await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({ messages: [message('m1', 'one')] })
      }),
      idProps('no-such-conversation')
    )

    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({
      error: 'Conversation not found'
    })
  })

  it('answers 404 for another owner conversation and stores nothing', async () => {
    const created = await conversationOf(await postConversation({}))
    vi.mocked(requireConversationOwner).mockResolvedValue({
      ownerId: 'user-2'
    })

    const response = await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({ messages: [message('m1', 'one')] })
      }),
      idProps(created.id)
    )

    expect(response.status).toBe(404)
    vi.mocked(requireConversationOwner).mockResolvedValue({
      ownerId: 'user-1'
    })
    const fetched = await conversationIdRoute.GET(
      request(`/api/conversations/${created.id}`),
      idProps(created.id)
    )
    const body = (await fetched.json()) as { messages: unknown[] }
    expect(body.messages).toEqual([])
  })

  it('rejects a cross-origin mutation with 403', async () => {
    const response = await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://evil.test',
        body: JSON.stringify({ messages: [] })
      }),
      idProps('any')
    )

    expect(response.status).toBe(403)
  })

  it('answers 401 from the owner guard', async () => {
    vi.mocked(requireConversationOwner).mockResolvedValue({
      response: unauthenticatedResponse()
    })

    const response = await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({ messages: [] })
      }),
      idProps('any')
    )

    expect(response.status).toBe(401)
  })

  it('rate-limits anonymous replacement after 30 requests per minute', async () => {
    vi.mocked(requireConversationOwner).mockResolvedValue({
      ownerId: 'anonymous'
    })
    const created = await conversationOf(await postConversation({}))

    for (let i = 0; i < 30; i++) {
      const response = await messagesRoute.PUT(
        request('/api/conversations/x/messages', {
          method: 'PUT',
          origin: 'http://workbench.test',
          ip: '10.8.8.8',
          body: JSON.stringify({ messages: [] })
        }),
        idProps(created.id)
      )
      expect(response.status).toBe(200)
    }

    const limited = await messagesRoute.PUT(
      request('/api/conversations/x/messages', {
        method: 'PUT',
        origin: 'http://workbench.test',
        ip: '10.8.8.8',
        body: JSON.stringify({ messages: [] })
      }),
      idProps(created.id)
    )
    expect(limited.status).toBe(429)
  })
})

async function putShare(
  id: string,
  messages: unknown[],
  ip?: string
): Promise<Response> {
  return shareRoute.PUT(
    request('/api/conversations/x/share', {
      method: 'PUT',
      origin: 'http://workbench.test',
      body: JSON.stringify({ messages }),
      ...(ip ? { ip } : {})
    }),
    idProps(id)
  )
}

describe('GET /api/conversations/[id]/share (share status)', () => {
  it('answers 200 with an explicit unshared flag for an own unshared conversation', async () => {
    const created = await conversationOf(await postConversation({}))

    const read = await shareRoute.GET(
      request(`/api/conversations/${created.id}/share`),
      idProps(created.id)
    )

    expect(read.status).toBe(200)
    await expect(read.json()).resolves.toEqual({ shared: false })
  })

  it('keeps 404 for a conversation that does not exist', async () => {
    const read = await shareRoute.GET(
      request('/api/conversations/no-such-conversation/share'),
      idProps('no-such-conversation')
    )

    expect(read.status).toBe(404)
    await expect(read.json()).resolves.toEqual({
      error: 'Conversation not found'
    })
  })

  it('keeps 404 for another owner conversation', async () => {
    const created = await conversationOf(await postConversation({}))
    vi.mocked(requirePrincipal).mockResolvedValue({
      principal: principalFor('user-2')
    })

    const read = await shareRoute.GET(
      request(`/api/conversations/${created.id}/share`),
      idProps(created.id)
    )

    expect(read.status).toBe(404)
    await expect(read.json()).resolves.toEqual({
      error: 'Conversation not found'
    })
  })
})

describe('PUT /api/conversations/[id]/share (upsert)', () => {
  it('creates a share and returns it through the share read endpoint', async () => {
    const created = await conversationOf(await postConversation({}))

    const response = await putShare(created.id, [
      message('m1', 'one'),
      message('m2', 'two')
    ])

    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      share: {
        id: string
        messageCount: number
        createdAt: string
        updatedAt: string
      }
    }
    expect(body.share.messageCount).toBe(2)
    expect(body.share.id).toMatch(UUID_PATTERN)
    expect(body.share.createdAt).toBe(body.share.updatedAt)

    const read = await shareRoute.GET(
      request(`/api/conversations/${created.id}/share`),
      idProps(created.id)
    )
    expect(read.status).toBe(200)
    await expect(read.json()).resolves.toEqual(body)
  })

  it('exposes exactly the four share fields, without title or messages', async () => {
    const created = await conversationOf(
      await postConversation({ title: 'shared title' })
    )

    await putShare(created.id, [message('m1', 'one')])

    const read = await shareRoute.GET(
      request(`/api/conversations/${created.id}/share`),
      idProps(created.id)
    )
    expect(read.status).toBe(200)
    const body = (await read.json()) as {
      share: Record<string, unknown>
    }
    expect(Object.keys(body.share).sort()).toEqual([
      'createdAt',
      'id',
      'messageCount',
      'updatedAt'
    ])
  })

  it('replaces the shared messages on re-upsert and keeps the share id', async () => {
    const created = await conversationOf(await postConversation({}))
    const first = (await (
      await putShare(created.id, [message('m1', 'one')])
    ).json()) as { share: { id: string; messageCount: number } }

    const secondResponse = await putShare(created.id, [
      message('m2', 'two'),
      message('m3', 'three')
    ])
    const second = (await secondResponse.json()) as {
      share: { id: string; messageCount: number }
    }

    expect(secondResponse.status).toBe(200)
    expect(second.share.id).toBe(first.share.id)
    expect(second.share.messageCount).toBe(2)

    const read = await shareRoute.GET(
      request(`/api/conversations/${created.id}/share`),
      idProps(created.id)
    )
    const body = (await read.json()) as {
      share: { id: string; messageCount: number }
    }
    expect(body.share.id).toBe(second.share.id)
  })

  it('answers 400 with a fixed copy for a non-array messages payload', async () => {
    const created = await conversationOf(await postConversation({}))

    for (const payload of [{}, { messages: 3 }]) {
      const response = await shareRoute.PUT(
        request('/api/conversations/x/share', {
          method: 'PUT',
          origin: 'http://workbench.test',
          body: JSON.stringify(payload)
        }),
        idProps(created.id)
      )
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({
        error: 'messages must be an array'
      })
    }
  })

  it('answers 400 for an empty message array, unlike message replacement', async () => {
    const created = await conversationOf(await postConversation({}))

    const response = await putShare(created.id, [])

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      error:
        'Messages must be a non-empty array of at most 200 objects with a string id and a user, assistant, or system role'
    })
  })

  it('answers 400 when the serialized messages total over 4M characters', async () => {
    const created = await conversationOf(await postConversation({}))

    const response = await putShare(created.id, [
      message('m1', 'x'.repeat(4_000_000))
    ])

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      error: 'Messages must total at most 4000000 characters'
    })
  })

  it('answers 404 for an unknown conversation', async () => {
    const response = await putShare('no-such-conversation', [
      message('m1', 'one')
    ])

    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({
      error: 'Conversation not found'
    })
  })

  it('answers 404 when sharing another owner conversation', async () => {
    const created = await conversationOf(await postConversation({}))
    vi.mocked(requirePrincipal).mockResolvedValue({
      principal: principalFor('user-2')
    })

    const response = await putShare(created.id, [message('m1', 'one')])

    expect(response.status).toBe(404)
  })

  it('rejects a cross-origin mutation with 403', async () => {
    const response = await shareRoute.PUT(
      request('/api/conversations/x/share', {
        method: 'PUT',
        origin: 'http://evil.test',
        body: JSON.stringify({ messages: [message('m1', 'one')] })
      }),
      idProps('any')
    )

    expect(response.status).toBe(403)
  })

  it('answers 401 from the principal guard', async () => {
    vi.mocked(requirePrincipal).mockResolvedValue({
      response: unauthenticatedResponse()
    })

    const response = await shareRoute.PUT(
      request('/api/conversations/x/share', {
        method: 'PUT',
        origin: 'http://workbench.test',
        body: JSON.stringify({ messages: [message('m1', 'one')] })
      }),
      idProps('any')
    )

    expect(response.status).toBe(401)
  })
})

describe('conversation-share-store (direct store behavior)', () => {
  it('snapshots the conversation title at share time and keeps it on rename', async () => {
    const created = await conversationOf(
      await postConversation({ title: 'title at share time' })
    )
    await putShare(created.id, [message('m1', 'one')])

    const share = await getShareForConversation(created.id, 'user-1')
    expect(share).not.toBeNull()
    expect(share?.title).toBe('title at share time')
    expect(share?.messages).toEqual([message('m1', 'one')])
    expect(share?.conversationId).toBe(created.id)
    expect(share?.ownerId).toBe('user-1')

    const byId = share ? await getShareById(share.id) : null
    expect(byId?.title).toBe('title at share time')
  })

  it('re-upsert updates messages and message count on the same row', async () => {
    const created = await conversationOf(await postConversation({}))
    await putShare(created.id, [message('m1', 'one')])
    await putShare(created.id, [message('m2', 'two'), message('m3', 'three')])

    const share = await getShareForConversation(created.id, 'user-1')
    expect(share?.messageCount).toBe(2)
    expect(share?.messages.map((m) => (m as { id: string }).id)).toEqual([
      'm2',
      'm3'
    ])
  })

  it('returns null for a conversation the owner does not hold', async () => {
    const created = await conversationOf(await postConversation({}))

    const share = await getShareForConversation(created.id, 'someone-else')
    expect(share).toBeNull()
  })
})
