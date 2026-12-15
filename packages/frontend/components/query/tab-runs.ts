export interface TabRunState<TResults = unknown> {
  results: TResults | null
  error: Error | null
  loading: boolean
  startedAt?: number
  lastQuery?: string
  duration?: number
}

export type TabRuns<TResults = unknown> = Record<string, TabRunState<TResults>>

export const emptyTabRun = <T>(): TabRunState<T> => ({
  results: null,
  error: null,
  loading: false
})

export const startTabRun = <T>(
  runs: TabRuns<T>,
  tabId: string,
  startedAt: number
): TabRuns<T> => ({
  ...runs,
  [tabId]: {
    ...(runs[tabId] ?? emptyTabRun<T>()),
    loading: true,
    startedAt,
    error: null
  }
})

export interface TabRunOutcome<T> {
  data: T | null
  error: Error | null
  duration: number
  query: string
}

export const finishTabRun = <T>(
  runs: TabRuns<T>,
  tabId: string,
  outcome: TabRunOutcome<T>
): TabRuns<T> => {
  const run = runs[tabId] ?? emptyTabRun<T>()

  if (outcome.error) {
    return {
      ...runs,
      [tabId]: {
        ...run,
        loading: false,
        startedAt: undefined,
        results: outcome.data,
        error: outcome.error
      }
    }
  }

  return {
    ...runs,
    [tabId]: {
      ...run,
      loading: false,
      startedAt: undefined,
      results: outcome.data,
      error: null,
      lastQuery: outcome.query,
      duration: outcome.duration
    }
  }
}

export const abortTabRun = <T>(
  runs: TabRuns<T>,
  tabId: string,
  error: Error
): TabRuns<T> => {
  const run = runs[tabId] ?? emptyTabRun<T>()

  return {
    ...runs,
    [tabId]: { ...run, loading: false, startedAt: undefined, error }
  }
}

export const setTabRunError = <T>(
  runs: TabRuns<T>,
  tabId: string,
  error: Error
): TabRuns<T> => {
  const run = runs[tabId] ?? emptyTabRun<T>()

  return { ...runs, [tabId]: { ...run, error } }
}
