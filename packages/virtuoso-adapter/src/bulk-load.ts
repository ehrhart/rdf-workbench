import path from 'node:path'
import { IMPORTS_PATH } from './config'
import { withConnection } from './database'
import { logger } from './logger'
import type { BulkLoadJobStatus, CpuCountResult, LoadListRow } from './types'

function filePattern(filename: string): string {
  return `%/${filename}`
}

function escapeSqlLiteral(value: string): string {
  return value.replace(/'/g, "''")
}

function buildJobId(filename: string, graphIri: string): string {
  return `${filename}|${graphIri}`
}

function parseJobId(
  jobId: string
): { filename: string; graphIri: string } | null {
  const [filename, ...rest] = jobId.split('|')
  const graphIri = rest.join('|')
  if (!filename || !graphIri) return null
  return { filename, graphIri }
}

/**
 * Maps Virtuoso LOAD_LIST state codes to human-readable status strings.
 * Based on Virtuoso documentation: 0=scheduled, 1=loading, 2=completed, 3=failed.
 * Reference: https://vos.openlinksw.com/owiki/wiki/VOS/VirtBulkRDFLoader#Bulk%20loading%20process
 * @param state Numeric state from LOAD_LIST.ll_state
 * @param error Error message if any
 * @returns Status string: 'queued', 'in-progress', 'completed', or 'failed'
 */
export function mapStateToStatus(
  state: number,
  error: string | null
): 'queued' | 'in-progress' | 'completed' | 'failed' {
  if (error) return 'failed'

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

export async function registerBulkLoadJob(
  filename: string,
  graphIri: string
): Promise<string> {
  const pattern = filePattern(escapeSqlLiteral(filename))

  const jobId = await withConnection(async (connection) => {
    // Virtuoso won't process duplicate entries in LOAD_LIST, so remove any
    // existing job for this file and graph.
    // Virtuoso stores absolute paths in LOAD_LIST, so we match by suffix to
    // cover local and remote paths.
    const existingJob = await connection.query(
      `SELECT ll_file, ll_graph FROM DB.DBA.LOAD_LIST WHERE ll_file LIKE '${pattern}'`
    )
    if (existingJob.length > 0) {
      logger.info(
        'File already registered in LOAD_LIST, removing existing job',
        {
          filename,
          graphIri
        }
      )
      await connection.query(
        `DELETE FROM DB.DBA.LOAD_LIST WHERE ll_file LIKE '${pattern}'`
      )
    }

    logger.info('Registering file for bulk load', {
      filename,
      graphIri,
      path: IMPORTS_PATH
    })
    // ld_dir registers files for the RDF bulk loader. Docs: https://docs.openlinksw.com/virtuoso/rdfperstrload/#rdfperstrloadbulk
    await connection.query(
      `ld_dir('${escapeSqlLiteral(IMPORTS_PATH)}', '${escapeSqlLiteral(filename)}', '${escapeSqlLiteral(graphIri)}')`
    )

    return buildJobId(filename, graphIri)
  })

  logger.info('Bulk load job created', { jobId, filename, graphIri })

  return jobId
}

export async function getBulkLoadJobStatus(
  jobId: string
): Promise<BulkLoadJobStatus> {
  const parsed = parseJobId(jobId)

  if (!parsed) {
    throw new Error('Invalid job ID')
  }

  return withConnection(async (connection) => {
    const query = `
      SELECT
        ll_file, ll_graph, ll_state, ll_started, ll_done,
        ll_host, ll_work_time, ll_error
      FROM DB.DBA.LOAD_LIST
      WHERE ll_file LIKE '${filePattern(escapeSqlLiteral(parsed.filename))}' AND ll_graph = '${escapeSqlLiteral(parsed.graphIri)}'
    `

    const result = await connection.query(query)

    if (result.length === 0) {
      throw new Error(`No bulk load job found with ID ${jobId}`)
    }

    const job = result[0] as LoadListRow
    const jobStatus: BulkLoadJobStatus = {
      filename: job.ll_file,
      graphIri: job.ll_graph,
      state: job.ll_state,
      status: mapStateToStatus(job.ll_state, job.ll_error),
      started: job.ll_started,
      done: job.ll_done,
      host: job.ll_host,
      workTime: job.ll_work_time,
      error: job.ll_error
    }

    return jobStatus
  })
}

export async function getAllBulkLoadJobs(): Promise<BulkLoadJobStatus[]> {
  return withConnection(async (connection) => {
    const result = await connection.query(`
      SELECT
        ll_file, ll_graph, ll_state, ll_started, ll_done,
        ll_host, ll_work_time, ll_error
      FROM DB.DBA.LOAD_LIST
    `)

    return (result as LoadListRow[]).map((job) => ({
      filename: job.ll_file,
      graphIri: job.ll_graph,
      state: job.ll_state,
      status: mapStateToStatus(job.ll_state, job.ll_error),
      started: job.ll_started,
      done: job.ll_done,
      host: job.ll_host,
      workTime: job.ll_work_time,
      error: job.ll_error,
      jobId: buildJobId(path.basename(job.ll_file), job.ll_graph)
    }))
  })
}

export async function cancelBulkLoadJob(jobId: string): Promise<void> {
  const parsed = parseJobId(jobId)

  if (!parsed) {
    throw new Error('Invalid job ID')
  }

  await withConnection(async (connection) => {
    const jobResult = await connection.query(`
      SELECT ll_state, ll_error
      FROM DB.DBA.LOAD_LIST
      WHERE ll_file LIKE '${filePattern(escapeSqlLiteral(parsed.filename))}' AND ll_graph = '${escapeSqlLiteral(parsed.graphIri)}'
    `)

    if (jobResult.length === 0) {
      throw new Error(`No bulk load job found with ID ${jobId}`)
    }

    const job = jobResult[0] as LoadListRow
    const status = mapStateToStatus(job.ll_state, job.ll_error)

    if (status === 'completed' || status === 'failed') {
      throw new Error(`Job is already in ${status} state`)
    }

    // Only stop the whole loader when a job is actually running;
    // queued jobs can be removed without interrupting running loads.
    if (status === 'in-progress') {
      await connection.query('rdf_load_stop()')
    }

    await connection.query(`
      DELETE FROM DB.DBA.LOAD_LIST
      WHERE ll_file LIKE '${filePattern(escapeSqlLiteral(parsed.filename))}' AND ll_graph = '${escapeSqlLiteral(parsed.graphIri)}'
    `)
  })

  logger.info('Bulk load job cancelled', { jobId })
}

export async function removeBulkLoadJobsForFile(
  filename: string
): Promise<void> {
  await withConnection(async (connection) => {
    await connection.query(`
      DELETE FROM DB.DBA.LOAD_LIST
      WHERE ll_file LIKE '${filePattern(escapeSqlLiteral(filename))}'
    `)
  })
  logger.info('Related bulk load jobs removed', { filename })
}

const LOADER_THREADS_PER_CPU = 2.5

export async function startBulkLoad(): Promise<void> {
  logger.info('Starting bulk load process')
  try {
    await withConnection(async (connection) => {
      logger.info('Getting CPU count for bulk load')
      const cpuCountResult = (await connection.query(
        "SELECT sys_stat('st_cpu_count') AS st_cpu_count"
      )) as CpuCountResult[]
      const cpuCount = cpuCountResult[0].st_cpu_count
      logger.info('CPU count for bulk load', { cpuCount })

      const loaderThreads = Math.max(
        1,
        Math.floor(cpuCount / LOADER_THREADS_PER_CPU)
      )

      logger.info('Starting bulk loader threads', { threads: loaderThreads })
      const loaderPromises = []
      for (let i = 0; i < loaderThreads; i++) {
        // rdf_loader_run() spins up a loader worker per Virtuoso docs: https://docs.openlinksw.com/virtuoso/fn_rdf_loader_run/
        loaderPromises.push(connection.query('rdf_loader_run()'))
      }

      await Promise.all(loaderPromises)

      // Run checkpoint to commit the loaded data
      await connection.query('checkpoint')
    })

    logger.info('Bulk load process completed')
  } catch (error) {
    const err = error as Error
    logger.error('Error during bulk load process', { error: err.message })
    throw err
  }
}
