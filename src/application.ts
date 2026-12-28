import { INestApplication, RequestMethod } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import type { Request, Response } from 'express'
import helmet from 'helmet'

import { AppModule } from './app.module.js'
import { GlobalExceptionFilter } from './shared/filters/index.js'
import { ApplicationExpressAdapter } from './shared/http/application-express.adapter.js'
import {
  requestIdMiddleware,
  requestTelemetryMiddleware,
} from './shared/http/request-context.middleware.js'
import { TransformInterceptor } from './shared/interceptors/index.js'
import { AppLogger } from './shared/logger/logger.service.js'
import { MetricsService } from './shared/metrics/index.js'
import { GlobalValidationPipe } from './shared/pipes/index.js'

/**
 * Bootstrap the monolith application
 *
 * Setup process:
 * 1. Create NestJS application
 * 2. Configure logger
 * 3. Register global middleware (validation, error handling, interceptors)
 * 4. Enable CORS if configured
 * 5. Enable graceful shutdown
 * 6. Start listening on configured port
 */
export async function startApplication(): Promise<void> {
  const app = await NestFactory.create(
    AppModule,
    new ApplicationExpressAdapter(),
    // Keep Nest's raw exception details buffered on failed startup. The
    // process handler reports the failure once, including listen errors.
    { bufferLogs: true, autoFlushLogs: false, abortOnError: false }
  )

  configureApplication(app)
  const configService = app.get(ConfigService)
  const port = configService.get<number>('config.app.port') ?? 3000
  const appVersion = configService.get<string>('config.app.version') ?? '1'
  const logger = app.get(AppLogger)
  const shutdownTimeout =
    configService.get<number>('config.app.shutdownTimeout') ?? 10_000

  app.enableShutdownHooks()

  try {
    await app.listen(port)
  } catch (error) {
    await app.close()
    throw error
  }
  app.flushLogs()

  const baseUrl = `http://localhost:${port}`
  logger.log('app.ready', { url: baseUrl, version: appVersion })

  const forceExit = (signal: string) => {
    logger.log(`${signal} received, starting graceful shutdown...`)
    setTimeout(() => {
      logger.error(
        `Shutdown timed out after ${shutdownTimeout}ms, forcing exit`
      )
      process.exit(1)
    }, shutdownTimeout).unref()
  }

  // Nest re-emits the signal after awaiting lifecycle hooks. Do not intercept it.
  process.once('SIGTERM', () => forceExit('SIGTERM'))
  process.once('SIGINT', () => forceExit('SIGINT'))
}

export function configureApplication(app: INestApplication): void {
  const configService = app.get(ConfigService)
  const apiPrefix = configService.get<string>('config.app.apiPrefix') ?? 'api'
  const appName =
    configService.get<string>('config.app.name') ?? 'NestJS Monolith Template'
  const appVersion = configService.get<string>('config.app.version') ?? '1'
  const corsEnabled = configService.get<boolean>('config.cors.enabled') ?? false
  const corsOrigin =
    configService.get<string>('config.cors.origin') ?? 'http://localhost:3000'
  const docsEnabled = configService.get<boolean>('config.docs.enabled') ?? false
  const openApiServerUrl =
    configService.get<string>('config.docs.serverUrl') ?? '/'

  // Setup logger
  const logger = app.get(AppLogger)
  logger.setContext('Bootstrap')
  app.useLogger(logger)

  // Request ID and metrics wrap every response, including 404s and 429s.
  app.use(requestIdMiddleware)
  app.use(requestTelemetryMiddleware(app.get(MetricsService), logger))
  const securityHeaders = helmet()
  if (docsEnabled) {
    const openApiServer = URL.parse(openApiServerUrl)
    const connectSrc = ["'self'"]
    if (openApiServer && ['http:', 'https:'].includes(openApiServer.protocol)) {
      connectSrc.push(openApiServer.origin)
    }
    const docsHeaders = helmet({
      contentSecurityPolicy: {
        directives: { connectSrc, upgradeInsecureRequests: null },
      },
    })
    app.use((req: Request, res: Response, next: () => void) => {
      const headers =
        req.path === '/docs' || req.path === '/docs/'
          ? docsHeaders
          : securityHeaders
      return headers(req, res, next)
    })
  } else {
    app.use(securityHeaders)
  }

  // Set global API prefix
  // All routes will be prefixed with this (e.g., /api/v1/users)
  // Health and metrics endpoints are excluded
  if (apiPrefix) {
    app.setGlobalPrefix(apiPrefix, {
      exclude: [
        '',
        { path: '', method: RequestMethod.GET },
        'health',
        'health/live',
        'health/ready',
        'metrics',
        'docs',
      ],
    })
  }

  // Enable CORS if configured
  // In production, configure specific origins via CORS_ORIGIN env var
  if (corsEnabled) {
    app.enableCors({
      origin: corsOrigin,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      credentials: true,
    })
  }

  // Register global pipes, filters, and interceptors
  app.useGlobalPipes(new GlobalValidationPipe())
  app.useGlobalFilters(new GlobalExceptionFilter())
  app.useGlobalInterceptors(new TransformInterceptor(configService))

  if (docsEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle(appName)
      .setVersion(appVersion)
      .addServer(openApiServerUrl)
      .build()
    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig)
    // The spec is served at /openapi.json, the path every other template in
    // the portfolio uses. Swagger's default would be /docs-json.
    SwaggerModule.setup('docs', app, swaggerDocument, {
      jsonDocumentUrl: 'openapi.json',
      swaggerOptions: { validatorUrl: null },
    })
  }
}
