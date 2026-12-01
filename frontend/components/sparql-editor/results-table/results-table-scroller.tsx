'use client'

import type { Row, Table } from '@tanstack/react-table'
import { flexRender } from '@tanstack/react-table'
import { cn } from 'cn'
import {
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
  useCallback,
  useRef
} from 'react'
import type { SparqlResultRow } from './table-columns'

export function ResultsTableScroller({
  table,
  rows,
  tableTotalSize,
  containerWidth,
  headerScrollRef,
  bodyScrollRef,
  expandedCells,
  compactView,
  effectiveTotalRows,
  currentPageRows,
  autoFitColumn,
  handleCellClick,
  handleCellKeyDown
}: {
  table: Table<SparqlResultRow>
  rows: Row<SparqlResultRow>[]
  tableTotalSize: number
  containerWidth: number
  headerScrollRef: RefObject<HTMLDivElement | null>
  bodyScrollRef: RefObject<HTMLDivElement | null>
  expandedCells: Record<string, boolean>
  compactView: boolean
  effectiveTotalRows: number
  currentPageRows: number
  autoFitColumn: (columnId: string) => void
  handleCellClick: (event: MouseEvent<HTMLDivElement>, cellId: string) => void
  handleCellKeyDown: (
    event: KeyboardEvent<HTMLDivElement>,
    cellId: string
  ) => void
}) {
  const stickyScrollRef = useRef<HTMLDivElement | null>(null)
  const isSyncingScrollRef = useRef(false)

  const syncScroll = useCallback(
    (source: 'header' | 'body' | 'sticky') => {
      if (!headerScrollRef.current || !bodyScrollRef.current) return

      const stickyElement = stickyScrollRef.current

      if (source === 'sticky' && !stickyElement) {
        return
      }

      const nextScrollLeft =
        source === 'header'
          ? headerScrollRef.current.scrollLeft
          : source === 'body'
            ? bodyScrollRef.current.scrollLeft
            : (stickyElement?.scrollLeft ?? 0)

      if (isSyncingScrollRef.current) return
      isSyncingScrollRef.current = true

      if (source !== 'header') {
        headerScrollRef.current.scrollLeft = nextScrollLeft
      }

      if (source !== 'body') {
        bodyScrollRef.current.scrollLeft = nextScrollLeft
      }

      if (stickyElement && source !== 'sticky') {
        stickyElement.scrollLeft = nextScrollLeft
      }

      isSyncingScrollRef.current = false
    },
    [headerScrollRef, bodyScrollRef]
  )

  const shouldShowStickyScrollbar = tableTotalSize > containerWidth + 1

  return (
    <div className="relative">
      <div className="sticky border-t top-(--header-height) z-10 bg-background border-b">
        <div
          className="overflow-x-hidden overflow-y-hidden flex relative w-full"
          ref={headerScrollRef}
          onScroll={() => syncScroll('header')}
        >
          {table.getHeaderGroups()[0]?.headers.map((header) => {
            return (
              <div
                key={header.id}
                className="border-r border-border last:border-r-0 relative shrink-0 group"
                style={{
                  width: `${header.getSize()}px`
                }}
                data-column-id={header.column.id}
              >
                <div className="h-10 flex items-center font-medium text-sm">
                  {flexRender(
                    header.column.columnDef.header,
                    header.getContext()
                  )}
                </div>
                {header.column.getCanResize() && (
                  <div
                    onMouseDown={header.getResizeHandler()}
                    onTouchStart={header.getResizeHandler()}
                    onDoubleClick={() => autoFitColumn(header.column.id)}
                    className={cn(
                      'absolute top-0 right-0 z-10 h-full w-[5px] cursor-col-resize select-none touch-none transition-colors',
                      header.column.getIsResizing()
                        ? 'bg-primary opacity-100'
                        : 'bg-transparent opacity-0 hover:bg-muted-foreground/50 group-hover:opacity-100'
                    )}
                    aria-hidden="true"
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div
        ref={bodyScrollRef}
        onScroll={() => syncScroll('body')}
        className={cn(
          'relative overflow-x-auto overflow-y-hidden',
          shouldShowStickyScrollbar && 'no-scrollbar'
        )}
      >
        {currentPageRows > 0 ? (
          rows.map((row) => (
            <div
              key={row.id}
              className="flex border-b border-border last:border-b-0 hover:bg-accent/50"
              style={{ minWidth: `${tableTotalSize}px` }}
            >
              {row.getVisibleCells().map((cell) => {
                const cellId = cell.id
                const isExpanded = expandedCells[cellId]
                const cellContent = flexRender(
                  cell.column.columnDef.cell,
                  cell.getContext()
                )

                return (
                  <div
                    key={cell.id}
                    className="border-r border-border last:border-r-0 p-2 shrink-0 text-sm group"
                    style={{
                      width: `${cell.column.getSize()}px`
                    }}
                    data-column-id={cell.column.id}
                  >
                    {compactView ? (
                      // biome-ignore lint/a11y/useSemanticElements: cell renders interactive links, so a native button is not valid here
                      <div
                        className={cn(
                          'relative block max-w-full cursor-pointer',
                          {
                            truncate: !isExpanded,
                            'whitespace-normal wrap-break-word': isExpanded
                          }
                        )}
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={(event) => handleCellClick(event, cellId)}
                        onKeyDown={(event) => handleCellKeyDown(event, cellId)}
                      >
                        {cellContent}
                      </div>
                    ) : (
                      <div className="relative block max-w-full whitespace-normal wrap-break-word">
                        {cellContent}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ))
        ) : (
          <div className="text-muted-foreground h-24 flex items-center justify-center">
            {effectiveTotalRows === 0
              ? 'No results returned for this query.'
              : 'No results matching current filters.'}
          </div>
        )}
      </div>

      {shouldShowStickyScrollbar && (
        <div className="sticky bottom-0 left-0 right-0 z-20">
          <div
            ref={stickyScrollRef}
            className="overflow-x-auto overflow-y-hidden pointer-events-auto sticky-scrollbar"
            onScroll={() => syncScroll('sticky')}
          >
            <div
              style={{
                width: Math.max(tableTotalSize, containerWidth),
                height: 1
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
