import type { Request, Response } from 'express'
import { withConnection } from '../database'
import type { HealthResponse } from '../types'

export async function healthCheck(_req: Request, res: Response): Promise<void> {
  try {
    await withConnection((connection) => connection.query('SELECT 1 AS test'))

    res.status(200).json({
      status: 'healthy',
      message: 'Virtuoso adapter and ODBC connection are healthy'
    } as HealthResponse)
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      message:
        error instanceof Error
          ? error.message
          : 'Virtuoso ODBC connection is unavailable'
    } as HealthResponse)
  }
}
