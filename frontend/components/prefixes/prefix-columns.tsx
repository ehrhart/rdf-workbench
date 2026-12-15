'use client'

import type { ColumnDef } from '@tanstack/react-table'
import {
  ArrowUpDownIcon,
  CopyIcon,
  MoreHorizontalIcon,
  PencilIcon,
  TrashIcon
} from 'lucide-react'
import { toast } from 'sonner'
import { CopyToClipboardButton } from '@/components/prefixes/copy-to-clipboard-button'
import type { PrefixEntry } from '@/components/prefixes/prefix-conflict-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { copyToClipboard } from '@/lib/client/clipboard'

const highlightText = (text: string, searchTerm: string) => {
  if (!searchTerm.trim()) return text

  const regex = new RegExp(
    `(${searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`,
    'gi'
  )
  const parts = text.split(regex)

  let keyCounter = 0
  return parts.map((part) =>
    regex.test(part) ? (
      <mark
        key={`highlight-${keyCounter++}`}
        className="bg-yellow-200 dark:bg-yellow-600 px-0.5 rounded"
      >
        {part}
      </mark>
    ) : (
      part
    )
  )
}

export const buildPrefixColumns = ({
  canManage,
  globalFilter,
  handleEdit,
  handleDelete
}: {
  canManage: boolean
  globalFilter: string
  handleEdit: (entry: PrefixEntry) => void
  handleDelete: (id: string) => void
}): ColumnDef<PrefixEntry>[] => [
  ...(canManage
    ? [
        {
          id: 'select',
          header: ({ table }) => (
            <Checkbox
              checked={
                table.getIsAllPageRowsSelected() ||
                (table.getIsSomePageRowsSelected() && 'indeterminate')
              }
              onCheckedChange={(value) =>
                table.toggleAllPageRowsSelected(!!value)
              }
              aria-label="Select all"
            />
          ),
          cell: ({ row }) => (
            <Checkbox
              checked={row.getIsSelected()}
              onCheckedChange={(value) => row.toggleSelected(!!value)}
              aria-label="Select row"
            />
          ),
          enableSorting: false,
          enableHiding: false
        } satisfies ColumnDef<PrefixEntry>
      ]
    : []),
  {
    accessorKey: 'prefix',
    header: ({ column }) => {
      return (
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
        >
          Prefix
          <ArrowUpDownIcon className="ml-2 h-4 w-4" />
        </Button>
      )
    },
    cell: ({ row }) => {
      const prefix = row.getValue('prefix') as string
      return (
        <div className="group font-mono font-semibold text-primary">
          {highlightText(prefix, globalFilter)}:{' '}
          <CopyToClipboardButton
            textToCopy={`${prefix}:`}
            tooltipText="Copy prefix"
            successMessage="Prefix copied"
            className="opacity-0 group-hover:opacity-100 transition-opacity"
          />
        </div>
      )
    }
  },
  {
    accessorKey: 'namespace',
    header: ({ column }) => {
      return (
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
        >
          Namespace URI
          <ArrowUpDownIcon className="ml-2 h-4 w-4" />
        </Button>
      )
    },
    cell: ({ row }) => {
      const namespace = row.getValue('namespace') as string
      return (
        <div className="group flex items-center gap-2">
          <code className="relative rounded bg-muted px-[0.3rem] py-[0.2rem] font-mono text-sm">
            {highlightText(namespace, globalFilter)}
          </code>
          <CopyToClipboardButton
            textToCopy={namespace}
            tooltipText="Copy URI"
            successMessage="URI copied"
            className="opacity-0 group-hover:opacity-100 transition-opacity"
          />
        </div>
      )
    }
  },
  {
    id: 'actions',
    enableHiding: false,
    cell: ({ row }) => {
      const entry = row.original
      return (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-8 w-8 p-0">
              <span className="sr-only">Open menu</span>
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => {
                void copyToClipboard(`${entry.prefix}:`)
                toast.success('Prefix copied')
              }}
            >
              <CopyIcon />
              Copy prefix
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                void copyToClipboard(entry.namespace)
                toast.success('URI copied')
              }}
            >
              <CopyIcon />
              Copy URI
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                void copyToClipboard(
                  `PREFIX ${entry.prefix}: <${entry.namespace}>`
                )
                toast.success('SPARQL declaration copied')
              }}
            >
              <CopyIcon />
              Copy SPARQL declaration
            </DropdownMenuItem>
            {canManage && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => handleEdit(entry)}>
                  <PencilIcon />
                  Edit prefix
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => handleDelete(entry.prefix)}
                  className="text-destructive focus:text-destructive"
                >
                  <TrashIcon className="stroke-destructive" />
                  Delete prefix
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )
    }
  }
]
