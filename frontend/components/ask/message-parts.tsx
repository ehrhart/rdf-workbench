'use client'

import type { ToolUIPart, UIMessage } from 'ai'
import { cn } from 'cn'
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronRightIcon,
  ClipboardCopyIcon,
  CopyIcon,
  ExternalLinkIcon,
  LoaderIcon,
  PencilIcon,
  RefreshCwIcon,
  SaveIcon,
  SearchIcon,
  TableIcon,
  XIcon
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  asQueryInput,
  asQueryOutput,
  asSearchOutput,
  buildAssistantItems,
  buildFooterSegments
} from '@/components/ask/assistant-items'
import { messageText } from '@/components/ask/chat-session'
import { MarkdownText } from '@/components/ask/markdown-text'
import { diffQueryLines } from '@/components/ask/query-diff'
import {
  type HighlightedQuery,
  highlightSparql
} from '@/components/ask/sparql-highlight'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@/components/ui/collapsible'
import { Textarea } from '@/components/ui/textarea'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'
import type {
  AskMessageMetadata,
  QuerySuccessOutput
} from '@/lib/ai/ask-contract'
import { copyToClipboard } from '@/lib/client/clipboard'
import { buildCsv } from '@/lib/sparql/serialize'

const RESULT_ROW_PREVIEW_COUNT = 8
const DIFF_LINE_LIMIT = 12

function HighlightedQueryBlock({
  query,
  className
}: {
  query: string
  className?: string
}) {
  const [highlighted, setHighlighted] = useState<HighlightedQuery | null>(null)

  useEffect(() => {
    let cancelled = false
    setHighlighted(null)
    highlightSparql(query).then((result) => {
      if (!cancelled) setHighlighted(result)
    })
    return () => {
      cancelled = true
    }
  }, [query])

  return (
    <pre
      className={cn(
        'overflow-x-auto rounded-md bg-muted p-3 text-xs whitespace-pre-wrap',
        className
      )}
      style={
        highlighted
          ? {
              backgroundColor: highlighted.background,
              color: highlighted.foreground
            }
          : undefined
      }
    >
      {highlighted ? (
        <span
          // biome-ignore lint/security/noDangerouslySetInnerHtml: shiki escapes token text through its hast renderer, so the markup cannot inject
          dangerouslySetInnerHTML={{ __html: highlighted.html }}
        />
      ) : (
        query
      )}
    </pre>
  )
}

