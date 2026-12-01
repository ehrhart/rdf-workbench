'use client'

import {
  type ColumnDef,
  type ColumnFiltersState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
  type VisibilityState
} from '@tanstack/react-table'
import {
  ArrowUpDownIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  SearchIcon,
  TrashIcon,
  UploadIcon,
  XIcon
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { downloadViaSavePicker } from '@/lib/download'
import {
  clearRepository,
  deleteGraph,
  getGraphTripleCount
} from '@/lib/graph-actions'
import { deleteGraphWithProgress } from '@/lib/graph-deletion'
import type { DownloadFormat } from '@/lib/runtime/contracts'
import { GRAPH_EXPORT_FILE_TYPES, type GraphExportFileType } from '@/lib/utils'
import type { NamedGraph } from '@/types'
import { AsyncConfirmDialog } from './async-confirm-dialog'
import {
  calculateTotals,
  type DeleteGraphProgress,
  overallProgressPercent,
  perGraphProgressPercent,
  shortGraphName
} from './delete-progress'
import { useAsyncAction } from './use-async-action'

interface GraphManagerProps {
  initialGraphs: NamedGraph[]
  canManage?: boolean
  portableExportFormats?: readonly DownloadFormat[]
}

interface DeleteProgressState {
  perGraph: Record<string, DeleteGraphProgress>
  totalInitial: number
  totalRemaining: number
  currentUri?: string
}

const emptyDeleteProgress = (): DeleteProgressState => ({
  perGraph: {},
  totalInitial: 0,
  totalRemaining: 0,
  currentUri: undefined
})

function DeleteGraphRow({
  uri,
  progress,
  showProgress
}: {
  uri: string
  progress?: DeleteGraphProgress
  showProgress: boolean
}) {
  const initial = progress?.initial
  const remaining =
    typeof progress?.remaining === 'number'
      ? Math.max(progress.remaining, 0)
      : undefined
  const percent = perGraphProgressPercent(initial, remaining)

  return (
    <div className="rounded-md border bg-background/50 p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-xs break-all">{uri}</p>
        {typeof initial === 'number' && (
          <Badge variant="secondary" className="bg-primary/10 text-primary">
            {initial.toLocaleString()} triples
          </Badge>
        )}
      </div>
      {showProgress && (
        <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {typeof remaining === 'number'
              ? remaining === 0
                ? 'Complete'
                : `${remaining.toLocaleString()} triples left`
              : 'Counting triples…'}
          </span>
          {percent !== undefined && <span>{percent}%</span>}
        </div>
      )}
      {showProgress && <Progress value={percent ?? 5} className="mt-1 h-1" />}
    </div>
  )
}

export function GraphManager({
  initialGraphs,
  canManage = true,
  portableExportFormats = []
}: GraphManagerProps) {
  const router = useRouter()
  const [graphs, setGraphs] = useState<NamedGraph[]>(initialGraphs)
  const [sorting, setSorting] = useState<SortingState>([])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})
  const [rowSelection, setRowSelection] = useState({})
  const deleteDialog = useAsyncAction()
  const clearDialog = useAsyncAction()
  const exportDialog = useAsyncAction()
  const [deleteUris, setDeleteUris] = useState<string[]>([])
  const [deleteProgress, setDeleteProgress] = useState<DeleteProgressState>(
    emptyDeleteProgress()
  )
  const [exportUris, setExportUris] = useState<string[]>([])
  const [exportFileType, setExportFileType] =
    useState<GraphExportFileType | null>(null)

  useEffect(() => {
    setGraphs(initialGraphs)
  }, [initialGraphs])

  const updateGraphProgress = (
    uri: string,
    update: { initial?: number; remaining?: number }
  ) => {
    setDeleteProgress((prev) => {
      const previous = prev.perGraph[uri] || {}
      const nextGraph: DeleteGraphProgress = {
        initial: update.initial ?? previous.initial ?? update.remaining,
        remaining: update.remaining ?? previous.remaining ?? previous.initial
      }

      const perGraph = {
        ...prev.perGraph,
        [uri]: nextGraph
      }

      const totals = calculateTotals(perGraph)

      return {
        ...prev,
        perGraph,
        totalInitial: totals.initial,
        totalRemaining: totals.remaining
      }
    })
  }

  const openDeleteDialog = (uris: string[]) => {
    if (!canManage || uris.length === 0) return

    const perGraph = uris.reduce<Record<string, DeleteGraphProgress>>(
      (acc, uri) => {
        const graph = graphs.find((item) => item.uri === uri)
        acc[uri] = {
          initial: graph?.tripleCount,
          remaining: graph?.tripleCount
        }
        return acc
      },
      {}
    )

    const totals = calculateTotals(perGraph)

    setDeleteUris(uris)
    setDeleteProgress({
      perGraph,
      totalInitial: totals.initial,
      totalRemaining: totals.remaining,
      currentUri: undefined
    })
    deleteDialog.open()
  }

  const resetDeleteDialog = () => {
    setDeleteUris([])
    setDeleteProgress(emptyDeleteProgress())
    deleteDialog.close()
  }

  const startDeletion = () => {
    const uris = deleteUris
    if (uris.length === 0) return

    void deleteDialog.run(
      async () => {
        for (const uri of uris) {
          setDeleteProgress((prev) => ({ ...prev, currentUri: uri }))
          await deleteGraphWithProgress({
            uri,
            deleteGraph,
            getGraphTripleCount,
            initialEstimate: deleteProgress.perGraph[uri]?.initial,
            onProgress: (update) => updateGraphProgress(uri, update)
          })
        }

        setGraphs((prev) => prev.filter((graph) => !uris.includes(graph.uri)))
        setRowSelection({})
      },
      {
        fallbackError: "Couldn't delete graph.",
        onError: (error) => {
          console.error('Failed during graph deletion', error)
          const detail =
            error instanceof Error && error.message ? error.message : undefined
          toast.error("Couldn't delete graph.", { description: detail })
          setDeleteProgress((prev) => ({ ...prev, currentUri: undefined }))
        },
        onSuccess: () => {
          toast.success(
            uris.length === 1
              ? 'Graph deleted'
              : `${uris.length} graphs deleted`
          )
          setDeleteProgress((prev) => ({ ...prev, currentUri: undefined }))
        }
      }
    )
  }

  const openExportDialog = (uris: string[], fileType: GraphExportFileType) => {
    if (uris.length === 0) return

    setExportUris(uris)
    setExportFileType(fileType)
    exportDialog.open()
  }

  const resetExportDialog = () => {
    setExportUris([])
    setExportFileType(null)
    exportDialog.close()
  }

  const startExport = () => {
    const uris = exportUris
    const fileType = exportFileType
    if (uris.length === 0 || !fileType) return

    void exportDialog.run(
      async () => {
        const params = new URLSearchParams()
        params.set('format', fileType.contentType)
        uris.forEach((uri) => {
          params.append('graph', uri)
        })

        const response = await fetch(`/api/export?${params.toString()}`, {
          method: 'POST'
        })

        if (!response.ok) {
          throw new Error(`Export failed: ${response.statusText}`)
        }

        const blob = await response.blob()
        const url = window.URL.createObjectURL(blob)

        const filename =
          response.headers
            .get('Content-Disposition')
            ?.split('filename=')?.[1]
            ?.replace(/"/g, '') || `export-${Date.now()}.${fileType.extension}`

        const a = document.createElement('a')
        a.href = url
        a.download = filename
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
      },
      {
        fallbackError: "Couldn't export graph.",
        onError: (error) => {
          console.error('Failed during graph export', error)
          const detail =
            error instanceof Error && error.message ? error.message : undefined
          toast.error("Couldn't export graph.", { description: detail })
        },
        onSuccess: () => {
          toast.success(
            uris.length === 1
              ? 'Graph exported'
              : `${uris.length} graphs exported`
          )
        }
      }
    )
  }

  const handleDeleteGraph = (uri: string) => {
    if (!canManage) return
    openDeleteDialog([uri])
  }

  const handleExportGraph = (uri: string, fileType: GraphExportFileType) => {
    openExportDialog([uri], fileType)
  }

  const handlePortableGraphExport = async (
    uri: string,
    format: DownloadFormat
  ) => {
    const filename = `graph.${format.extension}`
    const query = `CONSTRUCT { ?subject ?predicate ?object } WHERE { GRAPH <${uri}> { ?subject ?predicate ?object } }`
    const label = shortGraphName(uri)

    let toastId: string | number | undefined
    let detail: string | undefined

    const outcome = await downloadViaSavePicker({
      filename,
      fetcher: (signal) =>
        fetch('/api/console/download', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, format: format.mime, filename }),
          signal
        }),
      onStart: (abort) => {
        toastId = toast.loading(`Exporting ${label} as ${format.label}…`, {
          action: {
            label: 'Cancel',
            onClick: () => abort()
          }
        })
      },
      onError: (error) => {
        console.error('Failed during graph export', error)
        detail =
          error instanceof Error && error.message ? error.message : undefined
      }
    })

    if (outcome === 'saved') {
      toast.success(`Exported ${label} as ${format.label}`, { id: toastId })
    } else if (outcome === 'picker-cancelled') {
      toast.info('Download cancelled')
    } else if (outcome === 'aborted') {
      toast.info(`Export of ${label} cancelled`, { id: toastId })
    } else {
      toast.error(`Couldn't export ${label}.`, {
        description: detail,
        id: toastId
      })
    }
  }

  const handleDeleteSelected = () => {
    if (!canManage) return
    const selectedRows = table.getFilteredSelectedRowModel().rows
    const selectedUris = selectedRows.map((row) => row.original.uri)

    if (selectedUris.length === 0) return

    openDeleteDialog(selectedUris)
  }

  const handleExportSelected = (fileType: GraphExportFileType) => {
    const selectedRows = table.getFilteredSelectedRowModel().rows
    const selectedUris = selectedRows.map((row) => row.original.uri)

    if (selectedUris.length === 0) return

    openExportDialog(selectedUris, fileType)
  }

  const handleExportRepository = (fileType: GraphExportFileType) => {
    if (graphs.length === 0) {
      toast.error('Nothing to export', {
        description: 'Import data first.'
      })
      return
    }

    openExportDialog(
      graphs.map((graph) => graph.uri),
      fileType
    )
  }

  const openClearDialog = () => {
    if (!canManage) return
    clearDialog.open()
  }

  const startClearRepository = () => {
    void clearDialog.run(
      async () => {
        await clearRepository()

        router.refresh()
        setRowSelection({})
      },
      {
        fallbackError: "Couldn't clear the repository.",
        onError: (error) => {
          console.error('Failed to clear repository:', error)
          const detail =
            error instanceof Error && error.message ? error.message : undefined
          toast.error("Couldn't clear the repository.", { description: detail })
        },
        onSuccess: () => {
          toast.success('Repository cleared')
        }
      }
    )
  }

  const columns: ColumnDef<NamedGraph>[] = [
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
                  navigator.clipboard.writeText(graph.uri)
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
                            onClick={() =>
                              handlePortableGraphExport(graph.uri, format)
                            }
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
                            onClick={() => handleExportGraph(graph.uri, type)}
                          >
                            {type.name}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuPortal>
                  </DropdownMenuSub>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => handleDeleteGraph(graph.uri)}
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

  const table = useReactTable<NamedGraph>({
    data: graphs,
    columns,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      rowSelection
    },
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection
  })

  const deleteStatus = deleteDialog.state.status
  const clearStatus = clearDialog.state.status
  const exportStatus = exportDialog.state.status

  return (
    <div className="relative space-y-6 pb-24">
      <AsyncConfirmDialog
        state={deleteDialog.state}
        title={
          deleteUris.length > 1
            ? `Delete ${deleteUris.length} graphs?`
            : 'Delete graph?'
        }
        description={
          deleteStatus === 'confirm'
            ? deleteUris.length === 1
              ? 'All data in this graph is permanently deleted. This cannot be undone.'
              : 'All data in these graphs is permanently deleted. This cannot be undone.'
            : 'Deleting data. This may take a few moments for large graphs.'
        }
        confirmLabel={
          <>
            Delete
            {deleteUris.length > 1 ? ` ${deleteUris.length} graphs` : ' graph'}
          </>
        }
        busyLabel="Deleting…"
        confirmVariant="destructive"
        confirmIcon={<TrashIcon />}
        errorTitle="Couldn't delete graph"
        onConfirm={startDeletion}
        onRetry={startDeletion}
        onClose={resetDeleteDialog}
      >
        {deleteStatus !== 'confirm' && (
          <div className="rounded-md border bg-muted/60 p-4 space-y-2">
            <div className="flex items-center justify-between text-sm font-semibold">
              <span>Progress</span>
              <span className="text-muted-foreground text-xs">
                {overallProgressPercent(
                  deleteProgress.totalInitial,
                  deleteProgress.totalRemaining
                )}
                %
              </span>
            </div>
            <Progress
              value={overallProgressPercent(
                deleteProgress.totalInitial,
                deleteProgress.totalRemaining
              )}
            />
            <p className="text-muted-foreground text-sm">
              {deleteStatus === 'done' ? (
                <span className="font-medium">Deletion complete</span>
              ) : deleteProgress.currentUri ? (
                <>
                  <span className="font-medium">Deleting:</span>{' '}
                  <span className="font-mono text-xs">
                    {deleteProgress.currentUri}
                  </span>
                </>
              ) : (
                'Preparing deletion…'
              )}
            </p>
          </div>
        )}

        <div className="space-y-2 rounded-md border p-3">
          <div className="text-sm font-semibold">
            {deleteStatus === 'confirm'
              ? `${deleteUris.length} graph${deleteUris.length === 1 ? '' : 's'} will be deleted`
              : `Deleting ${deleteUris.length} graph${deleteUris.length === 1 ? '' : 's'}`}
          </div>
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {deleteUris.map((uri) => (
              <DeleteGraphRow
                key={uri}
                uri={uri}
                progress={deleteProgress.perGraph[uri]}
                showProgress={deleteStatus !== 'confirm'}
              />
            ))}
          </div>
        </div>

        {deleteStatus === 'done' && (
          <div className="border-green-500/40 bg-green-500/10 text-green-600 rounded-md border p-3 text-sm">
            <p className="font-semibold">Deleted</p>
            <p className="text-xs mt-1">
              {deleteUris.length === 1
                ? 'The graph has been permanently removed.'
                : `All ${deleteUris.length} graphs have been permanently removed.`}
            </p>
          </div>
        )}
      </AsyncConfirmDialog>

      <AsyncConfirmDialog
        state={clearDialog.state}
        title="Clear the entire repository?"
        description={
          clearStatus === 'confirm'
            ? 'This permanently deletes all RDF data in the repository. This cannot be undone.'
            : 'Clearing the repository. This may take a few moments.'
        }
        confirmLabel="Clear repository"
        busyLabel="Clearing…"
        confirmVariant="destructive"
        confirmIcon={<TrashIcon />}
        errorTitle="Couldn't clear the repository"
        onConfirm={startClearRepository}
        onRetry={startClearRepository}
        onClose={clearDialog.close}
      >
        {clearStatus === 'busy' && (
          <div className="flex items-center justify-center space-x-3 rounded-md border bg-muted/60 p-6">
            <Loader2Icon className="h-5 w-5 animate-spin text-muted-foreground" />
            <p className="text-sm font-medium">Clearing repository…</p>
          </div>
        )}

        {clearStatus === 'done' && (
          <div className="border-green-500/40 bg-green-500/10 text-green-600 rounded-md border p-3 text-sm">
            <p className="font-semibold">Repository cleared</p>
            <p className="text-xs mt-1">
              All RDF data has been permanently removed.
            </p>
          </div>
        )}
      </AsyncConfirmDialog>

      <AsyncConfirmDialog
        state={exportDialog.state}
        title={
          exportStatus === 'confirm'
            ? exportUris.length > 1
              ? `Export ${exportUris.length} graphs?`
              : 'Export graph?'
            : exportStatus === 'busy'
              ? 'Exporting graphs…'
              : exportStatus === 'done'
                ? 'Export ready'
                : "Couldn't export graph"
        }
        description={
          <>
            {exportStatus === 'confirm' &&
              `Export ${exportUris.length} graph${exportUris.length === 1 ? '' : 's'} as ${exportFileType?.name}. ${exportUris.length > 1 ? 'The download will be a ZIP archive.' : ''}`}
            {exportStatus === 'busy' &&
              'Preparing your export. This may take a few moments for large graphs.'}
            {exportStatus === 'done' &&
              'The download should start automatically.'}
            {exportStatus === 'error' && "Couldn't prepare the export."}
          </>
        }
        confirmLabel={
          <>
            Export
            {exportUris.length > 1 ? ` ${exportUris.length} graphs` : ' graph'}
          </>
        }
        busyLabel="Exporting…"
        confirmIcon={<UploadIcon />}
        errorTitle="Couldn't export graph"
        onConfirm={startExport}
        onRetry={startExport}
        onClose={resetExportDialog}
      >
        {exportStatus === 'busy' && (
          <div className="rounded-md border bg-muted/60 p-4 space-y-3">
            <div className="flex items-center justify-center space-x-3">
              <Loader2Icon className="h-5 w-5 animate-spin text-primary" />
              <p className="text-sm font-medium">Preparing export…</p>
            </div>
            <Progress value={undefined} className="h-2" />
            <p className="text-muted-foreground text-xs text-center">
              Exporting {exportUris.length} graph
              {exportUris.length === 1 ? '' : 's'}…
            </p>
          </div>
        )}

        <div className="space-y-2 rounded-md border p-3">
          <div className="text-sm font-semibold">
            {exportUris.length} graph
            {exportUris.length === 1 ? '' : 's'}
            {exportFileType && ` · ${exportFileType.name}`}
          </div>
          <div className="max-h-48 space-y-1 overflow-y-auto">
            {exportUris.map((uri) => (
              <div
                key={uri}
                className="rounded-md bg-background/50 px-3 py-2 text-xs font-mono break-all"
              >
                {uri}
              </div>
            ))}
          </div>
        </div>

        {exportStatus === 'done' && (
          <div className="border-green-500/40 bg-green-500/10 text-green-600 rounded-md border p-3 text-sm">
            <p className="font-semibold">Export ready</p>
            <p className="text-xs mt-1">
              The download should start automatically.
            </p>
          </div>
        )}
      </AsyncConfirmDialog>

      {graphs.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <div className="mb-4 rounded-full bg-yellow-100 p-3">
              <SearchIcon className="h-6 w-6 text-yellow-600" />
            </div>
            <h3 className="mb-2 text-lg font-semibold">No graphs yet</h3>
            {canManage && (
              <div className="flex gap-2">
                <Button onClick={() => router.push('/import')}>
                  <DownloadIcon /> Import data
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              placeholder="Filter by URI…"
              value={(table.getColumn('uri')?.getFilterValue() as string) ?? ''}
              onChange={(event) =>
                table.getColumn('uri')?.setFilterValue(event.target.value)
              }
              className="flex-1 min-w-56"
            />

            {canManage && (
              <div className="ml-auto flex items-center gap-2 flex-wrap">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" disabled={!canManage}>
                      <UploadIcon /> Export repository
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    {GRAPH_EXPORT_FILE_TYPES.map((type) => (
                      <DropdownMenuItem
                        key={type.name}
                        onClick={() => handleExportRepository(type)}
                      >
                        {type.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>

                <Button
                  onClick={() => router.push('/import')}
                  variant="outline"
                  size="sm"
                >
                  <DownloadIcon /> Import data
                </Button>

                <Button
                  variant="destructive"
                  size="sm"
                  onClick={openClearDialog}
                  disabled={!canManage}
                >
                  <TrashIcon /> Clear repository
                </Button>
              </div>
            )}
          </div>

          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((headerGroup) => (
                  <TableRow key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      return (
                        <TableHead key={header.id}>
                          {header.isPlaceholder
                            ? null
                            : flexRender(
                                header.column.columnDef.header,
                                header.getContext()
                              )}
                        </TableHead>
                      )
                    })}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows?.length ? (
                  table.getRowModel().rows.map((row) => (
                    <TableRow
                      key={row.id}
                      data-state={row.getIsSelected() && 'selected'}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext()
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell
                      colSpan={columns.length}
                      className="h-24 text-center"
                    >
                      No graphs match this filter. Clear it to see all graphs.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex items-center justify-between">
            <div className="text-muted-foreground text-sm">
              {table.getFilteredSelectedRowModel().rows.length} of{' '}
              {table.getFilteredRowModel().rows.length} graphs selected
            </div>
            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
              >
                <ChevronLeftIcon />
                Previous
              </Button>
              <div className="text-muted-foreground text-sm">
                Page {table.getState().pagination.pageIndex + 1} of{' '}
                {table.getPageCount()}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
              >
                Next
                <ChevronRightIcon />
              </Button>
            </div>
          </div>
        </>
      )}

      {canManage && table.getFilteredSelectedRowModel().rows.length > 0 && (
        <div className="animate-in slide-in-from-bottom-5 fixed bottom-6 left-1/2 z-50 -translate-x-1/2 duration-300">
          <Card className="border-primary/20 bg-background/95 supports-backdrop-filter:bg-background/80 border-2 shadow-2xl backdrop-blur">
            <CardContent className="p-4">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-3 border-r pr-4">
                  <div className="bg-primary/10 flex h-10 w-10 items-center justify-center rounded-full">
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
                        ? 'graph'
                        : 'graphs'}{' '}
                      selected
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="default"
                        className="gap-2"
                      >
                        <UploadIcon />
                        Export
                        <ChevronDownIcon className="h-3 w-3 opacity-50" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>Export format</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {GRAPH_EXPORT_FILE_TYPES.map((type) => (
                        <DropdownMenuItem
                          key={type.name}
                          onClick={() => handleExportSelected(type)}
                        >
                          {type.name}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Button
                    variant="destructive"
                    size="default"
                    onClick={handleDeleteSelected}
                    className="gap-2"
                    disabled={!canManage}
                  >
                    <TrashIcon />
                    Delete
                  </Button>

                  <div className="bg-border mx-1 h-8 w-px" />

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
      )}
    </div>
  )
}
