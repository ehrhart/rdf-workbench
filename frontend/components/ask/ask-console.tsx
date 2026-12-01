'use client'

import type { UIMessage } from 'ai'
import {
  AlertTriangleIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  LoaderIcon,
  RefreshCwIcon,
  SquareIcon
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStickToBottom } from 'use-stick-to-bottom'
import { asToolPart, humanizeChatError } from '@/components/ask/assistant-items'
import { ChatHeader } from '@/components/ask/chat-header'
import { isTextPart, useChatSession } from '@/components/ask/chat-session'
import { ChatShareButton } from '@/components/ask/chat-share'
import { DatasetChip } from '@/components/ask/dataset-chip'
import {
  AssistantMessageView,
  PendingThinking,
  UserMessageView
} from '@/components/ask/message-parts'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { ProfileSummaryDto } from '@/lib/ai/ask-contract'

interface AskConsoleProps {
  initialProfileSummary: ProfileSummaryDto | null
  initialExampleQuestions: string[]
}

export function AskConsole({
  initialProfileSummary,
  initialExampleQuestions
}: AskConsoleProps) {
  const [input, setInput] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const { scrollRef, contentRef, isAtBottom, scrollToBottom } =
    useStickToBottom()
  const {
    messages,
    status,
    error,
    streaming,
    sendMessage,
    stop,
    regenerate,
    setMessages,
    pendingScrollRef
  } = useChatSession()

  const lastMessage = messages[messages.length - 1]

  const lastUserText = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index]
      if (message.role !== 'user') continue
      const text = message.parts.find(isTextPart)
      if (text) return text.text
    }
    return ''
  }, [messages])

  const lastUserId = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].role === 'user') return messages[index].id
    }
    return null
  }, [messages])

  // Focus the composer on page load and whenever the chat resets to
  // empty (New chat, sidebar Ask); leave it alone on conversation loads.
  const wasEmptyRef = useRef(false)
  useEffect(() => {
    const isEmpty = messages.length === 0
    if (isEmpty && !wasEmptyRef.current) textareaRef.current?.focus()
    wasEmptyRef.current = isEmpty
  }, [messages])

  // Conversation switches jump straight to the latest message. Following
  // the stream while it runs is handled by use-stick-to-bottom: it stays
  // pinned to the bottom on content resize while the reader is there and
  // unlocks on any user scroll gesture (wheel, touch, scrollbar drag,
  // keyboard).
  // biome-ignore lint/correctness/useExhaustiveDependencies: messages is an intentional trigger — the effect must re-run when the switched conversation has finished loading
  useEffect(() => {
    if (!pendingScrollRef.current) return
    pendingScrollRef.current = false
    void scrollToBottom({ animation: 'auto' })
  }, [messages, pendingScrollRef, scrollToBottom])

  const send = () => {
    const text = input.trim()
    if (!text || streaming) return
    setInput('')
    void scrollToBottom()
    sendMessage({ text })
  }

  const editMessage = (message: UIMessage, text: string) => {
    const index = messages.findIndex((item) => item.id === message.id)
    if (index < 0) return
    setMessages(messages.slice(0, index))
    void scrollToBottom()
    sendMessage({ text })
  }

  const toolCallCount =
    lastMessage?.role === 'assistant'
      ? lastMessage.parts.filter((part) => asToolPart(part) !== null).length
      : 0
  // "Working" means a tool call is actually running — not the thinking
  // gaps between calls, which the Thinking block's spinner already covers.
  const toolRunning =
    lastMessage?.role === 'assistant' &&
    lastMessage.parts.some((part) => {
      const toolPart = asToolPart(part)
      return (
        toolPart !== null &&
        toolPart.state !== 'output-available' &&
        toolPart.state !== 'output-error'
      )
    })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChatHeader />
      <ChatShareButton />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          className="relative min-h-0 flex-1 overflow-y-auto"
        >
          <div
            ref={contentRef}
            className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6"
          >
            {messages.length === 0 && (
              <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
                <p className="text-sm text-muted-foreground">
                  Ask a question about this dataset in plain language.
                </p>
                <div className="flex w-full flex-col gap-2">
                  {initialExampleQuestions.map((question) => (
                    <Button
                      key={question}
                      variant="outline"
                      size="sm"
                      className="h-auto justify-start sm:h-auto whitespace-normal py-2 text-left"
                      onClick={() => {
                        if (!streaming) sendMessage({ text: question })
                      }}
                    >
                      {question}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((message) => {
              if (message.role === 'user') {
                return (
                  <UserMessageView
                    key={message.id}
                    message={message}
                    isLast={message.id === lastUserId}
                    streaming={streaming}
                    onRegenerate={regenerate}
                    onEditSubmit={editMessage}
                  />
                )
              }
              return (
                <AssistantMessageView
                  key={message.id}
                  message={message}
                  isLast={message.id === lastMessage?.id}
                  lastUserText={lastUserText}
                  streaming={streaming}
                  onRegenerate={regenerate}
                />
              )
            })}
            {streaming && lastMessage?.role === 'user' && <PendingThinking />}
            {status === 'streaming' && toolRunning && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <LoaderIcon className="size-3.5 animate-spin" />
                Working on your answer, {toolCallCount} tool{' '}
                {toolCallCount === 1 ? 'call' : 'calls'}
              </div>
            )}
            {error && (
              <div className="flex items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                <span className="flex items-center gap-2">
                  <AlertTriangleIcon className="size-4 shrink-0" />
                  {humanizeChatError(error.message)}
                </span>
                {!streaming && lastUserText && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => regenerate()}
                  >
                    <RefreshCwIcon /> Retry
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
        {!isAtBottom && (
          <Button
            variant="outline"
            size="sm"
            className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full shadow-md"
            onClick={() => {
              void scrollToBottom()
            }}
          >
            <ChevronDownIcon /> Jump to latest
          </Button>
        )}
      </div>
      <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-4">
        <div className="mb-1.5 flex items-center">
          <DatasetChip summary={initialProfileSummary} />
        </div>
        <div className="rounded-xl border border-input bg-background p-2 shadow-sm transition-colors focus-within:border-ring">
          <Textarea
            ref={textareaRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                send()
              }
            }}
            placeholder="Ask anything"
            rows={1}
            aria-label="Ask anything"
            className="max-h-52 min-h-10 resize-none border-0 px-2.5 py-2.5 shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <div className="flex items-center justify-end pt-0.5">
            {streaming ? (
              <Button
                size="icon"
                className="size-9 shrink-0 rounded-full sm:size-9"
                onClick={() => stop()}
              >
                <SquareIcon className="size-3 fill-current" />
                <span className="sr-only">Stop generating</span>
              </Button>
            ) : (
              <Button
                size="icon"
                className="size-9 shrink-0 rounded-full sm:size-9"
                onClick={send}
                disabled={!input.trim()}
              >
                <ArrowUpIcon />
                <span className="sr-only">Send message</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
