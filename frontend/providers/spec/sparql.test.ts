import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SparqlTimeoutError } from '@/lib/sparql/errors'
import { createSpecSparqlTransport } from './sparql'

/**
 * Characterization tests for the generic SPARQL transport. They pin the
 * contract it has TODAY: raw query body, update-kind branch, error shapes,
 * and graph-format negotiation.
 */

const ENDPOINT = 'http://sparql.test:8830/sparql'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function transport() {
  return createSpecSparqlTransport({
    resolveConnection: () => ({
      label: 'Spec endpoint',
      endpoint: ENDPOINT,
      timeoutMs: 1100
    })
  })
}

const JSON_RESULT = {
  head: { vars: ['x'] },
  results: {
    bindings: [
      {
        x: {
          type: 'typed-literal',
          value: '1',
          datatype: 'http://www.w3.org/2001/XMLSchema#integer'
        }
      }
    ]
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/sparql-results+json' }
  })
}

describe('spec transport execute', () => {
  it('POSTs the raw query with the SPARQL query content type and JSON accept', async () => {
    fetchMock.mockResolvedValue(jsonResponse(JSON_RESULT))

    const result = await transport().execute('SELECT * WHERE { ?s ?p ?o }', {
      kind: 'select'
    })

    expect(result).toEqual({
      kind: 'bindings',
      variables: ['x'],
      bindings: [
        {
          x: {
            type: 'literal',
            value: '1',
            datatype: 'http://www.w3.org/2001/XMLSchema#integer'
          }
        }
      ]
    })
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(String(url)).toBe(ENDPOINT)
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      Accept: 'application/sparql-results+json',
      'Content-Type': 'application/sparql-query'
    })
    expect(init.body).toBe('SELECT * WHERE { ?s ?p ?o }')
  })

  it('keeps boolean results as booleans', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ boolean: true }))

    const result = await transport().execute('ASK { ?s ?p ?o }', {
      kind: 'ask'
    })

    expect(result).toEqual({ kind: 'boolean', value: true })
  })

  it('appends forwarded params to the endpoint URL, not the body', async () => {
    fetchMock.mockResolvedValue(jsonResponse(JSON_RESULT))
    const forwardParams = new URLSearchParams({ 'using-graph-uri': 'urn:g' })

    await transport().execute('SELECT 1', { forwardParams })

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(url.searchParams.get('using-graph-uri')).toBe('urn:g')
    expect(init.body).toBe('SELECT 1')
  })

  it('negotiates Turtle for construct and returns a graph result', async () => {
    fetchMock.mockResolvedValue(
      new Response('@prefix x: <urn:x> .', {
        status: 200,
        headers: { 'content-type': 'text/turtle' }
      })
    )

    const result = await transport().execute(
      'CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }',
      {
        kind: 'construct'
      }
    )

    expect(result).toEqual({
      kind: 'graph',
      value: '@prefix x: <urn:x> .',
      format: 'text/turtle'
    })
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(init.headers).toEqual({
      Accept: 'text/turtle',
      'Content-Type': 'application/sparql-query'
    })
  })

  it('routes describe through the same graph branch', async () => {
    fetchMock.mockResolvedValue(
      new Response('<urn:s> <urn:p> <urn:o> .', {
        status: 200,
        headers: { 'content-type': 'text/turtle' }
      })
    )

    const result = await transport().execute('DESCRIBE <urn:s>', {
      kind: 'describe'
    })

    expect(result).toEqual({
      kind: 'graph',
      value: '<urn:s> <urn:p> <urn:o> .',
      format: 'text/turtle'
    })
  })

  it('sends the update content type for updates and answers boolean true without parsing the body', async () => {
    fetchMock.mockResolvedValue(
      new Response('Update succeeded.', { status: 200 })
    )

    const result = await transport().execute(
      'INSERT DATA { <urn:s> <urn:p> <urn:o> }',
      {
        kind: 'update'
      }
    )

    expect(result).toEqual({ kind: 'boolean', value: true })
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(init.headers).toEqual({
      Accept: 'application/sparql-results+json',
      'Content-Type': 'application/sparql-update'
    })
  })

  it('throws the upstream body verbatim on a failed response', async () => {
    fetchMock.mockResolvedValue(
      new Response('SPARQL syntax error at line 1', { status: 400 })
    )

    await expect(
      transport().execute('SELECT broken', { kind: 'select' })
    ).rejects.toThrow('SPARQL syntax error at line 1')
  })

  it('falls back to the label and status when the error body is empty', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 500 }))

    await expect(
      transport().execute('SELECT 1', { kind: 'select' })
    ).rejects.toThrow('Spec endpoint query failed with status 500')
  })

  it('rejects a non-JSON content type on a successful response', async () => {
    fetchMock.mockResolvedValue(
      new Response('<html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' }
      })
    )

    await expect(
      transport().execute('SELECT 1', { kind: 'select' })
    ).rejects.toThrow('Expected SPARQL JSON results but received text/html')
  })

  it('names the missing content type explicitly', async () => {
    // undici stamps a default text/plain type on body responses, so the
    // empty branch is reachable only via an explicitly empty header.
    fetchMock.mockResolvedValue(
      new Response('plain', { status: 200, headers: { 'content-type': '' } })
    )

    await expect(
      transport().execute('SELECT 1', { kind: 'select' })
    ).rejects.toThrow(
      'Expected SPARQL JSON results but received no content type'
    )
  })
})

