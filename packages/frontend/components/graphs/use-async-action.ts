'use client'

import { useCallback, useState } from 'react'

export type AsyncDialogStatus = 'confirm' | 'busy' | 'done' | 'error'

export interface AsyncDialogState {
  open: boolean
  status: AsyncDialogStatus
  error?: string
}

export interface AsyncActionRunOptions {
  /** Error message used when the thrown error carries no message. */
  fallbackError?: string
  onError?: (error: unknown) => void
  onSuccess?: () => void
}

/**
 * One shared state machine for confirm-then-run dialogs: a run flips the
 * status through busy to done, or to error with the thrown error's message.
 */
export function useAsyncAction() {
  const [state, setState] = useState<AsyncDialogState>({
    open: false,
    status: 'confirm',
    error: undefined
  })

  const open = useCallback(() => {
    setState({ open: true, status: 'confirm', error: undefined })
  }, [])

  const close = useCallback(() => {
    setState({ open: false, status: 'confirm', error: undefined })
  }, [])

  const run = useCallback(
    async (task: () => Promise<void>, options?: AsyncActionRunOptions) => {
      setState((prev) => ({ ...prev, status: 'busy', error: undefined }))

      try {
        await task()
        options?.onSuccess?.()
        setState((prev) => ({ ...prev, status: 'done' }))
      } catch (error) {
        options?.onError?.(error)
        const detail =
          error instanceof Error && error.message ? error.message : undefined
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: detail ?? options?.fallbackError
        }))
      }
    },
    []
  )

  return { state, open, close, run }
}
