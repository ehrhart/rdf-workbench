import type { NextFunction, Request, Response } from 'express'
import { MulterError } from 'multer'
import { logger, RouteError } from './logger'
import type { ErrorResponse } from './types'

export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  if (err instanceof MulterError && err.code === 'LIMIT_FILE_SIZE') {
    logger.error('File size limit exceeded', { error: err.message })
    res.status(413).json({
      error: 'File too large',
      message: 'The uploaded file exceeds the maximum allowed size'
    } as ErrorResponse)
    return
  }

  if (err instanceof RouteError) {
    logger.error('Error occurred', { label: err.opsLabel, error: err.message })
    res.status(500).json({
      error: err.opsLabel,
      message: 'The request could not be completed'
    } as ErrorResponse)
    return
  }

  logger.error('Error occurred', { error: err.message })
  res.status(500).json({
    error: 'Internal server error',
    message: 'The request could not be completed'
  } as ErrorResponse)
}
