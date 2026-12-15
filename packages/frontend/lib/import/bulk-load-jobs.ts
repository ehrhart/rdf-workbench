import type {
  BulkLoadJob,
  BulkLoadJobApiPayload,
  ImportStatus
} from '@/types/import'

export const RDF_FORMATS = [
  { id: 'ttl', label: 'Turtle (.ttl)', extension: '.ttl' },
  { id: 'nt', label: 'N-Triples (.nt)', extension: '.nt' },
  { id: 'rdf', label: 'RDF/XML (.rdf)', extension: '.rdf' },
  { id: 'jsonld', label: 'JSON-LD (.jsonld)', extension: '.jsonld' },
  { id: 'trig', label: 'TriG (.trig)', extension: '.trig' }
] as const

export type RdfFormatId = (typeof RDF_FORMATS)[number]['id']
export type ImportJob = BulkLoadJob

export const isImportStatus = (value: unknown): value is ImportStatus =>
  value === 'queued' ||
  value === 'in-progress' ||
  value === 'completed' ||
  value === 'failed'

export const extractFilename = (value: unknown): string => {
  if (typeof value !== 'string' || value.length === 0) {
    return ''
  }

  const segments = value.split(/[\\/]/)
  const basename = segments.pop()

  if (!basename || basename.length === 0) {
    return value
  }

  return basename
}

export const resolveExtensionForFormat = (
  formatId?: RdfFormatId | 'auto'
): string | undefined => {
  if (!formatId || formatId === 'auto') {
    return undefined
  }

  return RDF_FORMATS.find((format) => format.id === formatId)?.extension
}

export const deriveStatus = (job: BulkLoadJobApiPayload): ImportStatus => {
  if (job.status && isImportStatus(job.status)) {
    return job.status
  }

  const state =
    typeof job?.state === 'number'
      ? job.state
      : typeof job?.ll_state === 'number'
        ? job.ll_state
        : undefined

  switch (state) {
    case 0:
      return 'queued'
    case 1:
      return 'in-progress'
    case 2:
      return 'completed'
    case 3:
      return 'failed'
    default:
      return 'queued'
  }
}

export const normalizeJob = (job: BulkLoadJobApiPayload): ImportJob => {
  const rawFilename = job?.filename ?? job?.ll_file ?? ''
  const filename = extractFilename(rawFilename)
  const graphIri = job?.graphIri ?? job?.ll_graph ?? ''
  const started = job?.started ?? job?.startTime ?? job?.ll_started ?? null
  const done = job?.done ?? job?.endTime ?? job?.ll_done ?? null
  const workTime =
    typeof job?.workTime === 'number'
      ? job.workTime
      : typeof job?.ll_work_time === 'number'
        ? job.ll_work_time
        : null
  const jobId = job?.jobId ?? `${filename || rawFilename}|${graphIri}`

  return {
    jobId: jobId || `${filename || rawFilename}|${graphIri}`,
    filename: filename || rawFilename || '',
    graphIri,
    status: deriveStatus(job),
    started,
    done,
    workTime,
    message: typeof job?.message === 'string' ? job.message : null,
    error:
      typeof job?.error === 'string'
        ? job.error
        : typeof job?.ll_error === 'string'
          ? job.ll_error
          : null
  }
}

export const formatTimestamp = (value?: string | null): string => {
  if (!value) {
    return '—'
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }

  return date.toLocaleString()
}

export const calculateDurationSeconds = (job: ImportJob): number | null => {
  if (typeof job.workTime === 'number') {
    return job.workTime
  }

  if (!job.started || !job.done) {
    return null
  }

  const start = new Date(job.started).getTime()
  const end = new Date(job.done).getTime()

  if (Number.isNaN(start) || Number.isNaN(end)) {
    return null
  }

  return Math.max(0, (end - start) / 1000)
}

export const formatDuration = (seconds: number): string =>
  seconds < 1 ? '< 1s' : `${seconds.toFixed(1)}s`

export const getJobMessage = (job: ImportJob): string | null =>
  job.error && job.error.length > 0
    ? job.error
    : job.message && job.message.length > 0
      ? job.message
      : null

export const STATUS_LABELS: Record<ImportStatus, string> = {
  queued: 'Queued',
  'in-progress': 'Running',
  completed: 'Done',
  failed: 'Failed'
}
