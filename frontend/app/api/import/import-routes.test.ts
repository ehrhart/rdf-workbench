import { NextRequest, NextResponse } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { requirePrincipal, unauthenticatedResponse } from '@/lib/api-auth'
import * as bulkLoadRoute from './bulk-load/route'
import * as cancelRoute from './cancel/route'
import * as importRoute from './route'
import * as snippetRoute from './snippet/route'
import * as urlRoute from './url/route'

/**
 * Characterization tests for the /api/import proxy routes. They pin the
 * behavior these handlers have TODAY, as a safety net for an upcoming
 * refactoring. Where the current behavior looks wrong (an upstream
 * non-JSON error body turning into a local 500, for example) the test
 * asserts that misbehavior on purpose, with a comment naming it.
 */

const ADAPTER_URL = 'http://adapter.test:50118'

vi.mock('@/lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-auth')>()
  return { ...actual, requirePrincipal: vi.fn() }
})

vi.mock('@/providers/virtuoso/config', () => ({
  getVirtuosoConfig: () => ({
    TRIPLESTORE_PROVIDER: 'virtuoso',
    SPARQL_ENDPOINT: 'http://virtuoso.test:8890/sparql',
    SPARQL_TIMEOUT_MS: 60_000,
    WORKBENCH_NAME: 'RDF Workbench',
    WORKBENCH_URL: 'http://workbench.test',
    RESOURCE_BASE_URI: 'http://workbench.test',
    WORKBENCH_DB_PATH: '/tmp/import-routes-unused.sqlite',
    NODE_ENV: 'test',
    BOOTSTRAP_ADMIN_USERNAME: 'admin',
    BOOTSTRAP_ADMIN_PASSWORD: 'unused-in-this-suite',
    VIRTUOSO_ADAPTER_URL: ADAPTER_URL,
    VIRTUOSO_ADAPTER_TOKEN: 'adapter-token-0123456789-0123456789-012345'
  })
}))

const principal = {
  id: 'user-1',
  username: 'tester',
  role: 'user' as const,
  mustChangePassword: false
}

const fetchMock = vi.fn()

const RUNTIME_CONFIG_ENV = {
  TRIPLESTORE_PROVIDER: 'qlever',
  SPARQL_ENDPOINT: 'http://virtuoso.test:8890/sparql',
  WORKBENCH_URL: 'http://workbench.test',
  RESOURCE_BASE_URI: 'http://workbench.test',
  WORKBENCH_DB_PATH: '/tmp/import-routes-unused.sqlite',
  BOOTSTRAP_ADMIN_USERNAME: 'admin',
  BOOTSTRAP_ADMIN_PASSWORD: 'unused-in-this-suite'
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  Object.assign(process.env, RUNTIME_CONFIG_ENV)
  vi.mocked(requirePrincipal).mockResolvedValue({ principal })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.mocked(requirePrincipal).mockReset()
})

function request(
  url: string,
  init: { method?: string; body?: string; origin?: string } = {}
): NextRequest {
  const headers: Record<string, string> = {}
  if (init.origin) headers.origin = init.origin
  return new NextRequest(`http://workbench.test${url}`, {
    method: init.method ?? 'GET',
    ...(init.body === undefined ? {} : { body: init.body }),
    headers
  })
}

function upstreamJson(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

function plainText(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/plain' }
  })
}

async function bodyOf(response: globalThis.Response): Promise<{
  error?: string
  [key: string]: unknown
}> {
  return (await response.json()) as {
    error?: string
    [key: string]: unknown
  }
}

