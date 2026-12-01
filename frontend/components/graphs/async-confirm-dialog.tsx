'use client'

import { Loader2Icon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import type { AsyncDialogState } from './use-async-action'

interface AsyncConfirmDialogProps {
  state: AsyncDialogState
  title: ReactNode
  description: ReactNode
  confirmLabel: ReactNode
  busyLabel: ReactNode
  confirmVariant?: 'default' | 'destructive'
  confirmIcon?: ReactNode
  errorTitle: string
  onConfirm: () => void
  onRetry: () => void
  onClose: () => void
  children?: ReactNode
}

/**
 * One confirm-then-run dialog. The confirm, busy, done and error footers are
 * shared; each flow passes its copy and renders its progress body through
 * children.
 */
export function AsyncConfirmDialog({
  state,
  title,
  description,
  confirmLabel,
  busyLabel,
  confirmVariant = 'default',
  confirmIcon,
  errorTitle,
  onConfirm,
  onRetry,
  onClose,
  children
}: AsyncConfirmDialogProps) {
  return (
    <Dialog
      open={state.open}
      onOpenChange={(open) => {
        if (!open && state.status !== 'busy') {
          onClose()
        }
      }}
    >
      <DialogContent showCloseButton={state.status !== 'busy'}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {children}

          {state.status === 'error' && (
            <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border p-3 text-sm">
              <p className="font-semibold mb-1">{errorTitle}</p>
              <p className="text-xs">{state.error || 'Try again.'}</p>
            </div>
          )}
        </div>

        <DialogFooter>
          {state.status === 'confirm' && (
            <>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button variant={confirmVariant} onClick={onConfirm}>
                {confirmIcon}
                {confirmLabel}
              </Button>
            </>
          )}

          {state.status === 'busy' && (
            <>
              <Button variant="outline" disabled>
                Cancel
              </Button>
              <Button variant={confirmVariant} disabled>
                <Loader2Icon className="animate-spin" />
                {busyLabel}
              </Button>
            </>
          )}

          {state.status === 'done' && <Button onClick={onClose}>Close</Button>}

          {state.status === 'error' && (
            <>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button variant={confirmVariant} onClick={onRetry}>
                {confirmIcon} Retry
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
