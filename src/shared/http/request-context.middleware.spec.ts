import { EventEmitter } from 'node:events'

import type { Request, Response } from 'express'

import type { MetricsService } from '../metrics/metrics.service.js'
import {
  requestIdMiddleware,
  requestTelemetryMiddleware,
  resolveRequestId,
} from './request-context.middleware.js'

describe('resolveRequestId', () => {
  it('keeps safe identifiers', () => {
    expect(resolveRequestId('abc-123_x.y')).toBe('abc-123_x.y')
  })

  it.each(['bad id <script>', 'a'.repeat(129), '', undefined, ['a']])(
    'replaces %s',
    (value) => {
      const id = resolveRequestId(value)
      expect(id).not.toBe(value)
      expect(id).toMatch(/^[\w.-]{1,128}$/)
    }
  )
})

describe('requestIdMiddleware', () => {
  it('sets the id on the request and response', () => {
    const request = {
      headers: { 'x-request-id': 'ok-1' },
    } as unknown as Request
    const response = { setHeader: vi.fn() } as unknown as Response
    const next = vi.fn()

    requestIdMiddleware(request, response, next)

    expect((request as { id?: string }).id).toBe('ok-1')
    expect(response.setHeader).toHaveBeenCalledWith('X-Request-ID', 'ok-1')
    expect(next).toHaveBeenCalled()
  })
})

describe('requestTelemetryMiddleware', () => {
  it('observes a premature disconnect without logging the raw URL', () => {
    const warn = vi.fn()
    const metrics = { recordHttpRequest: vi.fn() }
    const response = new EventEmitter() as unknown as Response
    requestTelemetryMiddleware(metrics as unknown as MetricsService, {
      log: vi.fn(),
      warn,
      error: vi.fn(),
    })(
      { method: 'GET', url: '/private', id: 'aborted' } as unknown as Request,
      response,
      vi.fn()
    )
    response.emit('close')
    expect(warn).toHaveBeenCalledWith(
      'request',
      expect.objectContaining({
        request_id: 'aborted',
        status: 499,
        route: 'unmatched',
      })
    )
    expect(metrics.recordHttpRequest).toHaveBeenCalledTimes(1)
  })

  const run = (request: Partial<Request>) => {
    const recordHttpRequest = vi.fn()
    const response = Object.assign(new EventEmitter(), {
      statusCode: 404,
    }) as unknown as Response
    requestTelemetryMiddleware(
      { recordHttpRequest } as unknown as MetricsService,
      { log: vi.fn(), warn: vi.fn(), error: vi.fn() }
    )({ method: 'GET', baseUrl: '', ...request } as Request, response, vi.fn())
    response.emit('finish')
    return recordHttpRequest
  }

  it('labels requests without a route as unmatched', () => {
    expect(run({ path: '/scan-1' })).toHaveBeenCalledWith(
      'GET',
      'unmatched',
      404,
      expect.any(Number)
    )
  })

  it('labels matched requests with the route pattern', () => {
    expect(run({ route: { path: '/api/v1/tasks/:id' } })).toHaveBeenCalledWith(
      'GET',
      '/api/v1/tasks/:id',
      404,
      expect.any(Number)
    )
  })
})
