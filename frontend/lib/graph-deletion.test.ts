import { describe, expect, it, vi } from 'vitest'

import { deleteGraphWithProgress, pollUntilGraphEmpty } from './graph-deletion'

const noopSleep = () => Promise.resolve()

describe('pollUntilGraphEmpty', () => {
  it('resolves once the graph reports zero triples', async () => {
    const onProgress = vi.fn()
    const counts = [42, 17, 0]
    const getCount = vi.fn(() => Promise.resolve(counts.shift() ?? 0))

    await expect(
      pollUntilGraphEmpty({
        uri: 'urn:demo',
        getCount,
        onProgress,
        sleep: noopSleep
      })
    ).resolves.toBeUndefined()

    expect(getCount).toHaveBeenCalledTimes(3)
    expect(onProgress).toHaveBeenLastCalledWith({ remaining: 0 })
  })

  it('throws the store error after repeated count failures', async () => {
    const getCount = vi.fn(() =>
      Promise.reject(new Error('fetch failed: store unreachable'))
    )

    await expect(
      pollUntilGraphEmpty({
        uri: 'urn:demo',
        getCount,
        maxAttempts: 240,
        maxConsecutiveFailures: 3,
        sleep: noopSleep
      })
    ).rejects.toThrow('fetch failed: store unreachable')

    expect(getCount).toHaveBeenCalledTimes(3)
  })

  it('keeps polling through a single transient failure', async () => {
    const counts: Array<Promise<number>> = [
      Promise.reject(new Error('transient')),
      Promise.resolve(9),
      Promise.resolve(0)
    ]
    const getCount = vi.fn(() => counts.shift() ?? Promise.resolve(0))

    await expect(
      pollUntilGraphEmpty({
        uri: 'urn:demo',
        getCount,
        maxConsecutiveFailures: 3,
        sleep: noopSleep
      })
    ).resolves.toBeUndefined()

    expect(getCount).toHaveBeenCalledTimes(3)
  })

  it('throws when attempts are exhausted while the graph still has triples', async () => {
    const getCount = vi.fn(() => Promise.resolve(5))

    await expect(
      pollUntilGraphEmpty({
        uri: 'urn:demo',
        getCount,
        maxAttempts: 4,
        sleep: noopSleep
      })
    ).rejects.toThrow('still contains data')

    expect(getCount).toHaveBeenCalledTimes(4)
  })
})

describe('deleteGraphWithProgress', () => {
  it('refreshes the estimate with a live count and reports deletion progress', async () => {
    const onProgress = vi.fn()
    const counts = [42, 0]
    const getGraphTripleCount = vi.fn(() =>
      Promise.resolve(counts.shift() ?? 0)
    )
    const deleteGraph = vi.fn(() => Promise.resolve())

    await deleteGraphWithProgress({
      uri: 'urn:demo',
      deleteGraph,
      getGraphTripleCount,
      initialEstimate: 10,
      onProgress,
      sleep: noopSleep
    })

    expect(onProgress).toHaveBeenNthCalledWith(1, {
      initial: 42,
      remaining: 42
    })
    expect(onProgress).toHaveBeenLastCalledWith({ initial: 42, remaining: 0 })
    expect(deleteGraph).toHaveBeenCalledWith('urn:demo')
  })

  it('keeps the stale estimate when the live count fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onProgress = vi.fn()
    const counts: Array<Promise<number>> = [
      Promise.reject(new Error('count failed')),
      Promise.resolve(0)
    ]
    const getGraphTripleCount = vi.fn(
      () => counts.shift() ?? Promise.resolve(0)
    )
    const deleteGraph = vi.fn(() => Promise.resolve())

    await deleteGraphWithProgress({
      uri: 'urn:demo',
      deleteGraph,
      getGraphTripleCount,
      initialEstimate: 7,
      onProgress,
      sleep: noopSleep
    })

    expect(onProgress).toHaveBeenNthCalledWith(1, {
      initial: 7,
      remaining: 7
    })
    expect(onProgress).toHaveBeenLastCalledWith({ initial: 7, remaining: 0 })
    expect(warn).toHaveBeenCalled()
  })

  it('stops before polling when the delete call itself fails', async () => {
    const getGraphTripleCount = vi.fn(() => Promise.resolve(5))
    const deleteGraph = vi.fn(() => Promise.reject(new Error('delete refused')))

    await expect(
      deleteGraphWithProgress({
        uri: 'urn:demo',
        deleteGraph,
        getGraphTripleCount,
        sleep: noopSleep
      })
    ).rejects.toThrow('delete refused')

    expect(getGraphTripleCount).toHaveBeenCalledTimes(1)
  })

  it('surfaces the poll timeout when the graph never empties', async () => {
    const getGraphTripleCount = vi.fn(() => Promise.resolve(5))
    const deleteGraph = vi.fn(() => Promise.resolve())

    await expect(
      deleteGraphWithProgress({
        uri: 'urn:demo',
        deleteGraph,
        getGraphTripleCount,
        maxAttempts: 2,
        sleep: noopSleep
      })
    ).rejects.toThrow('still contains data')
  })
})
