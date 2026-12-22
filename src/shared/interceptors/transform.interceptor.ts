import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Request, Response } from 'express'
import { Observable } from 'rxjs'
import { map } from 'rxjs/operators'

export interface ApiResponse<T> {
  success: boolean
  statusCode: number
  timestamp: string
  path: string
  method: string
  data: T
  meta?: {
    requestId?: string
    version?: string
    duration?: number
  }
}

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiResponse<T> | T
> {
  constructor(private readonly configService: ConfigService) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler
  ): Observable<ApiResponse<T> | T> {
    const startTime = Date.now()
    const context_ = context.switchToHttp()
    const request = context_.getRequest<Request>()
    const response = context_.getResponse<Response>()

    if (request.path === '/metrics' || request.path.startsWith('/health')) {
      return next.handle()
    }
    const version = this.configService.get<string>('config.app.version') ?? '1'
    const requestId =
      typeof (request as { id?: unknown }).id === 'string'
        ? (request as { id?: string }).id
        : undefined

    return next.handle().pipe(
      map((data: T) => {
        const endTime = Date.now()
        const duration = endTime - startTime

        const transformedResponse: ApiResponse<T> = {
          success: true,
          statusCode: response.statusCode,
          timestamp: new Date().toISOString(),
          path: request.url,
          method: request.method,
          data,
          meta: {
            requestId,
            version,
            duration,
          },
        }

        return transformedResponse
      })
    )
  }
}
