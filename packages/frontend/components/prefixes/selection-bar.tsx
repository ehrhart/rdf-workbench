'use client'

import type { RowSelectionState, Table } from '@tanstack/react-table'
import { CopyIcon, TrashIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import type { PrefixEntry } from '@/components/prefixes/prefix-conflict-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { copyToClipboard } from '@/lib/client/clipboard'

export function SelectionBar({
  table,
  setRowSelection,
  handleDeleteSelected
}: {
  table: Table<PrefixEntry>
  setRowSelection: (selection: RowSelectionState) => void
  handleDeleteSelected: () => void
}) {
  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-5 duration-300">
      <Card className="shadow-2xl border border-primary/20 bg-background/95">
        <CardContent className="p-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3 pr-4 border-r">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                <Checkbox
                  checked={true}
                  className="h-5 w-5"
                  aria-label="Selected items indicator"
                  onClick={() => {
                    setRowSelection({})
                  }}
                />
              </div>
              <div>
                <p className="text-sm font-semibold">
                  {table.getFilteredSelectedRowModel().rows.length}{' '}
                  {table.getFilteredSelectedRowModel().rows.length === 1
                    ? 'prefix'
                    : 'prefixes'}{' '}
                  selected
                </p>
                <p className="text-xs text-muted-foreground">
                  Ready for bulk actions
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="default"
                onClick={() => {
                  const selectedRows = table.getFilteredSelectedRowModel().rows
                  const sparqlDeclarations = selectedRows
                    .map(
                      (row) =>
                        `PREFIX ${row.original.prefix}: <${row.original.namespace}>`
                    )
                    .join('\n')
                  void copyToClipboard(sparqlDeclarations)
                  toast.success('SPARQL declarations copied')
                }}
                className="gap-2"
              >
                <CopyIcon />
                Copy SPARQL
              </Button>

              <Button
                variant="destructive"
                size="default"
                onClick={handleDeleteSelected}
                className="gap-2"
              >
                <TrashIcon />
                Delete selected
              </Button>

              <div className="h-8 w-px bg-border mx-1" />

              <Button
                variant="ghost"
                size="icon"
                onClick={() => setRowSelection({})}
                className="h-9 w-9"
                title="Clear selection"
              >
                <XIcon />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
