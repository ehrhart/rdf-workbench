'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import {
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
  ChevronLeftIcon,
  ChevronRightIcon,
  Loader2Icon,
  PlusIcon
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import * as z from 'zod'
import { AsyncConfirmDialog } from '@/components/graphs/async-confirm-dialog'
import { useAsyncAction } from '@/components/graphs/use-async-action'
import { buildPrefixColumns } from '@/components/prefixes/prefix-columns'
import {
  type OverwriteDialogState,
  type PrefixConflict,
  PrefixConflictDialog,
  type PrefixEntry
} from '@/components/prefixes/prefix-conflict-dialog'
import { SelectionBar } from '@/components/prefixes/selection-bar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import {
  addPrefix,
  deletePrefix,
  getPrefixes,
  updatePrefix
} from '@/lib/prefix-actions'

interface PrefixManagerProps {
  initialPrefixes: Record<string, string>
  canManage?: boolean
  scopeLabel?: string
}

const toEntry = (values: z.infer<typeof formSchema>): PrefixEntry => ({
  prefix: values.prefix.trim(),
  namespace: values.namespace.trim()
})

const findConflicts = (
  entry: PrefixEntry,
  prefixes: Record<string, string>,
  excludePrefix?: string
): PrefixConflict[] => {
  const conflicts: PrefixConflict[] = []
  const existingNamespace = prefixes[entry.prefix]

  if (typeof existingNamespace === 'string' && entry.prefix !== excludePrefix) {
    conflicts.push({
      type: 'prefix',
      existing: { prefix: entry.prefix, namespace: existingNamespace }
    })
  }

  for (const [prefix, namespace] of Object.entries(prefixes)) {
    if (
      namespace === entry.namespace &&
      prefix !== excludePrefix &&
      prefix !== entry.prefix
    ) {
      conflicts.push({
        type: 'namespace',
        existing: { prefix, namespace }
      })
    }
  }

  return conflicts
}

const formSchema = z.object({
  prefix: z.string().min(1, 'Prefix is required.'),
  namespace: z.string().url('Namespace must be a valid URI.')
})

