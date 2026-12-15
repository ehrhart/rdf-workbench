'use client'

import { cn } from 'cn'
import { LinkIcon, LoaderIcon, ShareIcon, UnlinkIcon } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useChatSession } from '@/components/ask/chat-session'
import { HeaderPortal } from '@/components/ask/header-portal'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger
} from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'
import { copyToClipboard } from '@/lib/client/clipboard'

interface ShareInfo {
  id: string
  messageCount: number
  createdAt: string
  updatedAt: string
}

export function ChatShareButton() {
  const { user, conversationId, messages } = useChatSession()
  const [share, setShare] = useState<ShareInfo | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [creating, setCreating] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [open, setOpen] = useState(false)

  const loadShare = useCallback(async () => {
    try {
      const response = await fetch(`/api/conversations/${conversationId}/share`)
      if (response.status === 404) {
        setShare(null)
        return
      }
      if (!response.ok) throw new Error("Couldn't load sharing settings")
      const payload = (await response.json()) as {
        shared?: boolean
        share?: ShareInfo | null
      }
      setShare(payload.shared === false ? null : (payload.share ?? null))
    } catch {
      toast.error("Couldn't load sharing settings. Try again.")
    } finally {
      setLoaded(true)
    }
  }, [conversationId])

  // The button reflects share state without opening the popover (the
  // staleness dot), so the status loads for the conversation up front and
  // reloads on conversation switches.
  useEffect(() => {
    if (!user || !conversationId) return
    setShare(null)
    setLoaded(false)
    void loadShare()
  }, [conversationId, loadShare, user])

  if (!user || !conversationId) return null

  const stale = share !== null && messages.length > share.messageCount
  const busy = creating || updating || stopping

  const copyShareLink = async (info: ShareInfo) => {
    try {
      await copyToClipboard(`${window.location.origin}/share/${info.id}`)
      toast.success('Link copied')
    } catch {
      toast.error("Couldn't copy the link. Try again.")
    }
  }

  const createShare = async () => {
    setCreating(true)
    try {
      const response = await fetch(
        `/api/conversations/${conversationId}/share`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages })
        }
      )
      if (!response.ok) throw new Error("Couldn't create the share link")
      const payload = (await response.json()) as { share: ShareInfo }
      setShare(payload.share)
      await copyShareLink(payload.share)
    } catch {
      toast.error("Couldn't create the share link. Try again.")
    } finally {
      setCreating(false)
    }
  }

  const updateShare = async () => {
    setUpdating(true)
    try {
      const response = await fetch(
        `/api/conversations/${conversationId}/share`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages })
        }
      )
      if (!response.ok) throw new Error("Couldn't update the shared copy")
      const payload = (await response.json()) as { share: ShareInfo }
      setShare(payload.share)
    } catch {
      toast.error("Couldn't update the shared copy. Try again.")
    } finally {
      setUpdating(false)
    }
  }

  const stopSharing = async () => {
    setStopping(true)
    try {
      const response = await fetch(
        `/api/conversations/${conversationId}/share`,
        { method: 'DELETE' }
      )
      if (!response.ok) throw new Error("Couldn't stop sharing")
      setShare(null)
    } catch {
      toast.error("Couldn't stop sharing. Try again.")
    } finally {
      setStopping(false)
    }
  }

  return (
    <HeaderPortal side="right">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="relative h-8 gap-1.5 rounded-md px-2.5"
          >
            <ShareIcon className="size-3.5 text-muted-foreground" />
            <span className="text-sm font-medium">Share</span>
            {stale && (
              <span className="absolute -top-1 -right-1 size-2 rounded-full bg-stale ring-2 ring-background" />
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          onOpenAutoFocus={(event) => event.preventDefault()}
          aria-busy={updating || undefined}
          className={cn(
            updating && 'pointer-events-none select-none opacity-60'
          )}
        >
          <PopoverHeader>
            <PopoverTitle>Share chat</PopoverTitle>
            <PopoverDescription>
              {share === null || !stale ? (
                'Anyone with this link can read a copy of this conversation.'
              ) : (
                <>
                  The shared copy is out of date.{' '}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className="underline underline-offset-2"
                        onClick={() => void updateShare()}
                      >
                        Update
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>Share the latest messages</TooltipContent>
                  </Tooltip>
                </>
              )}
            </PopoverDescription>
          </PopoverHeader>
          <p className="text-xs text-muted-foreground">
            Don&apos;t share personal information or third-party content without
            permission.
          </p>
          <div className="flex items-center justify-end gap-2">
            {share && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => void stopSharing()}
                disabled={busy}
              >
                {stopping ? (
                  <LoaderIcon className="animate-spin" />
                ) : (
                  <UnlinkIcon />
                )}
                Stop sharing
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => {
                if (share) void copyShareLink(share)
                else void createShare()
              }}
              disabled={!loaded || busy}
            >
              {creating ? (
                <LoaderIcon className="animate-spin" />
              ) : (
                <LinkIcon />
              )}
              Copy link
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </HeaderPortal>
  )
}
