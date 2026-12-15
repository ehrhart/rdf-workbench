'use client'

import type {
  PaginationState,
  Table,
  VisibilityState
} from '@tanstack/react-table'
import { cn } from 'cn'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
  EyeIcon,
  SearchIcon,
  XIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  InputGroup,
  InputGroupIcon,
  InputGroupInput
} from '../../ui/input-group'
import type { SparqlResultRow } from './table-columns'
import { PAGE_SIZES } from './table-utils'

export function ResultsTableToolbar({
  globalFilter,
  setGlobalFilter,
  table,
  columnVisibility,
  compactView,
  setCompactView,
  pagination,
  currentPageRows,
  filteredRowCount,
  localRowCount
}: {
  globalFilter: string
  setGlobalFilter: (value: string) => void
  table: Table<SparqlResultRow>
  columnVisibility: VisibilityState
  compactView: boolean
  setCompactView: (value: boolean) => void
  pagination: PaginationState
  currentPageRows: number
  filteredRowCount: number
  localRowCount: number
}) {
  const startRowNumber =
    pagination.pageIndex * pagination.pageSize + (currentPageRows > 0 ? 1 : 0)
  const endRowNumber =
    pagination.pageIndex * pagination.pageSize + currentPageRows
  const canGoNext = table.getCanNextPage()
  const canGoPrevious = table.getCanPreviousPage()
  const canGoLast = canGoNext

  return (
    <>
      <div className="flex items-center gap-2 p-2 border-b bg-background rounded-t-[inherit]">
        <InputGroup className="relative flex-1">
          <InputGroupIcon position="left">
            <SearchIcon className="size-4" />
          </InputGroupIcon>
          <InputGroupInput
            placeholder="Search in results…"
            value={globalFilter}
            onChange={(event) => setGlobalFilter(event.target.value)}
            className="pl-10 pr-10 h-8"
          />
          {globalFilter && (
            <InputGroupIcon position="right">
              <XIcon
                className="size-4 cursor-pointer"
                onClick={() => setGlobalFilter('')}
              />
            </InputGroupIcon>
          )}
        </InputGroup>
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  Object.values(columnVisibility).some(
                    (isVisible) => !isVisible
                  ) &&
                    'text-blue-500 border-blue-500 hover:text-blue-600 dark:text-blue-400 dark:border-blue-400 dark:hover:text-blue-300'
                )}
              >
                <EyeIcon /> Columns
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {table
                .getAllLeafColumns()
                .filter((column) => column.getCanHide())
                .map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.id}
                    checked={column.getIsVisible()}
                    onCheckedChange={(value) =>
                      column.toggleVisibility(!!value)
                    }
                    onSelect={(event) => event.preventDefault()}
                  >
                    {column.id}
                  </DropdownMenuCheckboxItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="flex items-center gap-2">
            <Switch
              id="compact-view-toggle"
              checked={compactView}
              onCheckedChange={setCompactView}
            />
            <Label htmlFor="compact-view-toggle" className="text-sm">
              Compact view
            </Label>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 p-2 border-b bg-background">
        <div className="flex items-center gap-2 text-muted-foreground text-sm">
          <span>
            Showing{' '}
            {currentPageRows === 0
              ? '0'
              : `${startRowNumber.toLocaleString()}–${endRowNumber.toLocaleString()}`}{' '}
            of {filteredRowCount.toLocaleString()} row(s) filtered. (Total:{' '}
            {localRowCount.toLocaleString()})
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm">Rows per page:</span>
          <Select
            value={`${pagination.pageSize}`}
            onValueChange={(value) => table.setPageSize(Number(value))}
          >
            <SelectTrigger className="h-8">
              <SelectValue placeholder={pagination.pageSize} />
            </SelectTrigger>
            <SelectContent side="top">
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={`${size}`}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center space-x-2">
          <span className="text-sm">
            Page {pagination.pageIndex + 1} of{' '}
            {Math.max(table.getPageCount(), 1).toLocaleString()}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => table.setPageIndex(0)}
            disabled={!canGoPrevious}
          >
            <ChevronsLeftIcon />
            <span className="sr-only">First page</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => table.previousPage()}
            disabled={!canGoPrevious}
          >
            <ChevronLeftIcon />
            <span className="sr-only">Previous page</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => table.nextPage()}
            disabled={!canGoNext}
          >
            <ChevronRightIcon />
            <span className="sr-only">Next page</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => table.setPageIndex(table.getPageCount() - 1)}
            disabled={!canGoLast}
          >
            <ChevronsRightIcon />
            <span className="sr-only">Last page</span>
          </Button>
        </div>
      </div>
    </>
  )
}
