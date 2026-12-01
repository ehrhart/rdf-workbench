const POLL_INTERVAL_MS = 900
const MAX_POLL_ATTEMPTS = 240
const MAX_CONSECUTIVE_FAILURES = 3

const defaultSleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms))

export interface GraphDeletionProgress {
  remaining: number
}

export interface PollUntilGraphEmptyOptions {
  uri: string
  getCount: (uri: string) => Promise<number>
  onProgress?: (progress: GraphDeletionProgress) => void
  intervalMs?: number
  maxAttempts?: number
  maxConsecutiveFailures?: number
  sleep?: (ms: number) => Promise<void>
}

export async function pollUntilGraphEmpty(
  options: PollUntilGraphEmptyOptions
): Promise<void> {
  const { uri, getCount, onProgress } = options
  const intervalMs = options.intervalMs ?? POLL_INTERVAL_MS
  const maxAttempts = options.maxAttempts ?? MAX_POLL_ATTEMPTS
  const maxConsecutiveFailures =
    options.maxConsecutiveFailures ?? MAX_CONSECUTIVE_FAILURES
  const sleep = options.sleep ?? defaultSleep

  let lastError: unknown
  let consecutiveFailures = 0

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    await sleep(intervalMs)

    try {
      const remaining = await getCount(uri)
      consecutiveFailures = 0
      onProgress?.({ remaining })

      if (remaining === 0) return
    } catch (error) {
      lastError = error
      consecutiveFailures += 1
      console.warn(`Unable to poll triple count for graph ${uri}`, error)

      if (consecutiveFailures >= maxConsecutiveFailures) {
        throw lastError
      }
    }
  }

  throw new Error(
    `Graph deletion did not finish. ${uri} still contains data. Retry the deletion.`
  )
}

export interface DeleteGraphWithProgressOptions {
  uri: string
  deleteGraph: (uri: string) => Promise<void>
  getGraphTripleCount: (uri: string) => Promise<number>
  /** A stale triple count to show until the live count arrives. */
  initialEstimate?: number
  onProgress?: (progress: { initial?: number; remaining?: number }) => void
  /** Polling knobs, forwarded to pollUntilGraphEmpty (mainly for tests). */
  intervalMs?: number
  maxAttempts?: number
  maxConsecutiveFailures?: number
  sleep?: (ms: number) => Promise<void>
}

/**
 * Deletes one graph while reporting progress: refreshes the initial estimate
 * with a live count, deletes, then polls until the graph is empty.
 */
export async function deleteGraphWithProgress(
  options: DeleteGraphWithProgressOptions
): Promise<void> {
  const { uri, onProgress } = options
  const deleteGraphAction = options.deleteGraph
  let initialEstimate = options.initialEstimate

  try {
    const liveCount = await options.getGraphTripleCount(uri)
    if (Number.isFinite(liveCount)) {
      initialEstimate = liveCount
    }
  } catch (error) {
    console.warn('Unable to fetch triple count for graph', uri, error)
  }

  onProgress?.({ initial: initialEstimate, remaining: initialEstimate })

  await deleteGraphAction(uri)

  await pollUntilGraphEmpty({
    uri,
    getCount: options.getGraphTripleCount,
    onProgress: (progress) =>
      onProgress?.({
        initial: initialEstimate,
        remaining: progress.remaining
      }),
    intervalMs: options.intervalMs,
    maxAttempts: options.maxAttempts,
    maxConsecutiveFailures: options.maxConsecutiveFailures,
    sleep: options.sleep
  })
}
