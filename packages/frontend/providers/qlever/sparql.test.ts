import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SparqlTimeoutError } from '@/lib/sparql/errors'
import { qleverSparqlTransport } from './sparql'

/**
 * Characterization tests for the QLever SPARQL transport. They pin the
 * contract it has TODAY, especially the form-encoded body: unlike the
 * spec and virtuoso transports, the query travels URL-encoded in the
 * request body, and forwarded params are appended to that body.
 */

process.env.TRIPLESTORE_PROVIDER = 'qlever'
process.env.SPARQL_ENDPOINT = 'http://qlever.test:7000/sparql'
process.env.SPARQL_TIMEOUT_MS = '60000'
process.env.WORKBENCH_URL = 'http://workbench.test'
process.env.RESOURCE_BASE_URI = 'http://workbench.test'
process.env.WORKBENCH_DB_PATH = '/tmp/qlever-sparql-unused.sqlite'
process.env.BOOTSTRAP_ADMIN_USERNAME = 'admin'
process.env.BOOTSTRAP_ADMIN_PASSWORD = 'unused-in-this-suite'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const JSON_RESULT = {
  head: { vars: ['x'] },
  results: {
    bindings: [{ x: { type: 'literal', value: '1' } }]
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/sparql-results+json' }
  })
}

describe('qlever transport execute', () => {
  it('POSTs the query form-encoded, with no query string on the URL', async () => {
    fetchMock.mockResolvedValue(jsonResponse(JSON_RESULT))

    const result = await qleverSparqlTransport.execute(
      'SELECT * WHERE { ?s ?p ?o }',
      { kind: 'select' }
    )

    expect(result).toEqual({
      kind: 'bindings',
      variables: ['x'],
      bindings: [{ x: { type: 'literal', value: '1' } }]
    })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://qlever.test:7000/sparql')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      Accept: 'application/sparql-results+json',
      'Content-Type': 'application/x-www-form-urlencoded'
    })
    expect(String(init.body)).toBe(
      `query=${'SELECT+*+WHERE+%7B+%3Fs+%3Fp+%3Fo+%7D'}`
    )
  })

  it('appends forwarded params to the form body, not the URL', async () => {
    fetchMock.mockResolvedValue(jsonResponse(JSON_RESULT))

    await qleverSparqlTransport.execute('SELECT 1', {
      forwardParams: new URLSearchParams({ 'using-graph-uri': 'urn:g' })
    })

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://qlever.test:7000/sparql')
    expect(String(init.body)).toBe(
      `query=${'SELECT+1'}&using-graph-uri=urn%3Ag`
    )
  })

  it('sends the Query-Id header only when a queryId is given', async () => {
    fetchMock.mockImplementation(() => jsonResponse(JSON_RESULT))

    await qleverSparqlTransport.execute('SELECT 1', {
      queryId: 'monitor-42'
    })
    await qleverSparqlTransport.execute('SELECT 2', {})

    const [, withId] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(withId.headers).toMatchObject({ 'Query-Id': 'monitor-42' })
    const [, withoutId] = fetchMock.mock.calls[1] as [string, RequestInit]
    expect(withId.headers).not.toEqual(withoutId.headers)
    expect(withoutId.headers).toEqual({
      Accept: 'application/sparql-results+json',
      'Content-Type': 'application/x-www-form-urlencoded'
    })
  })

  it('keeps boolean results as booleans', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ boolean: true }))

    const result = await qleverSparqlTransport.execute('ASK { ?s ?p ?o }', {
      kind: 'ask'
    })

    expect(result).toEqual({ kind: 'boolean', value: true })
  })

  it('negotiates Turtle for construct and describe and form-encodes the body', async () => {
    fetchMock.mockResolvedValue(
      new Response('@prefix x: <urn:x> .', {
        status: 200,
        headers: { 'content-type': 'text/turtle' }
      })
    )

    const result = await qleverSparqlTransport.execute(
      'CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }',
      { kind: 'construct' }
    )

    expect(result).toEqual({
      kind: 'graph',
      value: '@prefix x: <urn:x> .',
      format: 'text/turtle'
    })
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(init.headers).toMatchObject({ Accept: 'text/turtle' })
    expect(String(init.body)).toBe(
      `query=${'CONSTRUCT+%7B+%3Fs+%3Fp+%3Fo+%7D+WHERE+%7B+%3Fs+%3Fp+%3Fo+%7D'}`
    )
  })

  it('throws the upstream body verbatim on a failed response', async () => {
    fetchMock.mockResolvedValue(
      new Response('QLever error: parse failure', { status: 400 })
    )

    await expect(
      qleverSparqlTransport.execute('SELECT broken', { kind: 'select' })
    ).rejects.toThrow('QLever error: parse failure')
  })

  it('falls back to the QLever label when the error body is empty', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 500 }))

    await expect(
      qleverSparqlTransport.execute('SELECT 1', { kind: 'select' })
    ).rejects.toThrow('QLever query failed with status 500')
  })

  it('rejects a non-JSON content type on a successful response', async () => {
    fetchMock.mockResolvedValue(
      new Response('<html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' }
      })
    )

    await expect(
      qleverSparqlTransport.execute('SELECT 1', { kind: 'select' })
    ).rejects.toThrow('Expected SPARQL JSON results but received text/html')
  })
})

