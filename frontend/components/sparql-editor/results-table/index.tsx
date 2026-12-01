'use client'

import {
  type ColumnFiltersState,
  type ColumnSizingInfoState,
  type ColumnSizingState,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type PaginationState,
  type SortingState,
  type Updater,
  useReactTable,
  type VisibilityState
} from '@tanstack/react-table'
import {
  type KeyboardEvent,
  type MouseEvent,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { usePrefixes } from '@/components/prefixes/prefix-context'
import { customGlobalFilterFn } from '@/components/tables/filter-fns'
import type { SparqlBindingsResult, SparqlQueryResult } from '@/types'
import ResultsTriples from '../results-triples'
import { ResultsTableScroller } from './results-table-scroller'
import { ResultsTableToolbar } from './results-table-toolbar'
import { createColumns, type SparqlResultRow } from './table-columns'
import {
  createDefaultColumnSizingInfo,
  DEFAULT_PAGE_SIZE,
  INDEX_COLUMN_ID,
  resolveUpdater
} from './table-utils'
import { useColumnWidths } from './use-column-widths'

interface ResultsTableProps {
  results: SparqlQueryResult
}

const BindingsResultsTable = ({
  results
}: {
  results: SparqlBindingsResult
}) => {
  const prefixes = usePrefixes()
  const variables = useMemo(() => results.variables, [results.variables])
  const bindings = useMemo(() => results.bindings, [results.bindings])

  const data = useMemo<SparqlResultRow[]>(() => {
    return bindings.map((binding) => {
      const row: SparqlResultRow = {}

      for (const variable of variables) {
        row[variable] = binding[variable] ?? null
      }

      return row
    })
  }, [bindings, variables])

  const columns = useMemo(
    () => createColumns(variables, prefixes),
    [variables, prefixes]
  )

  const [globalFilter, setGlobalFilter] = useState<string>('')
  const [sorting, setSorting] = useState<SortingState>([])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: DEFAULT_PAGE_SIZE
  })
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({})
  const [columnSizingInfo, setColumnSizingInfo] =
    useState<ColumnSizingInfoState>(() => createDefaultColumnSizingInfo())
  const tableContainerRef = useRef<HTMLDivElement | null>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  const [compactView, setCompactView] = useState(false)
  const [expandedCells, setExpandedCells] = useState<Record<string, boolean>>(
    {}
  )
  const [manualRecalculateVersion, setManualRecalculateVersion] = useState(0)
  const headerScrollRef = useRef<HTMLDivElement | null>(null)
  const bodyScrollRef = useRef<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    const container = tableContainerRef.current
    if (!container) return

    const updateWidth = (nextWidth: number) => {
      setContainerWidth((previousWidth) =>
        Math.abs(previousWidth - nextWidth) > 0.5 ? nextWidth : previousWidth
      )
    }

    updateWidth(container.clientWidth)

    if (typeof ResizeObserver === 'undefined') {
      const handleWindowResize = () => {
        updateWidth(container.clientWidth)
      }

      window.addEventListener('resize', handleWindowResize)
      return () => window.removeEventListener('resize', handleWindowResize)
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === container) {
          updateWidth(entry.contentRect.width)
        }
      }
    })

    observer.observe(container)

    return () => {
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    void bindings.length
    void variables.length

    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
    setGlobalFilter('')
    setColumnFilters([])
    setSorting([])
    setColumnSizing({})
    setColumnSizingInfo(createDefaultColumnSizingInfo())
  }, [bindings.length, variables.length])

  useEffect(() => {
    void compactView
    setExpandedCells({})
    setManualRecalculateVersion((previous) => previous + 1)
  }, [compactView])

  const handleColumnSizingChange = useCallback(
    (updater: Updater<ColumnSizingState>) => {
      setColumnSizing((previous) => resolveUpdater(updater, previous))
    },
    []
  )

  const handleColumnSizingInfoChange = useCallback(
    (updater: Updater<ColumnSizingInfoState>) => {
      setColumnSizingInfo((previous) => resolveUpdater(updater, previous))
    },
    []
  )

  const toggleCellExpansion = useCallback((cellId: string) => {
    setExpandedCells((previous) => {
      const nextState = { ...previous }
      if (nextState[cellId]) {
        delete nextState[cellId]
      } else {
        nextState[cellId] = true
      }
      return nextState
    })
  }, [])

  const handleCellClick = useCallback(
    (event: MouseEvent<HTMLDivElement>, cellId: string) => {
      const selection = window.getSelection()
      if (selection && !selection.isCollapsed) {
        return
      }

      const target = event.target as HTMLElement
      const interactive = target.closest(
        'a[href], button, input, textarea, [role="button"], [role="link"]'
      )
      if (interactive && interactive !== event.currentTarget) {
        return
      }

      toggleCellExpansion(cellId)
    },
    [toggleCellExpansion]
  )

  const handleCellKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>, cellId: string) => {
      if (event.target !== event.currentTarget) {
        return
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        toggleCellExpansion(cellId)
      }
    },
    [toggleCellExpansion]
  )

  const handlePaginationChange = useCallback(
    (updater: Updater<PaginationState>) => {
      setPagination((previous) => {
        const next = resolveUpdater(updater, previous)
        if (next.pageSize !== previous.pageSize) {
          next.pageIndex = 0
        }
        return next
      })
    },
    []
  )

  const table = useReactTable<SparqlResultRow>({
    data,
    columns,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      globalFilter,
      pagination,
      columnSizing,
      columnSizingInfo
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onGlobalFilterChange: setGlobalFilter,
    onPaginationChange: handlePaginationChange,
    onColumnSizingChange: handleColumnSizingChange,
    onColumnSizingInfoChange: handleColumnSizingInfoChange,
    globalFilterFn: customGlobalFilterFn,
    getColumnCanGlobalFilter: (column) => column.id !== INDEX_COLUMN_ID,
    getRowId: (_row, index) => `${index}`,
    autoResetPageIndex: false,
    enableGlobalFilter: true,
    enableSorting: true,
    enableSortingRemoval: true,
    enableColumnResizing: true,
    columnResizeMode: 'onChange'
  })

  const { autoFitColumn } = useColumnWidths({
    table,
    containerWidth,
    headerScrollRef,
    bodyScrollRef,
    columnSizingInfo,
    setColumnSizingInfo,
    manualRecalculateVersion,
    bindingsLength: bindings.length,
    variablesLength: variables.length,
    variables,
    columnVisibility,
    columnSizing
  })

  const { rows } = table.getRowModel()
  const localRowCount = data.length
  const filteredRowCount = table.getFilteredRowModel().rows.length
  const currentPageRows = rows.length
  const tableTotalSize = table.getTotalSize()
  const effectiveTotalRows = localRowCount

  if (variables.length === 0) {
    return <div className="p-4">No results to display</div>
  }

  return (
    <div
      className="flex flex-col border rounded-lg relative"
      ref={tableContainerRef}
    >
      <ResultsTableToolbar
        globalFilter={globalFilter}
        setGlobalFilter={setGlobalFilter}
        table={table}
        columnVisibility={columnVisibility}
        compactView={compactView}
        setCompactView={setCompactView}
        pagination={pagination}
        currentPageRows={currentPageRows}
        filteredRowCount={filteredRowCount}
        localRowCount={localRowCount}
      />

      <ResultsTableScroller
        table={table}
        rows={rows}
        tableTotalSize={tableTotalSize}
        containerWidth={containerWidth}
        headerScrollRef={headerScrollRef}
        bodyScrollRef={bodyScrollRef}
        expandedCells={expandedCells}
        compactView={compactView}
        effectiveTotalRows={effectiveTotalRows}
        currentPageRows={currentPageRows}
        autoFitColumn={autoFitColumn}
        handleCellClick={handleCellClick}
        handleCellKeyDown={handleCellKeyDown}
      />
    </div>
  )
}

const ResultsTableComponent = ({ results }: ResultsTableProps) => {
  if (results.kind === 'boolean') {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border">
        <div className="text-center">
          <div className="text-muted-foreground text-sm">ASK result</div>
          <div className="mt-2 text-3xl font-semibold">
            {results.value ? 'true' : 'false'}
          </div>
        </div>
      </div>
    )
  }

  if (results.kind === 'graph') {
    return <ResultsTriples results={results} />
  }

  return <BindingsResultsTable results={results} />
}

export default memo(ResultsTableComponent)
export type { SparqlResultRow } from './table-columns'
export type { ResultsTableProps }
