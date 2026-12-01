import type { NextFunction, Request, Response } from 'express'
import { describe, expect, it, vi } from 'vitest'
import { errorHandler } from './error-handler'
import { logger, RouteError } from './logger'

describe('errorHandler', () => {
  it('sends the tagged label in the 500 body and logs it, keeping the generic policy for untagged errors', () => {
    const errorSpy = vi.spyOn(logger, 'error').mockReturnValue(logger)
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    } as unknown as Response
    const next = (() => {}) as NextFunction

    errorHandler(
      new RouteError('Failed to import from URL', new Error('odbc down')),
      {} as Request,
      res,
      next
    )

    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.json).toHaveBeenCalledWith({
      error: 'Failed to import from URL',
      message: 'The request could not be completed'
    })
    expect(errorSpy).toHaveBeenCalledWith('Error occurred', {
      label: 'Failed to import from URL',
      error: 'odbc down'
    })

    errorHandler(new Error('boom'), {} as Request, res, next)

    expect(res.json).toHaveBeenLastCalledWith({
      error: 'Internal server error',
      message: 'The request could not be completed'
    })

    errorSpy.mockRestore()
  })
})
