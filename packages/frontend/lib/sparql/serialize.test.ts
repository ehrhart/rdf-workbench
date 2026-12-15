import { describe, expect, it } from 'vitest'
import { buildCsv } from '@/lib/sparql/serialize'

describe('buildCsv', () => {
  it('writes a header line and one line per row', () => {
    expect(
      buildCsv(
        ['a', 'b'],
        [
          { a: '1', b: '2' },
          { a: '3', b: '4' }
        ]
      )
    ).toBe('a,b\n1,2\n3,4')
  })

  it('encodes separators, quotes, and line breaks as CSV values', () => {
    expect(buildCsv(['v'], [{ v: 'a,b' }, { v: 'say "hi"' }])).toBe(
      'v\n"a,b"\n"say ""hi"""'
    )
  })

  it('guards formula-looking cells with a leading quote', () => {
    expect(buildCsv(['v'], [{ v: '=cmd' }])).toBe("v\n'=cmd")
  })

  it('renders missing row values as empty cells', () => {
    expect(buildCsv(['a', 'b'], [{ a: 'x' }])).toBe('a,b\nx,')
  })
})
