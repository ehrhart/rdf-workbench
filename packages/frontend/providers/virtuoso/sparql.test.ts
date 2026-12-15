import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SparqlTimeoutError } from '@/lib/sparql/errors'
import { virtuosoSparqlTransport } from './sparql'

/**
 * Characterization tests for the Virtuoso SPARQL transport. They pin the
 * contract it has TODAY, including the absence of an update branch: the
 * HTTP transport always speaks application/sparql-query (updates go
 * through ISQL elsewhere).
 */

process.env.TRIPLESTORE_PROVIDER = 'virtuoso'
process.env.SPARQL_ENDPOINT = 'http://virtuoso.test:8890/sparql'
process.env.SPARQL_TIMEOUT_MS = '60000'
process.env.WORKBENCH_URL = 'http://workbench.test'
process.env.RESOURCE_BASE_URI = 'http://workbench.test'
process.env.WORKBENCH_DB_PATH = '/tmp/virtuoso-sparql-unused.sqlite'
process.env.BOOTSTRAP_ADMIN_USERNAME = 'admin'
process.env.BOOTSTRAP_ADMIN_PASSWORD = 'unused-in-this-suite'
process.env.VIRTUOSO_ADAPTER_URL = 'http://adapter.test:50118'
process.env.VIRTUOSO_ADAPTER_TOKEN =
  'adapter-token-0123456789-0123456789-012345'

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

describe('virtuoso transport execute', () => {
  it('POSTs the raw query to the configured endpoint with the SPARQL query content type', async () => {
    fetchMock.mockResolvedValue(jsonResponse(JSON_RESULT))

    const result = await virtuosoSparqlTransport.execute(
      'SELECT * WHERE { ?s ?p ?o }',
      { kind: 'select' }
    )

    expect(result).toEqual({
      kind: 'bindings',
      variables: ['x'],
      bindings: [{ x: { type: 'literal', value: '1' } }]
    })
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(String(url)).toBe('http://virtuoso.test:8890/sparql')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      Accept: 'application/sparql-results+json',
      'Content-Type': 'application/sparql-query'
    })
    expect(init.body).toBe('SELECT * WHERE { ?s ?p ?o }')
  })

  it('keeps boolean results as booleans', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ boolean: false }))

    const result = await virtuosoSparqlTransport.execute('ASK { ?s ?p ?o }', {
      kind: 'ask'
    })

    expect(result).toEqual({ kind: 'boolean', value: false })
  })

  it('appends forwarded params to the endpoint URL', async () => {
    fetchMock.mockResolvedValue(jsonResponse(JSON_RESULT))

    await virtuosoSparqlTransport.execute('SELECT 1', {
      forwardParams: new URLSearchParams({ timeout: '0' })
    })

    const [url] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(url.searchParams.get('timeout')).toBe('0')
  })

  it('negotiates Turtle for construct and describe', async () => {
    fetchMock.mockResolvedValue(
      new Response('@prefix x: <urn:x> .', {
        status: 200,
        headers: { 'content-type': 'text/turtle' }
      })
    )

    const result = await virtuosoSparqlTransport.execute(
      'CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }',
      { kind: 'construct' }
    )

    expect(result).toEqual({
      kind: 'graph',
      value: '@prefix x: <urn:x> .',
      format: 'text/turtle'
    })
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(init.headers).toMatchObject({ Accept: 'text/turtle' })
  })

  it('treats update as a plain query and never sends the update content type', async () => {
    // Pinned current behavior: there is no update branch in this
    // transport. An update request is sent as application/sparql-query
    // and the upstream answer is parsed as SPARQL JSON results.
    fetchMock.mockResolvedValue(jsonResponse(JSON_RESULT))

    const result = await virtuosoSparqlTransport.execute(
      'INSERT DATA { <urn:s> <urn:p> <urn:o> }',
      { kind: 'update' }
    )

    expect(result.kind).toBe('bindings')
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(init.headers).toMatchObject({
      'Content-Type': 'application/sparql-query'
    })
  })

  it('throws the upstream body verbatim on a failed response', async () => {
    fetchMock.mockResolvedValue(
      new Response('Virtuoso: bad query', { status: 400 })
    )

    await expect(
      virtuosoSparqlTransport.execute('SELECT broken', { kind: 'select' })
    ).rejects.toThrow('Virtuoso: bad query')
  })

  it('falls back to the Virtuoso label when the error body is empty', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 502 }))

    await expect(
      virtuosoSparqlTransport.execute('SELECT 1', { kind: 'select' })
    ).rejects.toThrow('Virtuoso query failed with status 502')
  })

  it('rejects a non-JSON content type on a successful response', async () => {
    fetchMock.mockResolvedValue(
      new Response('<html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' }
      })
    )

    await expect(
      virtuosoSparqlTransport.execute('SELECT 1', { kind: 'select' })
    ).rejects.toThrow('Expected SPARQL JSON results but received text/html')
  })
})

