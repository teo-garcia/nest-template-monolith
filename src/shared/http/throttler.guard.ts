import { ExecutionContext, Injectable } from '@nestjs/common'
import { ThrottlerGuard, ThrottlerLimitDetail } from '@nestjs/throttler'
import type { Response } from 'express'

/**
 * The stock guard only sends Retry-After on a 429. Clients and the shared
 * conformance suite also expect the same rate-limit headers as a success.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail
  ): Promise<void> {
    const response = context.switchToHttp().getResponse<Response>()
    response.setHeader('X-RateLimit-Limit', detail.limit)
    response.setHeader('X-RateLimit-Remaining', 0)
    response.setHeader('X-RateLimit-Reset', detail.timeToBlockExpire)
    return super.throwThrottlingException(context, detail)
  }
}
