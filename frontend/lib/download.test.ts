import { afterEach, describe, expect, it, vi } from 'vitest'

import { downloadViaSavePicker } from './download'

interface DomStub {
  anchorClick: ReturnType<typeof vi.fn>
  anchorRemove: ReturnType<typeof vi.fn>
  appended: ReturnType<typeof vi.fn>
  removed: ReturnType<typeof vi.fn>
  createObjectURL: ReturnType<typeof vi.fn>
  revokeObjectURL: ReturnType<typeof vi.fn>
}

const stubDom = (options: { showSaveFilePicker?: unknown } = {}): DomStub => {
  const stub: DomStub = {
    anchorClick: vi.fn(),
    anchorRemove: vi.fn(),
    appended: vi.fn(),
    removed: vi.fn(),
    createObjectURL: vi.fn(() => 'blob:stub'),
    revokeObjectURL: vi.fn()
  }

  const anchor = {
    href: '',
    download: '',
    click: stub.anchorClick,
    remove: stub.anchorRemove
  }

  vi.stubGlobal(
    'window',
    options.showSaveFilePicker === undefined
      ? {}
      : { showSaveFilePicker: options.showSaveFilePicker }
  )
  vi.stubGlobal('document', {
    createElement: vi.fn(() => anchor),
    body: { appendChild: stub.appended, removeChild: stub.removed }
  })
  vi.stubGlobal('URL', {
    createObjectURL: stub.createObjectURL,
    revokeObjectURL: stub.revokeObjectURL
  })

  return stub
}

afterEach(() => {
  vi.unstubAllGlobals()
})

const okResponse = (overrides: Partial<Response> = {}): Response =>
  ({
    ok: true,
    body: null,
    blob: () => Promise.resolve(new Blob(['data'])),
    ...overrides
  }) as unknown as Response

describe('downloadViaSavePicker', () => {
  it('pipes the response body into the picked file handle', async () => {
    const writable = {}
    const pipeTo = vi.fn(() => Promise.resolve())
    const createWritable = vi.fn(() => Promise.resolve(writable))
    const stub = stubDom({
      showSaveFilePicker: vi.fn(() => Promise.resolve({ createWritable }))
    })
    const fetcher = vi.fn(() =>
      Promise.resolve(
        okResponse({ body: { pipeTo } as unknown as ReadableStream })
      )
    )
    const onStart = vi.fn()

    const outcome = await downloadViaSavePicker({
      filename: 'graph.ttl',
      fetcher,
      onStart
    })

    expect(outcome).toBe('saved')
    expect(fetcher).toHaveBeenCalledWith(expect.any(AbortSignal))
    expect(createWritable).toHaveBeenCalledTimes(1)
    expect(pipeTo).toHaveBeenCalledWith(writable)
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(stub.anchorClick).not.toHaveBeenCalled()
  })

  it('falls back to an anchor download with a revoked object URL', async () => {
    const stub = stubDom()
    const fetcher = vi.fn(() => Promise.resolve(okResponse()))

    const outcome = await downloadViaSavePicker({
      filename: 'graph.ttl',
      fetcher
    })

    expect(outcome).toBe('saved')
    expect(stub.createObjectURL).toHaveBeenCalledTimes(1)
    expect(stub.anchorClick).toHaveBeenCalledTimes(1)
    expect(stub.anchorRemove).toHaveBeenCalledTimes(1)
    expect(stub.revokeObjectURL).toHaveBeenCalledWith('blob:stub')
  })

  it('reports a picker cancellation without fetching', async () => {
    stubDom({
      showSaveFilePicker: vi.fn(() =>
        Promise.reject(new DOMException('user closed', 'AbortError'))
      )
    })
    const fetcher = vi.fn()
    const onError = vi.fn()

    const outcome = await downloadViaSavePicker({
      filename: 'graph.ttl',
      fetcher,
      onError
    })

    expect(outcome).toBe('picker-cancelled')
    expect(fetcher).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()
  })

  it('falls back to the blob path when the picker fails for another reason', async () => {
    const stub = stubDom({
      showSaveFilePicker: vi.fn(() =>
        Promise.reject(new Error('no permission'))
      )
    })
    const fetcher = vi.fn(() => Promise.resolve(okResponse()))

    const outcome = await downloadViaSavePicker({
      filename: 'graph.ttl',
      fetcher
    })

    expect(outcome).toBe('saved')
    expect(stub.revokeObjectURL).toHaveBeenCalledTimes(1)
  })

  it('reports failed responses through onError', async () => {
    const stub = stubDom()
    const onError = vi.fn()
    const fetcher = vi.fn(() =>
      Promise.resolve(
        okResponse({
          ok: false,
          text: () => Promise.resolve('store said no')
        }) as unknown as Response
      )
    )

    const outcome = await downloadViaSavePicker({
      filename: 'graph.ttl',
      fetcher,
      onError
    })

    expect(outcome).toBe('failed')
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0]).toBeInstanceOf(Error)
    expect((onError.mock.calls[0][0] as Error).message).toBe('store said no')
    expect(stub.anchorClick).not.toHaveBeenCalled()
  })

  it('reports a fetch abort separately from other failures', async () => {
    stubDom()
    const onError = vi.fn()
    const fetcher = vi.fn(() =>
      Promise.reject(new DOMException('cancelled', 'AbortError'))
    )

    const outcome = await downloadViaSavePicker({
      filename: 'graph.ttl',
      fetcher,
      onError
    })

    expect(outcome).toBe('aborted')
    expect(onError).not.toHaveBeenCalled()
  })

  it('hands onStart a handle that aborts the fetch signal', async () => {
    stubDom()
    let observed: AbortSignal | undefined
    let triggerAbort: (() => void) | undefined

    const fetcher = vi.fn((signal: AbortSignal) => {
      observed = signal
      return new Promise<Response>((_, reject) => {
        signal.addEventListener('abort', () =>
          reject(new DOMException('cancelled', 'AbortError'))
        )
      })
    })

    const pending = downloadViaSavePicker({
      filename: 'graph.ttl',
      fetcher,
      onStart: (abort) => (triggerAbort = abort)
    })

    await Promise.resolve()
    triggerAbort?.()
    const outcome = await pending

    expect(outcome).toBe('aborted')
    expect(observed?.aborted).toBe(true)
  })
})