function ResultTable({ output }: { output: QuerySuccessOutput }) {
  const allRows = output.rows ?? []
  const variables = output.variables ?? Object.keys(allRows[0] ?? {})
  const [showAll, setShowAll] = useState(false)
  const hasMore = allRows.length > RESULT_ROW_PREVIEW_COUNT
  const visibleRows = showAll
    ? allRows
    : allRows.slice(0, RESULT_ROW_PREVIEW_COUNT)
  const links = output.links

  const copyCsv = async () => {
    try {
      await copyToClipboard(buildCsv(variables, allRows))
      toast.success('Copied as CSV')
    } catch {
      toast.error("Couldn't copy the results. Try again.")
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-end gap-1">
        {hasMore && (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setShowAll((shown) => !shown)}
          >
            {showAll ? 'Show fewer rows' : `Show all ${allRows.length}`}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={copyCsv}
          disabled={allRows.length === 0}
        >
          <ClipboardCopyIcon />
          <span className="sr-only">Copy CSV</span>
        </Button>
      </div>
      <div className="max-h-80 overflow-auto rounded-md border">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-muted/50">
            <tr>
              {variables.map((variable) => (
                <th key={variable} className="px-2 py-1 text-left font-medium">
                  {variable}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, rowIndex) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: positional result rows may legitimately duplicate and never reorder
              <tr key={rowIndex} className="border-t">
                {variables.map((variable) => {
                  const text = row[variable] ?? ''
                  const link = links?.[text]
                  const isNumeric =
                    text.trim() !== '' && Number.isFinite(Number(text))
                  return (
                    <td
                      key={variable}
                      className={cn(
                        'max-w-64 truncate px-2 py-1',
                        isNumeric && 'text-right'
                      )}
                      title={text}
                    >
                      {link ? (
                        <a
                          href={`/resource?uri=${encodeURIComponent(link)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {text}
                        </a>
                      ) : (
                        text
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td
                  colSpan={Math.max(variables.length, 1)}
                  className="px-2 py-2 text-muted-foreground"
                >
                  No rows returned.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function QueryBlock({
  query,
  showSave = false,
  lastUserText,
  readOnly = false
}: {
  query: string
  showSave?: boolean
  lastUserText: string
  readOnly?: boolean
}) {
  const [saved, setSaved] = useState(false)

  const copy = async () => {
    await copyToClipboard(query)
    toast.success('Query copied')
  }

  const save = async () => {
    if (saved) return
    const name = lastUserText.trim().slice(0, 60) || 'Ask query'
    try {
      const response = await fetch('/api/saved-queries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, query })
      })
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string
        } | null
        throw new Error(payload?.error ?? "Couldn't save the query")
      }
      setSaved(true)
      toast.success('Query saved')
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't save the query"
      )
    }
  }

  return (
    <div className="space-y-1">
      <HighlightedQueryBlock query={query} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={copy}>
          <CopyIcon /> Copy
        </Button>
        {!readOnly && (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                window.location.href = `/sparql?query=${encodeURIComponent(query)}`
              }}
            >
              <ExternalLinkIcon /> Open in console
            </Button>
            {showSave && (
              <Button
                variant="outline"
                size="sm"
                onClick={save}
                disabled={saved}
              >
                <SaveIcon /> {saved ? 'Saved' : 'Save query'}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      onClick={async () => {
        try {
          await copyToClipboard(text)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        } catch {
          toast.error("Couldn't copy the message")
        }
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      <span className="sr-only">Copy message</span>
    </Button>
  )
}

function SearchEntitiesCard({ part }: { part: ToolUIPart }) {
  const output = asSearchOutput(part)
  if (!output) return null
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="flex items-center gap-1 text-muted-foreground">
        <SearchIcon className="size-3.5" /> Entities
      </span>
      {output.results.map((result) => (
        <a
          key={result.resource}
          href={`/resource?uri=${encodeURIComponent(result.resource)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full border px-2 py-0.5 hover:bg-accent hover:text-accent-foreground"
          title={result.resource}
        >
          {result.label || result.resource}
        </a>
      ))}
      {output.results.length === 0 && (
        <span className="text-muted-foreground">
          {output.note ?? 'No matches.'}
        </span>
      )}
    </div>
  )
}

function RunQueryCard({
  part,
  previousFailedQuery
}: {
  part: ToolUIPart
  previousFailedQuery?: string | null
}) {
  const output = asQueryOutput(part)
  const inputQuery = asQueryInput(part)
  const query = output?.query ?? inputQuery ?? ''
  const success = output?.ok ? output : null
  const running =
    part.state === 'input-streaming' || part.state === 'input-available'

  const diff =
    success && previousFailedQuery
      ? diffQueryLines(previousFailedQuery, query)
      : []
  const visibleDiff = diff.slice(0, DIFF_LINE_LIMIT)

  return (
    <div className="space-y-1.5 rounded-md border p-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
        <TableIcon className="size-3.5" />
        <span className="font-medium">SPARQL</span>
        {running && <LoaderIcon className="size-3.5 animate-spin" />}
        {success && (
          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <CheckIcon className="size-3.5" />
            {success.kind === 'boolean'
              ? `ASK → ${String(success.boolean)}`
              : `${success.rowCount ?? 0} ${
                  (success.rowCount ?? 0) === 1 ? 'row' : 'rows'
                }${success.truncated ? ' (truncated)' : ''}`}
          </span>
        )}
        {success && typeof success.durationMs === 'number' && (
          <span>· {success.durationMs}ms</span>
        )}
        {success?.limitEnforced && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="cursor-help rounded-full bg-muted px-1.5 py-0.5 text-[10px] tracking-wide uppercase">
                LIMIT enforced
              </span>
            </TooltipTrigger>
            <TooltipContent>
              The result was cut off at the row limit. Add a LIMIT to the query
              to choose which rows appear.
            </TooltipContent>
          </Tooltip>
        )}
        {output && !output.ok && (
          <span className="flex items-center gap-1 text-destructive">
            <AlertTriangleIcon className="size-3.5" /> Query failed
          </span>
        )}
      </div>
      {success &&
        success.kind === 'bindings' &&
        ((success.rowCount ?? success.rows?.length ?? 0) === 0 ? (
          <div className="rounded-md border bg-muted/40 p-3">
            <p className="text-muted-foreground">
              The query ran but matched nothing.
            </p>
            <p className="mt-0.5 text-muted-foreground/80">
              Check the query or try broader terms.
            </p>
          </div>
        ) : (
          <ResultTable output={success} />
        ))}
      {success && success.kind === 'boolean' && (
        <div
          className={cn(
            'flex items-center gap-2 rounded-md border p-2.5',
            success.boolean
              ? 'border-emerald-600/30 bg-emerald-600/10 text-emerald-600 dark:text-emerald-400'
              : 'border-destructive/30 bg-destructive/10 text-destructive'
          )}
        >
          {success.boolean ? (
            <CheckIcon className="size-3.5" />
          ) : (
            <XIcon className="size-3.5" />
          )}
          <span className="font-medium">
            ASK query → {String(success.boolean)}
          </span>
        </div>
      )}
      {diff.length > 0 && (
        <div className="space-y-0.5">
          <p className="text-muted-foreground">
            Changes from the previous attempt
          </p>
          <div className="overflow-x-auto rounded-md bg-muted p-2">
            {visibleDiff.map((line) => (
              <div
                key={`${line.sign}:${line.text}`}
                className={cn(
                  'whitespace-pre-wrap',
                  line.sign === 'removed'
                    ? 'text-destructive'
                    : 'text-emerald-600 dark:text-emerald-300'
                )}
              >
                {line.sign === 'removed' ? `- ${line.text}` : `+ ${line.text}`}
              </div>
            ))}
            {diff.length > DIFF_LINE_LIMIT && (
              <div className="text-muted-foreground">
                +{diff.length - DIFF_LINE_LIMIT} more
              </div>
            )}
          </div>
        </div>
      )}
      <Collapsible>
        <CollapsibleTrigger className="group flex items-center gap-1 text-muted-foreground hover:text-foreground">
          <ChevronRightIcon className="size-3.5 transition-transform group-data-[state=open]:rotate-90" />{' '}
          Query
        </CollapsibleTrigger>
        <CollapsibleContent>
          <HighlightedQueryBlock query={query} className="mt-1.5 p-2" />
        </CollapsibleContent>
      </Collapsible>
      {output && !output.ok && (
        <ul className="list-disc space-y-1 pl-4 text-destructive">
          {output.error && <li>{output.error}</li>}
          {(output.issues ?? []).map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ThinkingBlock({
  state,
  text
}: {
  state: 'streaming' | 'done' | undefined
  text: string
}) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        {state === 'streaming' ? (
          <LoaderIcon className="size-3.5 animate-spin" />
        ) : (
          <ChevronRightIcon className="size-3.5 transition-transform group-data-[state=open]:rotate-90" />
        )}
        Thinking
      </CollapsibleTrigger>
      <CollapsibleContent>
        <p className="mt-1.5 text-xs whitespace-pre-wrap text-muted-foreground">
          {text}
        </p>
      </CollapsibleContent>
    </Collapsible>
  )
}

export function PendingThinking() {
  return (
    <div className="flex items-center gap-1 text-xs text-muted-foreground">
      <LoaderIcon className="size-3.5 animate-spin" />
      Thinking
    </div>
  )
}

export function AssistantMessageView({
  message,
  isLast,
  lastUserText,
  streaming,
  onRegenerate,
  readOnly = false
}: {
  message: UIMessage
  isLast: boolean
  lastUserText: string
  streaming: boolean
  onRegenerate: () => void
  readOnly?: boolean
}) {
  const metadata = (message.metadata ?? {}) as Partial<AskMessageMetadata>
  const items = useMemo(() => buildAssistantItems(message), [message])
  const footerSegments = useMemo(
    () =>
      buildFooterSegments(
        message.parts,
        (message.metadata ?? {}) as Partial<AskMessageMetadata>
      ),
    [message]
  )
  const showActions = !(isLast && streaming)

  return (
    <div className="group space-y-2.5">
      {isLast && streaming && items.length === 0 && <PendingThinking />}
      {items.map((item) => {
        switch (item.kind) {
          case 'reasoning':
            return (
              <ThinkingBlock
                key={item.key}
                state={item.state}
                text={item.text}
              />
            )
          case 'text':
            return <MarkdownText key={item.key} text={item.content} />
          case 'query':
            return (
              <QueryBlock
                key={item.key}
                query={item.content}
                showSave={item.isFinalQuery && isLast && !readOnly}
                lastUserText={lastUserText}
                readOnly={readOnly}
              />
            )
          case 'tool-search':
            return <SearchEntitiesCard key={item.key} part={item.part} />
          case 'tool-query':
            return (
              <RunQueryCard
                key={item.key}
                part={item.part}
                previousFailedQuery={item.previousFailedQuery}
              />
            )
          default:
            return null
        }
      })}
      {metadata.budgetReached && (
        <div className="flex items-start gap-2 rounded-md border border-amber-600/40 bg-amber-600/10 p-2.5 text-xs text-amber-700 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-400">
          <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" />
          <span>
            The assistant hit its step limit before finishing. The last working
            query is kept above.
          </span>
        </div>
      )}
      {footerSegments.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {footerSegments.join(' · ')}
        </p>
      )}
      {showActions && (
        <div className="-ml-1.5 flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
          <CopyButton text={messageText(message)} />
          {isLast && !readOnly && (
            <Button variant="ghost" size="icon-xs" onClick={onRegenerate}>
              <RefreshCwIcon />
              <span className="sr-only">Regenerate</span>
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

export function UserMessageView({
  message,
  isLast,
  streaming,
  onRegenerate,
  onEditSubmit,
  readOnly = false
}: {
  message: UIMessage
  isLast: boolean
  streaming: boolean
  onRegenerate: () => void
  onEditSubmit: (message: UIMessage, text: string) => void
  readOnly?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  const startEditing = () => {
    setDraft(messageText(message))
    setEditing(true)
  }

  const cancelEditing = () => {
    setEditing(false)
    setDraft('')
  }

  const submitEditing = () => {
    const text = draft.trim()
    if (!text) return
    setEditing(false)
    setDraft('')
    onEditSubmit(message, text)
  }

  if (editing) {
    return (
      <div className="flex w-full max-w-[85%] flex-col items-end gap-2">
        <Textarea
          autoFocus
          rows={Math.min(10, Math.max(3, draft.split('\n').length))}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              cancelEditing()
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              submitEditing()
            }
          }}
          className="w-full resize-none bg-background text-normal-foreground"
        />
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={cancelEditing}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={submitEditing}
            disabled={draft.trim() === ''}
          >
            Send
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="group flex justify-end">
      <div className="relative max-w-[80%]">
        <div className="rounded-lg bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
          {messageText(message)}
        </div>
        <div className="absolute top-0 right-full mr-1.5 flex items-center gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
          <CopyButton text={messageText(message)} />
          {isLast && !streaming && !readOnly && (
            <>
              <Button variant="ghost" size="icon-xs" onClick={onRegenerate}>
                <RefreshCwIcon />
                <span className="sr-only">Regenerate</span>
              </Button>
              <Button variant="ghost" size="icon-xs" onClick={startEditing}>
                <PencilIcon />
                <span className="sr-only">Edit</span>
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