describe('GET /api/import (jobs and status proxy)', () => {
  it('forwards the jobs list URL with the adapter token', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ jobs: [] }))

    const response = await importRoute.GET(request('/api/import'))

    expect(response.status).toBe(200)
    await expect(bodyOf(response)).resolves.toEqual({ jobs: [] })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${ADAPTER_URL}/api/import/jobs`)
    expect(init.method).toBeUndefined()
    expect(init.headers).toEqual({
      'X-Adapter-Token': 'adapter-token-0123456789-0123456789-012345'
    })
  })

  it('routes a jobId parameter to the status endpoint, URI-encoded', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ state: 1 }))

    await importRoute.GET(request('/api/import?jobId=a%7Cb%20c'))

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${ADAPTER_URL}/api/import/status/a%7Cb%20c`)
  })

  it('re-emits an upstream error status and body', async () => {
    fetchMock.mockResolvedValue(
      upstreamJson({ error: 'load list unavailable' }, 503)
    )

    const response = await importRoute.GET(request('/api/import'))

    expect(response.status).toBe(503)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'load list unavailable'
    })
  })

  it('re-emits the fallback copy when the upstream error body has no error field', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ detail: 'broken' }, 502))

    const response = await importRoute.GET(request('/api/import'))

    expect(response.status).toBe(502)
    await expect(bodyOf(response)).resolves.toEqual({
      error: "Couldn't load import jobs."
    })
  })

  it('answers 500 with the parse failure when the upstream error body is not JSON', async () => {
    // Pinned current misbehavior: a non-JSON upstream error body makes the
    // route report a local 500 (the JSON parse throws inside the same
    // try block) instead of re-emitting the upstream status.
    fetchMock.mockResolvedValue(plainText('upstream exploded', 502))

    const response = await importRoute.GET(request('/api/import'))

    expect(response.status).toBe(500)
    const body = await bodyOf(response)
    expect(body.error).toMatch(/JSON/i)
  })

  it('answers 401 from the principal guard without calling upstream', async () => {
    vi.mocked(requirePrincipal).mockResolvedValue({
      response: unauthenticatedResponse()
    })

    const response = await importRoute.GET(request('/api/import'))

    expect(response.status).toBe(401)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'Authentication required'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not check the origin on reads: a cross-origin GET still proxies', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ jobs: [] }))

    const response = await importRoute.GET(
      request('/api/import', { origin: 'http://evil.test' })
    )

    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('answers 503 when the auth adapter itself fails', async () => {
    vi.mocked(requirePrincipal).mockResolvedValue({
      response: new NextResponse(
        JSON.stringify({
          error: 'Authentication service is temporarily unavailable'
        }),
        { status: 503, headers: { 'content-type': 'application/json' } }
      )
    })

    const response = await importRoute.GET(request('/api/import'))

    expect(response.status).toBe(503)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/import', () => {
  it('forwards the DELETE with the encoded filename and the adapter token', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ deleted: true }))

    const response = await importRoute.DELETE(
      request('/api/import?filename=d ata.ttl', {
        method: 'DELETE',
        origin: 'http://workbench.test'
      })
    )

    expect(response.status).toBe(200)
    await expect(bodyOf(response)).resolves.toEqual({ deleted: true })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${ADAPTER_URL}/api/import/file/d%20ata.ttl`)
    expect(init.method).toBe('DELETE')
    expect(init.headers).toEqual({
      'X-Adapter-Token': 'adapter-token-0123456789-0123456789-012345'
    })
  })

  it('rejects a mutation with no Origin header at all, same as a foreign one', async () => {
    const response = await importRoute.DELETE(
      request('/api/import?filename=a.ttl', { method: 'DELETE' })
    )

    expect(response.status).toBe(403)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'Cross-origin mutations are not allowed'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('answers 400 without calling upstream when the filename is missing', async () => {
    const response = await importRoute.DELETE(
      request('/api/import', {
        method: 'DELETE',
        origin: 'http://workbench.test'
      })
    )

    expect(response.status).toBe(400)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'Filename is required.'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('re-emits an upstream error status and body', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ error: 'file is busy' }, 409))

    const response = await importRoute.DELETE(
      request('/api/import?filename=a.ttl', {
        method: 'DELETE',
        origin: 'http://workbench.test'
      })
    )

    expect(response.status).toBe(409)
    await expect(bodyOf(response)).resolves.toEqual({ error: 'file is busy' })
  })

  it('answers 500 with the parse failure when the upstream error body is not JSON', async () => {
    // Pinned current misbehavior, same as the GET route: the non-JSON
    // upstream error body becomes a local 500.
    fetchMock.mockResolvedValue(plainText('nope', 404))

    const response = await importRoute.DELETE(
      request('/api/import?filename=a.ttl', {
        method: 'DELETE',
        origin: 'http://workbench.test'
      })
    )

    expect(response.status).toBe(500)
    const body = await bodyOf(response)
    expect(body.error).toMatch(/JSON/i)
  })

  it('rejects a cross-origin mutation with 403 before auth and upstream', async () => {
    vi.mocked(requirePrincipal).mockResolvedValue({
      response: unauthenticatedResponse()
    })

    const response = await importRoute.DELETE(
      request('/api/import?filename=a.ttl', {
        method: 'DELETE',
        origin: 'http://evil.test'
      })
    )

    expect(response.status).toBe(403)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'Cross-origin mutations are not allowed'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('answers 401 from the principal guard without calling upstream', async () => {
    vi.mocked(requirePrincipal).mockResolvedValue({
      response: unauthenticatedResponse()
    })

    const response = await importRoute.DELETE(
      request('/api/import?filename=a.ttl', {
        method: 'DELETE',
        origin: 'http://workbench.test'
      })
    )

    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('POST /api/import/bulk-load', () => {
  it('forwards the filename and graph IRI as a JSON body with the adapter token', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ jobId: 'a.ttl|urn:g' }))

    const response = await bulkLoadRoute.POST(
      request('/api/import/bulk-load', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ filename: 'a.ttl', graphIri: 'urn:g' })
      })
    )

    expect(response.status).toBe(200)
    await expect(bodyOf(response)).resolves.toEqual({ jobId: 'a.ttl|urn:g' })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${ADAPTER_URL}/api/import/bulk-load`)
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'X-Adapter-Token': 'adapter-token-0123456789-0123456789-012345'
    })
    expect(JSON.parse(init.body as string)).toEqual({
      filename: 'a.ttl',
      graphIri: 'urn:g'
    })
  })

  it('answers 400 without calling upstream when filename or graph IRI is missing', async () => {
    const response = await bulkLoadRoute.POST(
      request('/api/import/bulk-load', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ filename: 'a.ttl' })
      })
    )

    expect(response.status).toBe(400)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'Filename and graph IRI are required.'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('re-emits an upstream error status and body', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ error: 'loader offline' }, 502))

    const response = await bulkLoadRoute.POST(
      request('/api/import/bulk-load', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ filename: 'a.ttl', graphIri: 'urn:g' })
      })
    )

    expect(response.status).toBe(502)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'loader offline'
    })
  })

  it('answers 500 with the parse failure when the upstream error body is not JSON', async () => {
    // Pinned current misbehavior, same as the GET route: the non-JSON
    // upstream error body becomes a local 500.
    fetchMock.mockResolvedValue(plainText('boom', 502))

    const response = await bulkLoadRoute.POST(
      request('/api/import/bulk-load', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ filename: 'a.ttl', graphIri: 'urn:g' })
      })
    )

    expect(response.status).toBe(500)
    const body = await bodyOf(response)
    expect(body.error).toMatch(/JSON/i)
  })

  it('rejects a cross-origin mutation with 403 before auth and upstream', async () => {
    const response = await bulkLoadRoute.POST(
      request('/api/import/bulk-load', {
        method: 'POST',
        origin: 'http://evil.test',
        body: JSON.stringify({ filename: 'a.ttl', graphIri: 'urn:g' })
      })
    )

    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('answers 401 from the principal guard without calling upstream', async () => {
    vi.mocked(requirePrincipal).mockResolvedValue({
      response: unauthenticatedResponse()
    })

    const response = await bulkLoadRoute.POST(
      request('/api/import/bulk-load', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ filename: 'a.ttl', graphIri: 'urn:g' })
      })
    )

    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('POST /api/import/cancel', () => {
  const props = { params: Promise.resolve({}) }

  it('takes the job ID from the request body and encodes it in the upstream URL', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ message: 'cancelled' }))

    const response = await cancelRoute.POST(
      request('/api/import/cancel', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ jobId: 'a.ttl|urn:g' })
      }),
      props
    )

    expect(response.status).toBe(200)
    await expect(bodyOf(response)).resolves.toEqual({ message: 'cancelled' })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${ADAPTER_URL}/api/import/cancel/a.ttl%7Curn%3Ag`)
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      'X-Adapter-Token': 'adapter-token-0123456789-0123456789-012345'
    })
    expect(init.body).toBeUndefined()
  })

  it('answers 400 without calling upstream when the job ID is missing', async () => {
    const response = await cancelRoute.POST(
      request('/api/import/cancel', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({})
      }),
      props
    )

    expect(response.status).toBe(400)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'Job ID is required.'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('treats an unparseable body as no job ID and answers 400', async () => {
    const response = await cancelRoute.POST(
      request('/api/import/cancel', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: 'not json'
      }),
      props
    )

    expect(response.status).toBe(400)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'Job ID is required.'
    })
  })

  it('falls back to the canned message when the upstream success body is not JSON', async () => {
    fetchMock.mockResolvedValue(plainText('ok'))

    const response = await cancelRoute.POST(
      request('/api/import/cancel', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ jobId: 'j1' })
      }),
      props
    )

    expect(response.status).toBe(200)
    await expect(bodyOf(response)).resolves.toEqual({
      message: 'Job cancelled'
    })
  })

  it('re-emits an upstream error status and body', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ error: 'already done' }, 409))

    const response = await cancelRoute.POST(
      request('/api/import/cancel', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ jobId: 'j1' })
      }),
      props
    )

    expect(response.status).toBe(409)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'already done'
    })
  })

  it('re-emits the fallback copy when the upstream error body is not JSON', async () => {
    // Unlike the GET and bulk-load routes, cancel tolerates a non-JSON
    // error body: it keeps the upstream status and swaps in its own copy.
    fetchMock.mockResolvedValue(plainText('gone', 404))

    const response = await cancelRoute.POST(
      request('/api/import/cancel', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ jobId: 'j1' })
      }),
      props
    )

    expect(response.status).toBe(404)
    await expect(bodyOf(response)).resolves.toEqual({
      error: "Couldn't cancel the job."
    })
  })

  it('rejects a cross-origin mutation with 403 before auth and upstream', async () => {
    const response = await cancelRoute.POST(
      request('/api/import/cancel', {
        method: 'POST',
        origin: 'http://evil.test',
        body: JSON.stringify({ jobId: 'j1' })
      }),
      props
    )

    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('answers 401 from the principal guard without calling upstream', async () => {
    vi.mocked(requirePrincipal).mockResolvedValue({
      response: unauthenticatedResponse()
    })

    const response = await cancelRoute.POST(
      request('/api/import/cancel', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ jobId: 'j1' })
      }),
      props
    )

    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('POST /api/import/snippet', () => {
  it('forwards the request body verbatim with the adapter token', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ ok: true }))
    const payload = {
      content: '<s> <p> <o> .',
      graphIri: 'urn:g',
      format: 'text/turtle'
    }

    const response = await snippetRoute.POST(
      request('/api/import/snippet', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify(payload)
      })
    )

    expect(response.status).toBe(200)
    await expect(bodyOf(response)).resolves.toEqual({ ok: true })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${ADAPTER_URL}/api/import/snippet`)
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'X-Adapter-Token': 'adapter-token-0123456789-0123456789-012345'
    })
    expect(JSON.parse(init.body as string)).toEqual(payload)
  })

  it('forwards extra unknown body fields unchanged', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ ok: true }))

    await snippetRoute.POST(
      request('/api/import/snippet', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ content: 'x', mystery: 42 })
      })
    )

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({
      content: 'x',
      mystery: 42
    })
  })

  it('re-emits the fallback copy when the upstream error body is not JSON', async () => {
    fetchMock.mockResolvedValue(plainText('bad snippet', 400))

    const response = await snippetRoute.POST(
      request('/api/import/snippet', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ content: 'x' })
      })
    )

    expect(response.status).toBe(400)
    await expect(bodyOf(response)).resolves.toEqual({
      error: "Couldn't import the snippet."
    })
  })

  it('re-emits an upstream error status and body', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ error: 'parse failed' }, 422))

    const response = await snippetRoute.POST(
      request('/api/import/snippet', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ content: 'x' })
      })
    )

    expect(response.status).toBe(422)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'parse failed'
    })
  })

  it('rejects a cross-origin mutation with 403 before auth and upstream', async () => {
    const response = await snippetRoute.POST(
      request('/api/import/snippet', {
        method: 'POST',
        origin: 'http://evil.test',
        body: JSON.stringify({ content: 'x' })
      })
    )

    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('answers 401 from the principal guard without calling upstream', async () => {
    vi.mocked(requirePrincipal).mockResolvedValue({
      response: unauthenticatedResponse()
    })

    const response = await snippetRoute.POST(
      request('/api/import/snippet', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ content: 'x' })
      })
    )

    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('POST /api/import/url', () => {
  it('forwards the request body verbatim with the adapter token', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ jobId: 'j9' }))
    const payload = { url: 'https://data.test/file.ttl', graphIri: 'urn:g' }

    const response = await urlRoute.POST(
      request('/api/import/url', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify(payload)
      })
    )

    expect(response.status).toBe(200)
    await expect(bodyOf(response)).resolves.toEqual({ jobId: 'j9' })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${ADAPTER_URL}/api/import/url`)
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'X-Adapter-Token': 'adapter-token-0123456789-0123456789-012345'
    })
    expect(JSON.parse(init.body as string)).toEqual(payload)
  })

  it('re-emits an upstream error status and body', async () => {
    fetchMock.mockResolvedValue(upstreamJson({ error: 'fetch failed' }, 504))

    const response = await urlRoute.POST(
      request('/api/import/url', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ url: 'https://data.test/file.ttl' })
      })
    )

    expect(response.status).toBe(504)
    await expect(bodyOf(response)).resolves.toEqual({
      error: 'fetch failed'
    })
  })

  it('re-emits the fallback copy when the upstream error body is not JSON', async () => {
    fetchMock.mockResolvedValue(plainText('timeout upstream', 504))

    const response = await urlRoute.POST(
      request('/api/import/url', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ url: 'https://data.test/file.ttl' })
      })
    )

    expect(response.status).toBe(504)
    await expect(bodyOf(response)).resolves.toEqual({
      error: "Couldn't import from the URL."
    })
  })

  it('rejects a cross-origin mutation with 403 before auth and upstream', async () => {
    const response = await urlRoute.POST(
      request('/api/import/url', {
        method: 'POST',
        origin: 'http://evil.test',
        body: JSON.stringify({ url: 'https://data.test/file.ttl' })
      })
    )

    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('answers 401 from the principal guard without calling upstream', async () => {
    vi.mocked(requirePrincipal).mockResolvedValue({
      response: unauthenticatedResponse()
    })

    const response = await urlRoute.POST(
      request('/api/import/url', {
        method: 'POST',
        origin: 'http://workbench.test',
        body: JSON.stringify({ url: 'https://data.test/file.ttl' })
      })
    )

    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
