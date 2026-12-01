'use client'

/**
 * File-System-Access download plumbing shared by the export flows: pipes the
 * response body into a picked file handle, or falls back to a blob download
 * that revokes its object URL.
 */

export interface FileSystemFileHandle {
  createWritable(): Promise<WritableStream<Uint8Array>>
}

interface SaveFilePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string
  }) => Promise<FileSystemFileHandle>
}

export type SavePickerOutcome =
  | 'saved'
  | 'picker-cancelled'
  | 'aborted'
  | 'failed'

export interface DownloadViaSavePickerOptions {
  filename: string
  /** Performs the actual download request; receives the abort signal. */
  fetcher: (signal: AbortSignal) => Promise<Response>
  /** Called just before the fetch, with the abort handle for a cancel action. */
  onStart?: (abort: () => void) => void
  /** Called with fetch or write failures other than an abort. */
  onError?: (error: unknown) => void
}

export async function downloadViaSavePicker(
  options: DownloadViaSavePickerOptions
): Promise<SavePickerOutcome> {
  const { filename, fetcher } = options

  let fallbackToBlob = false
  let fileHandle: FileSystemFileHandle | undefined

  // The save-file picker must be requested within the click gesture while
  // transient user activation is still valid; deferring it loses permission.
  const pickerWindow = window as SaveFilePickerWindow
  if ('showSaveFilePicker' in pickerWindow) {
    try {
      fileHandle = await pickerWindow.showSaveFilePicker?.({
        suggestedName: filename
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'picker-cancelled'
      }
      fallbackToBlob = true
    }
  } else {
    fallbackToBlob = true
  }

  const controller = new AbortController()
  options.onStart?.(() => controller.abort())

  try {
    const response = await fetcher(controller.signal)
    if (!response.ok)
      throw new Error((await response.text()) || 'Export failed')

    if (!fallbackToBlob && fileHandle && response.body) {
      const writable = await fileHandle.createWritable()
      await response.body.pipeTo(writable)
    } else {
      const url = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    }

    return 'saved'
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return 'aborted'
    }
    options.onError?.(error)
    return 'failed'
  }
}