describe('qlever transport timeouts', () => {
  it('raises SparqlTimeoutError when the request-level timeout fires', async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new Error('This operation was aborted'))
          )
        })
    )

    await expect(
      qleverSparqlTransport.execute('SELECT 1', {
        kind: 'select',
        timeoutMs: 1100
      })
    ).rejects.toThrow(SparqlTimeoutError)
    await expect(
      qleverSparqlTransport.execute('SELECT 1', {
        kind: 'select',
        timeoutMs: 1100
      })
    ).rejects.toThrow('Query timed out after 1s')
  }, 10_000)
})

describe('qlever transport download and formats', () => {
  it('returns the upstream response unchanged with the format as Accept', async () => {
    const upstream = new Response('@prefix x: <urn:x> .', {
      status: 200,
      headers: { 'content-type': 'text/turtle' }
    })
    fetchMock.mockResolvedValue(upstream)

    const response = await qleverSparqlTransport.download(
      'CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }',
      'text/turtle',
      { kind: 'construct' }
    )

    expect(response).toBe(upstream)
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(init.headers).toEqual({
      Accept: 'text/turtle',
      'Content-Type': 'application/x-www-form-urlencoded'
    })
  })

  it('offers exactly two graph formats for construct and describe', async () => {
    expect(qleverSparqlTransport.getDownloadFormats('construct')).toEqual([
      { label: 'Turtle', mime: 'text/turtle', extension: 'ttl' },
      { label: 'N-Triples', mime: 'application/n-triples', extension: 'nt' }
    ])
    expect(qleverSparqlTransport.getDownloadFormats('describe')).toEqual(
      qleverSparqlTransport.getDownloadFormats('construct')
    )
  })

  it('offers tabular formats for select and none for ask, update, unknown', async () => {
    expect(qleverSparqlTransport.getDownloadFormats('select')).toEqual([
      {
        label: 'JSON',
        mime: 'application/sparql-results+json',
        extension: 'json'
      },
      {
        label: 'XML',
        mime: 'application/sparql-results+xml',
        extension: 'xml'
      },
      { label: 'CSV', mime: 'text/csv', extension: 'csv' },
      { label: 'TSV', mime: 'text/tab-separated-values', extension: 'tsv' }
    ])
    expect(qleverSparqlTransport.getDownloadFormats('ask')).toEqual([])
    expect(qleverSparqlTransport.getDownloadFormats('update')).toEqual([])
    expect(qleverSparqlTransport.getDownloadFormats('unknown')).toEqual([])
  })
})
