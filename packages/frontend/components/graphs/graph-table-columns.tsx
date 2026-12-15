'use client'

import type { ColumnDef } from '@tanstack/react-table'
import {
  ArrowUpDownIcon,
  CopyIcon,
  DownloadIcon,
  MoreHorizontalIcon,
  TrashIcon,
  UploadIcon
} from 'lucide-react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { copyToClipboard } from '@/lib/client/clipboard'
import type { DownloadFormat } from '@/lib/runtime/contracts'
import { GRAPH_EXPORT_FILE_TYPES, type GraphExportFileType } from '@/lib/utils'
import type { NamedGraph } from '@/types'

interface GraphTableColumnsOptions {
  canManage: boolean
  canDeleteGraph: boolean
  portableExportFormats: readonly DownloadFormat[]
  onPortableExport: (uri: string, format: DownloadFormat) => void
  onExportGraph: (uri: string, fileType: GraphExportFileType) => void
  onDeleteGraph: (uri: string) => void
}

export function createGraphColumns({
  canManage,
  canDeleteGraph,
  portableExportFormats,
  onPortableExport,
  onExportGraph,
  onDeleteGraph
}: GraphTableColumnsOptions): ColumnDef<NamedGraph>[] {
  return [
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
          } as ColumnDef<NamedGraph>
        ]
      : []),
    {
      accessorKey: 'uri',
      header: ({ column }) => {
        return (
          <Button
            variant="ghost"
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          >
            Graph URI
            <ArrowUpDownIcon className="ml-2 h-4 w-4" />
          </Button>
        )
      },
      cell: ({ row }) => (
        <Link
          href={`/resource?uri=${encodeURIComponent(row.getValue('uri'))}&role=context`}
          className="text-primary inline-flex max-w-full items-center font-mono text-sm hover:underline"
          title={row.getValue('uri')}
        >
          <span className="max-w-2xl truncate">{row.getValue('uri')}</span>
        </Link>
      )
    },
    {
      accessorKey: 'tripleCount',
      header: ({ column }) => {
        return (
          <div className="text-center">
            <Button
              variant="ghost"
              onClick={() =>
                column.toggleSorting(column.getIsSorted() === 'asc')
              }
            >
              Triples
              <ArrowUpDownIcon className="ml-2 h-4 w-4" />
            </Button>
          </div>
        )
      },
      cell: ({ row }) => {
        const count = row.getValue('tripleCount') as number
        return (
          <div className="text-center">
            <Badge variant="secondary" className="bg-primary/10 text-primary">
              {count.toLocaleString()}
            </Badge>
          </div>
        )
      }
    },
    {
      id: 'actions',
      enableHiding: false,
      cell: ({ row }) => {
        const graph = row.original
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
                  void copyToClipboard(graph.uri)
                  toast.success('Graph URI copied')
                }}
              >
                <CopyIcon />
                Copy graph URI
              </DropdownMenuItem>
              {portableExportFormats.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <DownloadIcon />
                      Download graph
                    </DropdownMenuSubTrigger>
                    <DropdownMenuPortal>
                      <DropdownMenuSubContent>
                        {portableExportFormats.map((format) => (
                          <DropdownMenuItem
                            key={format.mime}
                            onClick={() => onPortableExport(graph.uri, format)}
                          >
                            {format.label}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuPortal>
                  </DropdownMenuSub>
                </>
              )}
              {canManage && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <UploadIcon />
                      Export graph
                    </DropdownMenuSubTrigger>
                    <DropdownMenuPortal>
                      <DropdownMenuSubContent>
                        {GRAPH_EXPORT_FILE_TYPES.map((type) => (
                          <DropdownMenuItem
                            key={type.name}
                            onClick={() => onExportGraph(graph.uri, type)}
                          >
                            {type.name}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuPortal>
                  </DropdownMenuSub>
                </>
              )}
              {canDeleteGraph && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => onDeleteGraph(graph.uri)}
                    className="text-destructive focus:text-destructive"
                  >
                    <TrashIcon className="stroke-destructive" />
                    Delete graph
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )
      }
    }
  ]
}