describe('virtuoso transport timeouts', () => {
  it('raises SparqlTimeoutError when the request-level timeout fires', async () => {
    fetchMock.mockImplementation(
      (_url: URL, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new Error('This operation was aborted'))
          )
        })
    )

    await expect(
      virtuosoSparqlTransport.execute('SELECT 1', {
        kind: 'select',
        timeoutMs: 1100
      })
    ).rejects.toThrow(SparqlTimeoutError)
    await expect(
      virtuosoSparqlTransport.execute('SELECT 1', {
        kind: 'select',
        timeoutMs: 1100
      })
    ).rejects.toThrow('Query timed out after 1s')
  }, 10_000)

  it('falls back to the SPARQL_TIMEOUT_MS runtime default', async () => {
    fetchMock.mockResolvedValue(jsonResponse(JSON_RESULT))

    await virtuosoSparqlTransport.execute('SELECT 1', { kind: 'select' })

    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })
})

describe('virtuoso transport download and formats', () => {
  it('returns the upstream response unchanged with the format as Accept', async () => {
    const upstream = new Response('<urn:s> <urn:p> <urn:o> .', {
      status: 200,
      headers: { 'content-type': 'application/n-triples' }
    })
    fetchMock.mockResolvedValue(upstream)

    const response = await virtuosoSparqlTransport.download(
      'DESCRIBE <urn:s>',
      'application/n-triples',
      { kind: 'describe' }
    )

    expect(response).toBe(upstream)
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(init.headers).toEqual({
      Accept: 'application/n-triples',
      'Content-Type': 'application/sparql-query'
    })
  })

  it('offers all five graph formats for construct and describe', async () => {
    expect(virtuosoSparqlTransport.getDownloadFormats('construct')).toEqual([
      { label: 'Turtle', mime: 'text/turtle', extension: 'ttl' },
      { label: 'N-Triples', mime: 'application/n-triples', extension: 'nt' },
      { label: 'N-Quads', mime: 'application/n-quads', extension: 'nq' },
      { label: 'JSON-LD', mime: 'application/ld+json', extension: 'jsonld' },
      { label: 'RDF/XML', mime: 'application/rdf+xml', extension: 'rdf' }
    ])
  })

  it('offers tabular formats even for ask, update, and unknown kinds', async () => {
    // Pinned current difference from spec/qlever: only construct and
    // describe switch the format list; every other kind gets the
    // tabular list.
    expect(virtuosoSparqlTransport.getDownloadFormats('select')).toEqual([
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
    expect(virtuosoSparqlTransport.getDownloadFormats('ask')).toEqual(
      virtuosoSparqlTransport.getDownloadFormats('select')
    )
    expect(virtuosoSparqlTransport.getDownloadFormats('update')).toEqual(
      virtuosoSparqlTransport.getDownloadFormats('select')
    )
    expect(virtuosoSparqlTransport.getDownloadFormats('unknown')).toEqual(
      virtuosoSparqlTransport.getDownloadFormats('select')
    )
  })
})
