'use client'

/**
 * Shared client-side HTTP helpers. Each error-message policy stays a
 * distinct helper on purpose: `parseError` falls back to the response's
 * statusText, while `readJsonOrThrow` appends the numeric status to the
 * caller's fallback. Callers pick the policy that matches their endpoint.
 */

const extractMessage = (payload: unknown, fallback: string): string => {
  if (payload && typeof payload === 'object') {
    const maybeRecord = payload as Record<string, unknown>

    if (typeof maybeRecord.error === 'string' && maybeRecord.error.length > 0) {
      return maybeRecord.error
    }

    if (
      typeof maybeRecord.message === 'string' &&
      maybeRecord.message.length > 0
    ) {
      return maybeRecord.message
    }
  }

  return fallback
}

export function readJsonOrThrow<T>(
  response: Response,
  fallbackMessage: string
): Promise<T> {
  return response.json().then((data) => {
    if (!response.ok) {
      const errorMessage = extractMessage(
        data,
        `${fallbackMessage} The server responded with status ${response.status}.`
      )
      throw new Error(errorMessage)
    }
    return data as T
  })
}

export const parseError = async (response: Response): Promise<string> => {
  try {
    const data = (await response.json()) as { error?: string }
    if (data?.error) return data.error
  } catch (error) {
    console.warn('Failed to parse saved query error payload', error)
  }

  return response.statusText || 'Unexpected error'
}

export const handleResponse = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    throw new Error(await parseError(response))
  }
  return (await response.json()) as T
}

export const normalizeError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error))

export const downloadBlob = (content: Blob, filename: string): void => {
  const url = URL.createObjectURL(content)

  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
