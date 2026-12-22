import { randomUUID } from 'node:crypto'

import { trace } from '@opentelemetry/api'
import type { NextFunction, Request, Response } from 'express'

import type { AppLogger } from '../logger/logger.service.js'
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

// Observe the response after routing and exception handling. Interceptors
// alone miss validation errors, unmatched routes and rate-limited requests.
export const requestTelemetryMiddleware =
  (
    metrics: MetricsService,
    logger: Pick<AppLogger, 'log' | 'warn' | 'error'>
  ) =>
  (request: Request, response: Response, next: NextFunction): void => {
    const startTime = process.hrtime.bigint()
    const span = trace.getActiveSpan()?.spanContext()
    const complete = (status: number) => {
      const route =
        typeof request.route?.path === 'string'
          ? request.route.path
          : 'unmatched'
      const duration = Number(process.hrtime.bigint() - startTime) / 1e9
      metrics.recordHttpRequest(request.method, route, status, duration)
      const fields = {
        context: 'HTTP',
        method: request.method,
        route,
        status,
        duration_ms: Math.round(duration * 100_000) / 100,
        request_id: (request as Request & { id: string }).id,
        ...(status >= 500 && {
          error_kind: response.locals.errorKind ?? 'application',
        }),
        ...(span && { trace_id: span.traceId, span_id: span.spanId }),
      }
      if (status >= 500) logger.error('request', undefined, fields)
      else if (status >= 400) logger.warn('request', fields)
      else logger.log('request', fields)
    }
    response.once('finish', () => complete(response.statusCode))
    response.once('close', () => {
      if (!response.writableFinished) complete(499)
    })
    next()
  }
