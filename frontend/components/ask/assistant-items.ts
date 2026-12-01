import type { ToolUIPart, UIMessage } from 'ai'
import { isTextPart } from '@/components/ask/chat-session'
import type {
  AskMessageMetadata,
  RunQueryOutput,
  SearchEntitiesOutput
} from '@/lib/ai/ask-contract'

type ChatPart = UIMessage['parts'][number]

export function isReasoningPart(
  part: ChatPart
): part is Extract<ChatPart, { type: 'reasoning' }> {
  return part.type === 'reasoning'
}

export function asToolPart(part: ChatPart): ToolUIPart | null {
  return part.type.startsWith('tool-') ? (part as ToolUIPart) : null
}

export function asSearchOutput(part: ToolUIPart): SearchEntitiesOutput | null {
  const output = part.output
  if (
    output &&
    typeof output === 'object' &&
    'results' in output &&
    Array.isArray((output as SearchEntitiesOutput).results)
  ) {
    return output as SearchEntitiesOutput
  }
  return null
}

export function asQueryOutput(part: ToolUIPart): RunQueryOutput | null {
  const output = part.output
  if (output && typeof output === 'object' && 'ok' in output) {
    return output as RunQueryOutput
  }
  return null
}

export function asQueryInput(part: ToolUIPart): string | null {
  const input = part.input
  if (input && typeof input === 'object' && 'query' in input) {
    return String((input as { query: unknown }).query)
  }
  return null
}

export function humanizeChatError(message: string): string {
  try {
    const payload = JSON.parse(message) as { error?: unknown }
    if (typeof payload.error === 'string' && payload.error) {
      return payload.error
    }
  } catch {
    return message
  }
  return message
}

interface TextBlock {
  kind: 'text' | 'sparql'
  content: string
}

export function splitSparqlBlocks(text: string): TextBlock[] {
  const blocks: TextBlock[] = []
  const pattern = /```(?:sparql)?\n?([\s\S]*?)```/g
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > cursor) {
      blocks.push({ kind: 'text', content: text.slice(cursor, match.index) })
    }
    blocks.push({ kind: 'sparql', content: (match[1] ?? '').trim() })
    cursor = match.index + match[0].length
  }
  if (cursor < text.length) {
    blocks.push({ kind: 'text', content: text.slice(cursor) })
  }
  return blocks
}

export function compactCount(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000
    return `${Number.isInteger(millions) ? String(millions) : millions.toFixed(1)}M`
  }
  if (value >= 1000) {
    const thousands = value / 1000
    return `${Number.isInteger(thousands) ? String(thousands) : thousands.toFixed(1)}k`
  }
  return String(value)
}

export type AssistantItem =
  | {
      kind: 'reasoning'
      key: string
      state: 'streaming' | 'done' | undefined
      text: string
    }
  | { kind: 'text'; key: string; content: string }
  | { kind: 'query'; key: string; content: string; isFinalQuery: boolean }
  | { kind: 'tool-search'; key: string; part: ToolUIPart }
  | {
      kind: 'tool-query'
      key: string
      part: ToolUIPart
      previousFailedQuery: string | null
    }

/**
 * Keys stay content-independent (occurrence counters and toolCallIds, never
 * array indices) so they survive streaming updates.
 */
export function buildAssistantItems(message: UIMessage): AssistantItem[] {
  const items: AssistantItem[] = []
  let reasoningNumber = 0
  let textPartNumber = 0
  let failedQuery: string | null = null

  for (const part of message.parts) {
    if (isReasoningPart(part)) {
      reasoningNumber += 1
      items.push({
        kind: 'reasoning',
        key: `reasoning-${reasoningNumber}`,
        state: part.state,
        text: part.text
      })
      continue
    }
    if (isTextPart(part)) {
      textPartNumber += 1
      let textBlockNumber = 0
      let sparqlBlockNumber = 0
      for (const block of splitSparqlBlocks(part.text)) {
        if (block.kind === 'text') {
          const content = block.content.trim()
          if (!content) continue
          textBlockNumber += 1
          items.push({
            kind: 'text',
            key: `text-${textPartNumber}-${textBlockNumber}`,
            content
          })
        } else {
          sparqlBlockNumber += 1
          items.push({
            kind: 'query',
            key: `query-${textPartNumber}-${sparqlBlockNumber}`,
            content: block.content,
            isFinalQuery: false
          })
        }
      }
      continue
    }
    const toolPart = asToolPart(part)
    if (
      toolPart?.type === 'tool-search_entities' ||
      toolPart?.type === 'tool-search_vocabulary'
    ) {
      items.push({
        kind: 'tool-search',
        key: toolPart.toolCallId,
        part: toolPart
      })
      continue
    }
    if (toolPart?.type === 'tool-run_readonly_query') {
      const output = asQueryOutput(toolPart)
      if (output && !output.ok) {
        failedQuery = output.query ?? asQueryInput(toolPart) ?? null
      }
      items.push({
        kind: 'tool-query',
        key: toolPart.toolCallId,
        part: toolPart,
        previousFailedQuery: output?.ok ? failedQuery : null
      })
      if (output?.ok) failedQuery = null
    }
  }

  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]
    if (item.kind === 'query') {
      item.isFinalQuery = true
      break
    }
  }

  return items
}

export function buildFooterSegments(
  parts: ChatPart[],
  metadata: Partial<AskMessageMetadata>
): string[] {
  const segments: string[] = []
  if (typeof metadata.durationMs === 'number') {
    segments.push(`${(metadata.durationMs / 1000).toFixed(1)}s`)
  }
  if (typeof metadata.stepCount === 'number') {
    segments.push(
      `${metadata.stepCount} ${metadata.stepCount === 1 ? 'step' : 'steps'}`
    )
  }
  const inputTokens = metadata.usage?.inputTokens
  const outputTokens = metadata.usage?.outputTokens
  if (typeof inputTokens === 'number' || typeof outputTokens === 'number') {
    const usage: string[] = []
    if (typeof inputTokens === 'number')
      usage.push(`↑${compactCount(inputTokens)}`)
    if (typeof outputTokens === 'number') {
      usage.push(`↓${compactCount(outputTokens)}`)
    }
    if (usage.length > 0) segments.push(usage.join(' '))
  }
  let queries = 0
  let searches = 0
  for (const part of parts) {
    const toolPart = asToolPart(part)
    if (toolPart?.type === 'tool-run_readonly_query') queries += 1
    else if (toolPart?.type === 'tool-search_entities') searches += 1
  }
  if (queries > 0) {
    segments.push(`${queries} ${queries === 1 ? 'query' : 'queries'}`)
  }
  if (searches > 0) {
    segments.push(
      `${searches} entity ${searches === 1 ? 'search' : 'searches'}`
    )
  }
  return segments
}