describe('spec transport timeouts and cancellation', () => {
  it('raises SparqlTimeoutError when the connection timeout fires', async () => {
    fetchMock.mockImplementation(
      (_url: URL, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new Error('This operation was aborted'))
          )
        })
    )

    await expect(
      transport().execute('SELECT 1', { kind: 'select' })
    ).rejects.toThrow(SparqlTimeoutError)
    await expect(
      transport().execute('SELECT 1', { kind: 'select' })
    ).rejects.toThrow('Query timed out after 1s')
  }, 10_000)

  it('propagates a network failure that is not a timeout', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed: unreachable'))

    await expect(
      transport().execute('SELECT 1', { kind: 'select' })
    ).rejects.toThrow('fetch failed: unreachable')
  })

  it('skips the timer entirely when timeoutMs is 0', async () => {
    fetchMock.mockResolvedValue(jsonResponse(JSON_RESULT))
    const custom = createSpecSparqlTransport({
      resolveConnection: () => ({
        label: 'Spec endpoint',
        endpoint: ENDPOINT,
        timeoutMs: 0
      })
    })

    await custom.execute('SELECT 1', { kind: 'select' })

    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(init.signal).toBeUndefined()
  })
})

describe('spec transport download and formats', () => {
  it('returns the upstream response unchanged with the format as Accept', async () => {
    const upstream = new Response('@prefix x: <urn:x> .', {
      status: 200,
      headers: { 'content-type': 'text/turtle' }
    })
    fetchMock.mockResolvedValue(upstream)

    const response = await transport().download(
      'CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }',
      'text/turtle',
      { kind: 'construct' }
    )

    expect(response).toBe(upstream)
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(String(url)).toBe(ENDPOINT)
    expect(init.headers).toEqual({
      Accept: 'text/turtle',
      'Content-Type': 'application/sparql-query'
    })
  })

  it('offers exactly three graph formats for construct and describe', async () => {
    const t = transport()
    expect(t.getDownloadFormats('construct')).toEqual([
      { label: 'Turtle', mime: 'text/turtle', extension: 'ttl' },
      { label: 'N-Triples', mime: 'application/n-triples', extension: 'nt' },
      { label: 'RDF/XML', mime: 'application/rdf+xml', extension: 'rdf' }
    ])
    expect(t.getDownloadFormats('describe')).toEqual(
      t.getDownloadFormats('construct')
    )
  })

  it('offers the tabular formats for select', async () => {
    expect(transport().getDownloadFormats('select')).toEqual([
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
  })

  it('offers no formats for ask, update, and unknown kinds', async () => {
    const t = transport()
    expect(t.getDownloadFormats('ask')).toEqual([])
    expect(t.getDownloadFormats('update')).toEqual([])
    expect(t.getDownloadFormats('unknown')).toEqual([])
  })
})
