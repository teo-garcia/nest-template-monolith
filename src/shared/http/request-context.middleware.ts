import { randomUUID } from 'node:crypto'

import type { NextFunction, Request, Response } from 'express'

import type { MetricsService } from '../metrics/metrics.service.js'

const SAFE_REQUEST_ID = /^[\w.-]{1,128}$/

/** Keep a caller-supplied request ID only when it is short and log-safe. */
export const resolveRequestId = (header: unknown): string =>
  typeof header === 'string' && SAFE_REQUEST_ID.test(header)
    ? header
    : randomUUID()

/**
 * Runs before routing, so guards, body parsing and 404s all share one ID.
 */
export const requestIdMiddleware = (
  request: Request,
  response: Response,
  next: NextFunction
): void => {
  const requestId = resolveRequestId(request.headers['x-request-id'])
  ;(request as Request & { id?: string }).id = requestId
  response.setHeader('X-Request-ID', requestId)
  next()
}

/**
 * Counts every response, including 404s and rate-limited requests that never
 * reach a handler. Requests that match no route share one `unmatched` label.
 */
export const metricsMiddleware =
  (metrics: MetricsService) =>
  (request: Request, response: Response, next: NextFunction): void => {
    const startTime = process.hrtime.bigint()
    response.once('finish', () => {
      const route =
        typeof request.route?.path === 'string'
          ? `${request.baseUrl === '/' ? '' : request.baseUrl}${request.route.path}`
          : 'unmatched'
      const duration = Number(process.hrtime.bigint() - startTime) / 1e9
      metrics.recordHttpRequest(
        request.method,
        route,
        response.statusCode,
        duration
      )
    })
    next()
  }
