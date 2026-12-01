import { afterEach, describe, expect, it } from 'vitest'
import { escapeColumnIdForSelector } from '@/components/sparql-editor/results-table/use-column-widths'

const withCss = (css: unknown, run: () => void) => {
  const previous = (globalThis as Record<string, unknown>).CSS
  if (css === undefined) {
    delete (globalThis as Record<string, unknown>).CSS
  } else {
    ;(globalThis as Record<string, unknown>).CSS = css
  }
  try {
    run()
  } finally {
    if (previous === undefined) {
      delete (globalThis as Record<string, unknown>).CSS
    } else {
      ;(globalThis as Record<string, unknown>).CSS = previous
    }
  }
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).CSS
})

describe('escapeColumnIdForSelector', () => {
  it('delegates to CSS.escape when available', () => {
    withCss({ escape: (value: string) => `escaped:${value}` }, () => {
      expect(escapeColumnIdForSelector('ns:price')).toBe('escaped:ns:price')
    })
  })

  it('falls back to escaping quotes and backslashes without CSS.escape', () => {
    withCss(undefined, () => {
      expect(escapeColumnIdForSelector("it's")).toBe("it\\'s")
      expect(escapeColumnIdForSelector('a\\b')).toBe('a\\\\b')
      expect(escapeColumnIdForSelector('plain')).toBe('plain')
    })
  })
})
