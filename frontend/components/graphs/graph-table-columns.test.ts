import { describe, expect, it } from 'vitest'

import { createGraphColumns } from './graph-table-columns'

const graph = { uri: 'urn:graph:data', tripleCount: 3 }

interface CellContextLike {
  row: { original: { uri: string; tripleCount: number } }
}

type ActionsCell = (context: CellContextLike) => unknown

function collectText(node: unknown, parts: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return parts
  }
  if (typeof node === 'string' || typeof node === 'number') {
    parts.push(String(node))
    return parts
  }
  if (Array.isArray(node)) {
    for (const child of node) collectText(child, parts)
    return parts
  }
  if (typeof node === 'object' && 'props' in node) {
    const children = (node as { props?: { children?: unknown } }).props
      ?.children
    collectText(children, parts)
  }
  return parts
}

function renderActionsCellText(canManage: boolean, canDeleteGraph: boolean) {
  const columns = createGraphColumns({
    canManage,
    canDeleteGraph,
    portableExportFormats: [],
    onPortableExport: () => {},
    onExportGraph: () => {},
    onDeleteGraph: () => {}
  })

  const actionsColumn = columns.find((column) => column.id === 'actions')
  if (!actionsColumn) throw new Error('actions column is missing')

  const cell = actionsColumn.cell as unknown as ActionsCell | undefined
  if (!cell) throw new Error('actions cell renderer is missing')

  return collectText(cell({ row: { original: graph } }))
}

describe('createGraphColumns destructive action gating', () => {
  it('keeps the delete item for admin managers', () => {
    const text = renderActionsCellText(true, true)
    expect(text).toContain('Copy graph URI')
    expect(text).toContain('Export graph')
    expect(text).toContain('Delete graph')
  })

  it('keeps export but hides the delete item for non-admin managers', () => {
    const text = renderActionsCellText(true, false)
    expect(text).toContain('Copy graph URI')
    expect(text).toContain('Export graph')
    expect(text).not.toContain('Delete graph')
  })

  it('shows no management items without manage rights', () => {
    const text = renderActionsCellText(false, false)
    expect(text).toContain('Copy graph URI')
    expect(text).not.toContain('Export graph')
    expect(text).not.toContain('Delete graph')
  })
})
