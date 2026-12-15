// The sys_stat BIF slots for the file, page and buffer figures return empty
// strings or 0 on Virtuoso Open Source 07.20.3242, so the monitor sources
// them from the text that status() returns instead.

export const statusSourcedVariables: ReadonlySet<string> = new Set([
  'st_db_file_size',
  'st_db_pages',
  'st_db_free_pages',
  'st_db_buffers',
  'st_db_used_buffers',
  'st_db_dirty_buffers',
  'st_db_wired_buffers'
])

export type StatusStats = Record<string, number | null>

const parseCount = (raw: string | undefined): number | null => {
  if (!raw) return null
  const value = Number.parseInt(raw.replaceAll(',', ''), 10)
  return Number.isFinite(value) ? value : null
}

export function parseStatusStats(statusText: string): StatusStats {
  const fileMatch = statusText.match(
    /File size\s+([\d,]+),\s*([\d,]+)\s*pages(?:,\s*([\d,]+)\s*free)?/i
  )
  const bufferMatch = statusText.match(
    /([\d,]+)\s*buffers,\s*([\d,]+)\s*used,\s*([\d,]+)\s*dirty(?:\s+([\d,]+)\s*wired down)?/i
  )

  return {
    st_db_file_size: parseCount(fileMatch?.[1]),
    st_db_pages: parseCount(fileMatch?.[2]),
    st_db_free_pages: parseCount(fileMatch?.[3]),
    st_db_buffers: parseCount(bufferMatch?.[1]),
    st_db_used_buffers: parseCount(bufferMatch?.[2]),
    st_db_dirty_buffers: parseCount(bufferMatch?.[3]),
    st_db_wired_buffers: parseCount(bufferMatch?.[4])
  }
}
