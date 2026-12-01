'use client'

import { Loader2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

export interface PrefixEntry {
  prefix: string
  namespace: string
}

export type ConflictType = 'prefix' | 'namespace'

export interface PrefixConflict {
  type: ConflictType
  existing: PrefixEntry
}

export interface OverwriteDialogState {
  mode: 'create' | 'edit'
  newEntry: PrefixEntry
  conflicts: PrefixConflict[]
  originalPrefix?: string
}

export function PrefixConflictDialog({
  overwriteState,
  scopeLabel,
  isOverwriteSubmitting,
  handleOverwriteCancel,
  handleOverwriteConfirm
}: {
  overwriteState: OverwriteDialogState | null
  scopeLabel: string
  isOverwriteSubmitting: boolean
  handleOverwriteCancel: () => void
  handleOverwriteConfirm: () => void
}) {
  const prefixConflict = overwriteState?.conflicts.find(
    (conflict) => conflict.type === 'prefix'
  )
  const namespaceConflicts =
    overwriteState?.conflicts.filter(
      (conflict) => conflict.type === 'namespace'
    ) ?? []
  const hasPrefixConflict = Boolean(prefixConflict)
  const hasNamespaceConflict = namespaceConflicts.length > 0
  const dialogTitle = !overwriteState
    ? 'Resolve prefix conflict'
    : hasPrefixConflict && hasNamespaceConflict
      ? 'Prefix and namespace already exist'
      : hasPrefixConflict
        ? 'Prefix already exists'
        : 'Namespace already exists'
  const dialogDescription = !overwriteState
    ? ''
    : [
        hasPrefixConflict
          ? `The prefix "${overwriteState.newEntry.prefix}" already exists in ${scopeLabel}.`
          : null,
        hasNamespaceConflict
          ? (() => {
              const namespaceValue = namespaceConflicts[0].existing.namespace
              const conflictPrefixes = namespaceConflicts
                .map((conflict) => `"${conflict.existing.prefix}"`)
                .join(', ')
              const prefixLabel =
                namespaceConflicts.length === 1 ? 'prefix' : 'prefixes'
              return `The namespace URI "${namespaceValue}" is already used by ${prefixLabel} ${conflictPrefixes}.`
            })()
          : null,
        `Confirming deletes the existing ${
          overwriteState.conflicts.length > 1 ? 'pairs' : 'pair'
        }.`
      ]
        .filter(Boolean)
        .join(' ')
  const confirmLabel = hasPrefixConflict ? 'Overwrite' : 'Confirm changes'

  return (
    <Dialog
      open={Boolean(overwriteState)}
      onOpenChange={(open) => {
        if (!open) {
          handleOverwriteCancel()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription>{dialogDescription}</DialogDescription>
        </DialogHeader>
        {overwriteState && (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium text-muted-foreground">
                Existing{' '}
                {overwriteState.conflicts.length > 1 ? 'entries' : 'entry'}
              </p>
              <div className="mt-2 space-y-2">
                {overwriteState.conflicts.map((conflict) => (
                  <div
                    key={`${conflict.type}-${conflict.existing.prefix}`}
                    className="space-y-1 rounded border border-border bg-muted/40 p-3"
                  >
                    <div className="text-xs font-semibold uppercase text-muted-foreground">
                      {conflict.type === 'prefix'
                        ? 'Prefix conflict'
                        : 'Namespace conflict'}
                    </div>
                    <div className="font-mono text-sm">
                      Prefix: {conflict.existing.prefix}
                    </div>
                    <div className="font-mono text-sm">
                      Namespace: {conflict.existing.namespace}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground">
                New entry
              </p>
              <div className="mt-2 space-y-1 rounded border border-border p-3">
                <div className="font-mono text-sm">
                  Prefix: {overwriteState.newEntry.prefix}
                </div>
                <div className="font-mono text-sm">
                  Namespace: {overwriteState.newEntry.namespace}
                </div>
              </div>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={handleOverwriteCancel}
            disabled={isOverwriteSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleOverwriteConfirm}
            className="bg-orange-600 hover:bg-orange-700"
            disabled={isOverwriteSubmitting}
          >
            {isOverwriteSubmitting ? (
              <Loader2Icon className="animate-spin" />
            ) : null}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
