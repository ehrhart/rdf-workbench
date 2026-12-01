import type {
  ColumnSizingInfoState,
  ColumnSizingState,
  Table,
  VisibilityState
} from '@tanstack/react-table'
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef
} from 'react'
import { calculateTableSizing } from '../calculate-table-sizing'
import type { SparqlResultRow } from './table-columns'
import { createDefaultColumnSizingInfo } from './table-utils'

export const escapeColumnIdForSelector = (value: string) => {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value)
  }

  return value.replace(/['"\\]/g, '\\$&')
}

export function useColumnWidths({
  table,
  containerWidth,
  headerScrollRef,
  bodyScrollRef,
  columnSizingInfo,
  setColumnSizingInfo,
  manualRecalculateVersion,
  bindingsLength,
  variablesLength,
  variables,
  columnVisibility,
  columnSizing
}: {
  table: Table<SparqlResultRow>
  containerWidth: number
  headerScrollRef: RefObject<HTMLDivElement | null>
  bodyScrollRef: RefObject<HTMLDivElement | null>
  columnSizingInfo: ColumnSizingInfoState
  setColumnSizingInfo: Dispatch<SetStateAction<ColumnSizingInfoState>>
  manualRecalculateVersion: number
  bindingsLength: number
  variablesLength: number
  variables: string[]
  columnVisibility: VisibilityState
  columnSizing: ColumnSizingState
}): {
  autoFitColumn: (columnId: string) => void
} {
  const userResizedRef = useRef(false)
  const lastResizedColumnIdRef = useRef<string | null>(null)
  const manualSizingEpochRef = useRef(0)
  const manuallyResizedColumnsRef = useRef<Map<string, number>>(new Map())
  const measurementContainerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    void bindingsLength
    void variablesLength

    userResizedRef.current = false
    lastResizedColumnIdRef.current = null
    manualSizingEpochRef.current += 1
    manuallyResizedColumnsRef.current.clear()
  }, [bindingsLength, variablesLength])

  useEffect(() => {
    if (columnSizingInfo.isResizingColumn !== false) {
      userResizedRef.current = true
      if (typeof columnSizingInfo.isResizingColumn === 'string') {
        lastResizedColumnIdRef.current = columnSizingInfo.isResizingColumn
        manuallyResizedColumnsRef.current.set(
          columnSizingInfo.isResizingColumn,
          manualSizingEpochRef.current
        )
      }
    }
  }, [columnSizingInfo.isResizingColumn])

  const recalcColumnSizing = useCallback(
    (options?: { force?: boolean }) => {
      if (!containerWidth) return

      void columnVisibility
      void variables

      if (!options?.force && userResizedRef.current) {
        return
      }

      const headers = table
        .getFlatHeaders()
        .filter((header) => header.column.getIsVisible())

      if (headers.length === 0) return

      const nextSizing = calculateTableSizing(headers, containerWidth)
      const currentSizing = table.getState().columnSizing

      let shouldUpdate = options?.force ?? false

      if (!shouldUpdate) {
        shouldUpdate =
          headers.length !== Object.keys(currentSizing).length ||
          headers.some((header) => {
            const key = header.id
            const plannedSize = nextSizing[key]
            const existingSize = currentSizing[key]

            if (typeof plannedSize !== 'number') {
              return true
            }

            if (typeof existingSize !== 'number') {
              return true
            }

            return Math.abs(plannedSize - existingSize) > 0.5
          })
      }

      if (!shouldUpdate) return

      table.setColumnSizing(nextSizing)
      setColumnSizingInfo(createDefaultColumnSizingInfo())
      userResizedRef.current = false
      if (options?.force) {
        manualSizingEpochRef.current += 1
        manuallyResizedColumnsRef.current.clear()
      }
    },
    [containerWidth, table, columnVisibility, variables, setColumnSizingInfo]
  )

  useLayoutEffect(() => {
    if (manualRecalculateVersion === 0) return
    recalcColumnSizing({ force: true })
  }, [manualRecalculateVersion, recalcColumnSizing])

  useEffect(() => {
    return () => {
      if (measurementContainerRef.current) {
        measurementContainerRef.current.remove()
        measurementContainerRef.current = null
      }
    }
  }, [])

  const ensureMeasurementContainer = useCallback(() => {
    if (typeof document === 'undefined') return null
    if (!measurementContainerRef.current) {
      const element = document.createElement('div')
      element.setAttribute('data-column-measure-root', 'true')
      Object.assign(element.style, {
        position: 'absolute',
        visibility: 'hidden',
        left: '-9999px',
        top: '-9999px',
        pointerEvents: 'none',
        width: 'auto',
        height: 'auto',
        maxWidth: 'none',
        maxHeight: 'none',
        overflow: 'visible',
        whiteSpace: 'normal',
        zIndex: '-1'
      })
      document.body.appendChild(element)
      measurementContainerRef.current = element
    }

    return measurementContainerRef.current
  }, [])

  const measureColumnContentWidth = useCallback(
    (columnId: string) => {
      if (typeof document === 'undefined') return null
      const measurementRoot = ensureMeasurementContainer()
      if (!measurementRoot) return null

      const escapedId = escapeColumnIdForSelector(columnId)

      const collectNodes = (root: HTMLElement | null) => {
        if (!root) return [] as HTMLElement[]
        return Array.from(
          root.querySelectorAll<HTMLElement>(`[data-column-id="${escapedId}"]`)
        )
      }

      const nodes = [
        ...collectNodes(headerScrollRef.current),
        ...collectNodes(bodyScrollRef.current)
      ]

      if (nodes.length === 0) {
        return null
      }

      let maxWidth = 0

      for (const node of nodes) {
        const clone = node.cloneNode(true) as HTMLElement
        clone.style.width = 'auto'
        clone.style.minWidth = 'max-content'
        clone.style.maxWidth = 'none'
        clone.style.position = 'relative'
        clone.style.display = 'inline-block'
        clone.style.overflow = 'visible'
        clone.style.textOverflow = 'clip'
        clone.style.whiteSpace = 'normal'
        clone.style.flex = 'initial'
        clone.classList.remove('truncate')
        clone.querySelectorAll<HTMLElement>('.truncate').forEach((element) => {
          element.classList.remove('truncate')
          element.style.whiteSpace = 'normal'
          element.style.textOverflow = 'clip'
        })

        measurementRoot.appendChild(clone)
        const width = Math.ceil(clone.getBoundingClientRect().width)
        measurementRoot.removeChild(clone)

        if (width > maxWidth) {
          maxWidth = width
        }
      }

      return maxWidth
    },
    [ensureMeasurementContainer, headerScrollRef, bodyScrollRef]
  )

  const autoFitColumn = useCallback(
    (columnId: string) => {
      const measuredWidth = measureColumnContentWidth(columnId)
      if (!measuredWidth) {
        return
      }

      const column = table.getColumn(columnId)
      if (!column) {
        return
      }

      const minSize =
        typeof column.columnDef.minSize === 'number'
          ? column.columnDef.minSize
          : 0
      const maxSize =
        typeof column.columnDef.maxSize === 'number' &&
        Number.isFinite(column.columnDef.maxSize)
          ? column.columnDef.maxSize
          : Number.MAX_SAFE_INTEGER

      const nextSize = Math.min(Math.max(measuredWidth, minSize), maxSize)

      table.setColumnSizing((previous) => ({
        ...previous,
        [columnId]: nextSize
      }))

      userResizedRef.current = true
      lastResizedColumnIdRef.current = columnId
      manuallyResizedColumnsRef.current.set(
        columnId,
        manualSizingEpochRef.current
      )
      setColumnSizingInfo((previous) => ({
        ...previous,
        isResizingColumn: false,
        deltaOffset: null,
        deltaPercentage: null
      }))
    },
    [measureColumnContentWidth, table, setColumnSizingInfo]
  )

  useLayoutEffect(() => {
    if (!containerWidth) return
    if (columnSizingInfo.isResizingColumn !== false) return

    void columnVisibility
    void variables
    void columnSizing

    if (userResizedRef.current) {
      userResizedRef.current = false
      return
    }

    const totalSize = table.getTotalSize()
    if (!Number.isFinite(totalSize)) return

    const remainder = containerWidth - totalSize
    const REMAINDER_EPSILON = 1

    if (remainder <= REMAINDER_EPSILON) {
      return
    }

    const visibleHeaders = table
      .getFlatHeaders()
      .filter((header) => header.column.getIsVisible())

    if (visibleHeaders.length === 0) return

    const manualColumns = manuallyResizedColumnsRef.current
    const currentManualEpoch = manualSizingEpochRef.current
    const growHeaders = visibleHeaders.filter(
      (header) =>
        header.column.columnDef.meta?.isGrow === true &&
        manualColumns.get(header.column.id) !== currentManualEpoch
    )
    const fallbackHeaders =
      visibleHeaders.length > growHeaders.length
        ? visibleHeaders.filter(
            (header) =>
              manualColumns.get(header.column.id) !== currentManualEpoch
          )
        : []

    const candidateHeaders = (
      growHeaders.length > 0
        ? growHeaders
        : fallbackHeaders.length > 0
          ? fallbackHeaders
          : visibleHeaders
    ).filter(
      (header) => manualColumns.get(header.column.id) !== currentManualEpoch
    )

    if (candidateHeaders.length === 0) return

    let remaining = remainder
    const sizingUpdates = new Map<string, number>()

    const allocationPool = candidateHeaders.map((header) => {
      const columnDef = header.column.columnDef
      const maxSize =
        typeof columnDef.maxSize === 'number' &&
        Number.isFinite(columnDef.maxSize)
          ? columnDef.maxSize
          : Number.MAX_SAFE_INTEGER

      return { header, maxSize }
    })

    while (remaining > REMAINDER_EPSILON && allocationPool.length > 0) {
      const share = remaining / allocationPool.length
      let distributedThisRound = 0

      for (const { header, maxSize } of allocationPool) {
        if (remaining <= REMAINDER_EPSILON) {
          break
        }

        const currentSize =
          sizingUpdates.get(header.column.id) ?? header.getSize()
        const available = maxSize - currentSize

        if (available <= REMAINDER_EPSILON) {
          continue
        }

        const delta = Math.min(available, share)

        if (delta <= REMAINDER_EPSILON) {
          continue
        }

        sizingUpdates.set(header.column.id, currentSize + delta)
        remaining -= delta
        distributedThisRound += delta
      }

      if (distributedThisRound <= REMAINDER_EPSILON) {
        break
      }

      for (let index = allocationPool.length - 1; index >= 0; index -= 1) {
        const { header, maxSize } = allocationPool[index]
        const currentSize =
          sizingUpdates.get(header.column.id) ?? header.getSize()

        if (maxSize - currentSize <= REMAINDER_EPSILON) {
          allocationPool.splice(index, 1)
        }
      }
    }

    if (sizingUpdates.size === 0) {
      return
    }

    table.setColumnSizing((previous) => {
      const next = { ...previous }
      for (const [columnId, size] of sizingUpdates) {
        next[columnId] = size
      }
      return next
    })
  }, [
    columnSizingInfo.isResizingColumn,
    columnVisibility,
    containerWidth,
    table,
    variables,
    columnSizing
  ])

  return { autoFitColumn }
}
