import type { ToolUIPart, UIMessage } from 'ai'
import { describe, expect, it } from 'vitest'
import {
  asQueryInput,
  asQueryOutput,
  asSearchOutput,
  asToolPart,
  buildAssistantItems,
  buildFooterSegments,
  compactCount,
  humanizeChatError,
  isReasoningPart,
  splitSparqlBlocks
} from '@/components/ask/assistant-items'

type ChatPart = UIMessage['parts'][number]

const textPart = (text: string): ChatPart => ({ type: 'text', text })

const reasoningPart = (text: string): ChatPart => ({
  type: 'reasoning',
  text,
  state: 'done'
})

const toolPart = (part: Record<string, unknown>): ToolUIPart =>
  part as unknown as ToolUIPart

const searchPart = (toolCallId: string, results: string[]): ToolUIPart =>
  toolPart({
    type: 'tool-search_entities',
    toolCallId,
    state: 'output-available',
    input: { query: 'entity' },
    output: { results: results.map((resource) => ({ resource })) }
  })

const queryPart = (
  toolCallId: string,
  output: Record<string, unknown>,
  inputQuery?: string
): ToolUIPart =>
  toolPart({
    type: 'tool-run_readonly_query',
    toolCallId,
    state: 'output-available',
    ...(inputQuery === undefined ? {} : { input: { query: inputQuery } }),
    output
  })

const message = (parts: ChatPart[]): UIMessage => ({
  id: 'm1',
  role: 'assistant',
  parts
})

describe('splitSparqlBlocks', () => {
  it('splits prose and sparql fences in order', () => {
    const blocks = splitSparqlBlocks('before\n```sparql\nSELECT 1\n```\nafter')
    expect(blocks).toEqual([
      { kind: 'text', content: 'before\n' },
      { kind: 'sparql', content: 'SELECT 1' },
      { kind: 'text', content: '\nafter' }
    ])
  })

  it('accepts untagged fences and trims their content', () => {
    const blocks = splitSparqlBlocks('```\n  SELECT 2\n```')
    expect(blocks).toEqual([{ kind: 'sparql', content: 'SELECT 2' }])
  })

  it('keeps plain prose as one text block', () => {
    expect(splitSparqlBlocks('no fences here')).toEqual([
      { kind: 'text', content: 'no fences here' }
    ])
  })

  it('returns nothing for an empty message', () => {
    expect(splitSparqlBlocks('')).toEqual([])
  })
})

describe('compactCount', () => {
  it('renders small counts as-is', () => {
    expect(compactCount(0)).toBe('0')
    expect(compactCount(999)).toBe('999')
  })

  it('abbreviates thousands and millions', () => {
    expect(compactCount(1000)).toBe('1k')
    expect(compactCount(1234)).toBe('1.2k')
    expect(compactCount(1_000_000)).toBe('1M')
    expect(compactCount(2_500_000)).toBe('2.5M')
  })
})

describe('humanizeChatError', () => {
  it('unwraps a JSON error payload', () => {
    expect(humanizeChatError('{"error":"Boom"}')).toBe('Boom')
  })

  it('passes through plain messages and non-error JSON', () => {
    expect(humanizeChatError('plain failure')).toBe('plain failure')
    expect(humanizeChatError('{"error":42}')).toBe('{"error":42}')
  })

  it('passes through broken JSON', () => {
    expect(humanizeChatError('{oops')).toBe('{oops')
  })
})

describe('part narrowing', () => {
  it('detects reasoning parts', () => {
    expect(isReasoningPart(reasoningPart('hmm'))).toBe(true)
    expect(isReasoningPart(textPart('hi'))).toBe(false)
  })

  it('narrows tool parts by their type prefix', () => {
    const part = asToolPart(queryPart('q1', { ok: true }))
    expect(part).not.toBeNull()
    expect(asToolPart(textPart('hi'))).toBeNull()
  })

  it('reads query output, input, and search results defensively', () => {
    const query = queryPart('q1', { ok: false, error: 'bad' }, 'SELECT 1')
    expect(asQueryOutput(query)).toEqual({ ok: false, error: 'bad' })
    expect(asQueryInput(query)).toBe('SELECT 1')

    const search = searchPart('s1', ['http://ex.org/a'])
    expect(asSearchOutput(search)?.results).toHaveLength(1)
    expect(asQueryOutput(search)).toBeNull()
  })
})

