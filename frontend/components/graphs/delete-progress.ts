export interface DeleteGraphProgress {
  initial?: number
  remaining?: number
}

export interface DeleteProgressTotals {
  initial: number
  remaining: number
}

export const shortGraphName = (uri: string): string => {
  const local = uri.split(/[/#:]/).filter(Boolean).pop() ?? uri
  return local.length > 40 ? `${local.slice(0, 37)}…` : local
}

export const calculateTotals = (
  perGraph: Record<string, DeleteGraphProgress>
): DeleteProgressTotals => {
  return Object.values(perGraph).reduce<DeleteProgressTotals>(
    (acc, entry) => {
      const initial = Number.isFinite(entry.initial)
        ? (entry.initial as number)
        : 0
      const remainingCandidate = entry.remaining ?? entry.initial ?? 0
      const remaining =
        typeof remainingCandidate === 'number'
          ? Math.max(remainingCandidate, 0)
          : 0

      return {
        initial: acc.initial + initial,
        remaining: acc.remaining + remaining
      }
    },
    { initial: 0, remaining: 0 }
  )
}

export const progressPercent = (done: number, total: number): number =>
  Math.min(100, Math.round((done / total) * 100))

/** Overall deletion percentage; 100 when no initial count is known yet. */
export const overallProgressPercent = (
  totalInitial: number,
  totalRemaining: number
): number =>
  totalInitial > 0
    ? progressPercent(totalInitial - totalRemaining, totalInitial)
    : 100

/**
 * Per-graph deletion percentage. Undefined while the initial count is unknown
 * and the graph has not reached zero triples.
 */
export const perGraphProgressPercent = (
  initial: number | undefined,
  remaining: number | undefined
): number | undefined => {
  if (typeof initial === 'number' && initial > 0) {
    return Math.max(
      0,
      progressPercent(initial - (remaining ?? initial), initial)
    )
  }
  if (remaining === 0) return 100
  return undefined
}