export function PrefixManager({
  initialPrefixes,
  canManage = true,
  scopeLabel = 'Virtuoso'
}: PrefixManagerProps) {
  const [prefixes, setPrefixes] =
    useState<Record<string, string>>(initialPrefixes)
  const prefixArray: PrefixEntry[] = useMemo(
    () =>
      Object.entries(prefixes)
        .map(([prefix, namespace]) => ({
          prefix,
          namespace
        }))
        .sort((a, b) => a.prefix.localeCompare(b.prefix)),
    [prefixes]
  )

  const [sorting, setSorting] = useState<SortingState>([
    { id: 'prefix', desc: false }
  ])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})
  const [rowSelection, setRowSelection] = useState({})
  const [globalFilter, setGlobalFilter] = useState('')
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [editingPrefix, setEditingPrefix] = useState<PrefixEntry | null>(null)
  const [overwriteState, setOverwriteState] =
    useState<OverwriteDialogState | null>(null)
  const [isOverwriteSubmitting, setIsOverwriteSubmitting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<{
    ids: string[]
    bulk: boolean
  } | null>(null)
  const deleteDialog = useAsyncAction()

  const reloadPrefixes = async () => {
    try {
      const latest = await getPrefixes()
      setPrefixes(latest)
    } catch (error) {
      console.error('Failed to refresh prefixes:', error)
      toast.error("Couldn't refresh prefixes.")
    }
  }

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      prefix: '',
      namespace: ''
    }
  })
  const {
    register,
    handleSubmit,
    formState: { errors }
  } = form

  const editForm = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      prefix: '',
      namespace: ''
    }
  })
  const {
    register: editRegister,
    handleSubmit: handleEditFormSubmit,
    formState: { errors: editErrors }
  } = editForm

  const isCreateSubmitting = form.formState.isSubmitting
  const isEditSubmitting = editForm.formState.isSubmitting

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    const entry = toEntry(values)

    const conflicts = findConflicts(entry, prefixes)
    if (conflicts.length > 0) {
      setOverwriteState({
        mode: 'create',
        newEntry: entry,
        conflicts
      })
      return
    }

    try {
      const created = await addPrefix(entry.prefix, entry.namespace)
      setPrefixes((prev) => ({ ...prev, ...created }))
      await reloadPrefixes()
      form.reset()
      toast.success(`Prefix ${entry.prefix} added`)
    } catch (error) {
      console.error('Failed to add prefix:', error)
      toast.error("Couldn't add the prefix — it may already exist.")
    }
  }

  const handleOverwriteConfirm = async () => {
    if (!overwriteState) return

    const { conflicts, mode, newEntry, originalPrefix } = overwriteState
    const sourcePrefix =
      mode === 'edit' ? (originalPrefix ?? editingPrefix?.prefix ?? null) : null

    if (mode === 'edit' && !sourcePrefix) {
      toast.error("Couldn't determine which prefix to update.")
      setOverwriteState(null)
      return
    }

    try {
      setIsOverwriteSubmitting(true)

      const prefixesToRemove = Array.from(
        new Set(conflicts.map((conflict) => conflict.existing.prefix))
      )

      await Promise.all(prefixesToRemove.map((prefix) => deletePrefix(prefix)))

      if (mode === 'edit' && sourcePrefix) {
        const updated = await updatePrefix(
          sourcePrefix,
          newEntry.prefix,
          newEntry.namespace
        )
        setPrefixes((prev) => {
          const next = { ...prev }
          prefixesToRemove.forEach((prefix) => {
            delete next[prefix]
          })
          if (sourcePrefix !== newEntry.prefix) {
            delete next[sourcePrefix]
          }
          const [resultPrefix, resultNamespace] = Object.entries(
            updated
          )[0] ?? [newEntry.prefix, newEntry.namespace]
          next[resultPrefix] = resultNamespace
          return next
        })
        await reloadPrefixes()
        setEditDialogOpen(false)
        setEditingPrefix(null)
        editForm.reset()
        toast.success(`Prefix ${newEntry.prefix} updated`)
      } else {
        const created = await addPrefix(newEntry.prefix, newEntry.namespace)
        setPrefixes((prev) => {
          const next = { ...prev }
          prefixesToRemove.forEach((prefix) => {
            delete next[prefix]
          })
          const [resultPrefix, resultNamespace] = Object.entries(
            created
          )[0] ?? [newEntry.prefix, newEntry.namespace]
          next[resultPrefix] = resultNamespace
          return next
        })
        await reloadPrefixes()
        form.reset()
        toast.success(`Prefix ${newEntry.prefix} added`)
      }
    } catch (error) {
      console.error('Failed to overwrite prefix:', error)
      toast.error("Couldn't save the prefix.")
    } finally {
      setIsOverwriteSubmitting(false)
      setOverwriteState(null)
    }
  }

  const handleOverwriteCancel = () => {
    if (isOverwriteSubmitting) return
    setOverwriteState(null)
  }

  const onEditSubmit = async (values: z.infer<typeof formSchema>) => {
    if (!editingPrefix) return

    const entry = toEntry(values)
    const previousEntry = editingPrefix
    const previousPrefix = editingPrefix.prefix

    if (
      entry.prefix === editingPrefix.prefix &&
      entry.namespace === editingPrefix.namespace
    ) {
      setEditDialogOpen(false)
      setEditingPrefix(null)
      editForm.reset()
      toast.info('Nothing to change')
      return
    }

    const conflicts = findConflicts(entry, prefixes, previousPrefix)
    if (conflicts.length > 0) {
      setOverwriteState({
        mode: 'edit',
        newEntry: entry,
        conflicts,
        originalPrefix: editingPrefix.prefix
      })
      return
    }

    setEditingPrefix(entry)

    try {
      const updated = await updatePrefix(
        editingPrefix.prefix,
        entry.prefix,
        entry.namespace
      )
      setPrefixes((prev) => {
        const next = { ...prev }
        if (previousPrefix !== entry.prefix) {
          delete next[previousPrefix]
        }
        const [resultPrefix, resultNamespace] = Object.entries(updated)[0] ?? [
          entry.prefix,
          entry.namespace
        ]
        next[resultPrefix] = resultNamespace
        return next
      })
      await reloadPrefixes()
      setEditDialogOpen(false)
      setEditingPrefix(null)
      editForm.reset()
      toast.success(`Prefix ${entry.prefix} updated`)
    } catch (error) {
      console.error('Failed to update prefix:', error)
      setEditingPrefix(previousEntry)
      toast.error("Couldn't update the prefix.")
    }
  }

  const handleEdit = (entry: PrefixEntry) => {
    setEditingPrefix(entry)
    editForm.reset({
      prefix: entry.prefix,
      namespace: entry.namespace
    })
    setEditDialogOpen(true)
  }

  const openDeleteDialog = (ids: string[], bulk: boolean) => {
    if (ids.length === 0) return
    setDeleteTarget({ ids, bulk })
    deleteDialog.open()
  }

  const resetDeleteDialog = () => {
    setDeleteTarget(null)
    deleteDialog.close()
  }

  const startDelete = () => {
    const target = deleteTarget
    if (!target || target.ids.length === 0) return
    void deleteDialog.run(
      async () => {
        try {
          for (const prefix of target.ids) {
            await deletePrefix(prefix)
          }

          setPrefixes((prev) => {
            const newPrefixes = { ...prev }
            target.ids.forEach((prefix) => {
              delete newPrefixes[prefix]
            })
            return newPrefixes
          })

          if (target.bulk) {
            setRowSelection({})
            toast.success(`Deleted ${target.ids.length} prefixes`)
          } else {
            toast.success('Prefix deleted')
          }
        } catch (error) {
          console.error('Failed to delete prefixes:', error)
          toast.error(
            target.bulk
              ? "Couldn't delete all of the selected prefixes."
              : "Couldn't delete the prefix."
          )
        }
      },
      { onSuccess: resetDeleteDialog }
    )
  }

  const openDeleteSelected = () => {
    const selectedRows = table.getFilteredSelectedRowModel().rows
    const selectedPrefixes = selectedRows.map((row) => row.original.prefix)
    openDeleteDialog(selectedPrefixes, true)
  }

  const columns = buildPrefixColumns({
    canManage,
    globalFilter,
    handleEdit,
    handleDelete: (id: string) => openDeleteDialog([id], false)
  })

  const table = useReactTable<PrefixEntry>({
    data: prefixArray,
    columns,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      rowSelection,
      globalFilter
    },
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: (row, _columnId, filterValue) => {
      const searchValue = filterValue.toLowerCase()
      const prefix = row.getValue('prefix') as string
      const namespace = row.getValue('namespace') as string

      return (
        prefix.toLowerCase().includes(searchValue) ||
        namespace.toLowerCase().includes(searchValue)
      )
    }
  })

  return (
    <div className="space-y-6 relative pb-24">
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle>Add a prefix</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field data-invalid={Boolean(errors.prefix)}>
                  <FieldLabel htmlFor="prefix">Prefix</FieldLabel>
                  <Input
                    id="prefix"
                    placeholder="rdf"
                    disabled={isCreateSubmitting}
                    {...register('prefix')}
                  />
                  <FieldError errors={[errors.prefix]} />
                </Field>
                <Field data-invalid={Boolean(errors.namespace)}>
                  <FieldLabel htmlFor="namespace">Namespace URI</FieldLabel>
                  <Input
                    id="namespace"
                    placeholder="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                    disabled={isCreateSubmitting}
                    {...register('namespace')}
                  />
                  <FieldError errors={[errors.namespace]} />
                </Field>
              </div>
              <Button type="submit" disabled={isCreateSubmitting}>
                {isCreateSubmitting ? (
                  <Loader2Icon className="animate-spin" />
                ) : (
                  <PlusIcon />
                )}
                Add prefix
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{canManage ? 'Manage prefixes' : 'Prefixes'}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 mb-4">
            <Input
              placeholder="Filter prefixes…"
              value={table.getState().globalFilter ?? ''}
              onChange={(event) => table.setGlobalFilter(event.target.value)}
              className="max-w-sm"
            />
          </div>

          <div className="rounded-md border">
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
                      <div className="flex flex-col items-center justify-center text-muted-foreground">
                        <p>No prefixes found</p>
                        {canManage && (
                          <p className="text-sm mt-1">Add a prefix above.</p>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex items-center justify-between pt-4">
            <div className="text-sm text-muted-foreground">
              {canManage
                ? `${table.getFilteredSelectedRowModel().rows.length} of ${table.getFilteredRowModel().rows.length} selected.`
                : `${table.getFilteredRowModel().rows.length} ${table.getFilteredRowModel().rows.length === 1 ? 'prefix' : 'prefixes'}.`}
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
              <div className="text-sm text-muted-foreground">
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
        </CardContent>
      </Card>

      {canManage && table.getFilteredSelectedRowModel().rows.length > 0 && (
        <SelectionBar
          table={table}
          setRowSelection={setRowSelection}
          handleDeleteSelected={openDeleteSelected}
        />
      )}

      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit prefix</DialogTitle>
            <DialogDescription>
              Change the prefix name, the URI, or both.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={handleEditFormSubmit(onEditSubmit)}
            className="space-y-4"
          >
            <Field data-invalid={Boolean(editErrors.prefix)}>
              <FieldLabel htmlFor="edit-prefix">Prefix</FieldLabel>
              <Input
                id="edit-prefix"
                disabled={isEditSubmitting || isOverwriteSubmitting}
                {...editRegister('prefix')}
              />
              <FieldError errors={[editErrors.prefix]} />
            </Field>
            <Field data-invalid={Boolean(editErrors.namespace)}>
              <FieldLabel htmlFor="edit-namespace">Namespace URI</FieldLabel>
              <Input
                id="edit-namespace"
                placeholder="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
                disabled={isEditSubmitting || isOverwriteSubmitting}
                {...editRegister('namespace')}
              />
              <FieldError errors={[editErrors.namespace]} />
            </Field>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditDialogOpen(false)
                  setEditingPrefix(null)
                  editForm.reset()
                }}
                disabled={isEditSubmitting || isOverwriteSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isEditSubmitting || isOverwriteSubmitting}
              >
                {isEditSubmitting ? (
                  <Loader2Icon className="animate-spin" />
                ) : null}
                Save changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PrefixConflictDialog
        overwriteState={overwriteState}
        scopeLabel={scopeLabel}
        isOverwriteSubmitting={isOverwriteSubmitting}
        handleOverwriteCancel={handleOverwriteCancel}
        handleOverwriteConfirm={handleOverwriteConfirm}
      />

      <AsyncConfirmDialog
        state={deleteDialog.state}
        title={
          deleteTarget
            ? deleteTarget.bulk
              ? `Delete ${deleteTarget.ids.length} prefixes?`
              : `Delete prefix ${deleteTarget.ids[0]}?`
            : 'Delete prefixes?'
        }
        description={
          deleteTarget?.bulk
            ? 'They will no longer be available in queries.'
            : 'It will no longer be available in queries.'
        }
        confirmLabel="Delete"
        busyLabel="Deleting…"
        confirmVariant="destructive"
        errorTitle="Couldn't delete the prefixes"
        onConfirm={startDelete}
        onRetry={startDelete}
        onClose={resetDeleteDialog}
      />
    </div>
  )
}
