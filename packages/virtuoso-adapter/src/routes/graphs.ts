import type { Request, Response } from 'express'
import { withConnection } from '../database'
import { logger, runInBackground } from '../logger'
import type { ErrorResponse } from '../types'

/**
 * The CLEAR GRAPH command is executed in the background, allowing
 * the client to poll triple counts for progress tracking.
 */
export async function deleteGraphAsync(
  req: Request<{ graphUri: string }>,
  res: Response
): Promise<void> {
  const { graphUri } = req.params

  if (!graphUri) {
    res.status(400).json({
      error: 'Graph URI is required',
      message: 'The graphUri parameter is missing in the request'
    } as ErrorResponse)
    return
  }

  // An IRIREF cannot contain these characters, so any occurrence means
  // the value is either malformed or trying to break out of the graph
  // token. Express already percent-decodes route params.
  if (/[\s<>"{}|^`\\]/.test(graphUri)) {
    res.status(400).json({
      error: 'Invalid graph URI',
      message: 'The graph URI contains characters not allowed in an IRI'
    } as ErrorResponse)
    return
  }

  runInBackground(`async graph deletion of ${graphUri}`, () =>
    withConnection(async (connection) => {
      const command = `SPARQL DEFINE sql:log-enable 3\nCLEAR SILENT GRAPH <${graphUri}>`

      logger.info('Starting async graph deletion', {
        graphUri
      })

      await connection.query(command)

      logger.info('Graph deletion completed', {
        graphUri
      })
    })
  )

  res.status(202).json({
    message: 'Graph deletion initiated',
    graphUri
  })
}