describe('buildAssistantItems', () => {
  it('keys text and sparql items by occurrence counters, not array indices', () => {
    const items = buildAssistantItems(
      message([
        textPart('```sparql\nSELECT 1\n```'),
        reasoningPart('thinking'),
        textPart('```sparql\nSELECT 2\n```')
      ])
    )

    expect(items.map((item) => item.key)).toEqual([
      'query-1-1',
      'reasoning-1',
      'query-2-1'
    ])
  })

  it('skips blank text blocks and keeps prose', () => {
    const items = buildAssistantItems(
      message([textPart('   \n'), textPart('answer')])
    )
    expect(items).toEqual([
      { kind: 'text', key: 'text-2-1', content: 'answer' }
    ])
  })

  it('marks only the last query as the final query', () => {
    const items = buildAssistantItems(
      message([
        textPart('```sparql\nSELECT 1\n```'),
        textPart('```sparql\nSELECT 2\n```')
      ])
    )
    expect(
      items.map((item) => (item.kind === 'query' ? item.isFinalQuery : null))
    ).toEqual([false, true])
  })

  it('threads the previous failed query into the next successful query tool call', () => {
    const items = buildAssistantItems(
      message([
        queryPart('q1', { ok: false, error: 'bad', query: 'SELECT bad' }),
        queryPart('q2', { ok: true, kind: 'bindings', rowCount: 1 })
      ])
    )

    const first = items[0]
    const second = items[1]
    expect(
      first.kind === 'tool-query' ? first.previousFailedQuery : null
    ).toBeNull()
    expect(
      second.kind === 'tool-query' ? second.previousFailedQuery : null
    ).toBe('SELECT bad')
  })

  it('falls back to the tool input query when the failure has no query', () => {
    const items = buildAssistantItems(
      message([
        queryPart('q1', { ok: false, error: 'bad' }, 'SELECT fallback'),
        queryPart('q2', { ok: true, kind: 'bindings', rowCount: 1 })
      ])
    )
    const item = items[1]
    expect(item.kind === 'tool-query' ? item.previousFailedQuery : null).toBe(
      'SELECT fallback'
    )
  })

  it('clears the failed-query thread after a success and maps search calls', () => {
    const items = buildAssistantItems(
      message([
        queryPart('q1', { ok: false, query: 'SELECT bad' }),
        queryPart('q2', { ok: true, kind: 'bindings', rowCount: 0 }),
        queryPart('q3', { ok: true, kind: 'bindings', rowCount: 2 }),
        searchPart('s1', [])
      ])
    )

    expect(
      items.map((item) =>
        item.kind === 'tool-query' ? item.previousFailedQuery : undefined
      )
    ).toEqual([null, 'SELECT bad', null, undefined])
    expect(items[3]).toMatchObject({ kind: 'tool-search', key: 's1' })
  })
})

describe('buildFooterSegments', () => {
  it('reports duration, steps, and token usage', () => {
    const segments = buildFooterSegments([], {
      durationMs: 1500,
      stepCount: 2,
      usage: { inputTokens: 2500, outputTokens: 1_000_000 }
    })
    expect(segments).toEqual(['1.5s', '2 steps', '↑2.5k ↓1M'])
  })

  it('counts queries and entity searches in the parts', () => {
    const segments = buildFooterSegments(
      [
        queryPart('q1', { ok: true }),
        queryPart('q2', { ok: false }),
        searchPart('s1', []),
        searchPart('s2', [])
      ],
      {}
    )
    expect(segments).toEqual(['2 queries', '2 entity searches'])
  })

  it('singularizes one query and one step', () => {
    expect(
      buildFooterSegments([queryPart('q1', { ok: true })], { stepCount: 1 })
    ).toEqual(['1 step', '1 query'])
  })

  it('returns nothing without metadata or tool calls', () => {
    expect(buildFooterSegments([], {})).toEqual([])
  })
})
