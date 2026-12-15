/**
 * Single clipboard write path for the client: rejects when the async
 * clipboard API is unavailable or the write fails, so each caller keeps
 * its own success and error copy.
 */
export async function copyToClipboard(text: string): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    throw new Error('Clipboard API unavailable')
  }
  await navigator.clipboard.writeText(text)
}
