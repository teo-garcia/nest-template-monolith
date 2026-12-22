import 'winston-daily-rotate-file'

import { utilities as nestWinstonModuleUtilities } from 'nest-winston'
import * as winston from 'winston'

type TransformableInfo = {
  level: string
  message: string
  context?: string
  trace?: string
  [key: string]: unknown
}

const logLevels = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
  verbose: 4,
}

export const formatMeta = (
  meta: TransformableInfo
): Record<string, unknown> => {
  const splatKey = Symbol.for('splat')
  const splat = Reflect.get(meta, splatKey) as unknown[]
  if (splat?.[0]) {
    const cleanedMeta = { ...meta }
    Reflect.deleteProperty(cleanedMeta, splatKey)
    return { ...cleanedMeta, ...(splat[0] as Record<string, unknown>) }
  }
  return meta
}

export const createLoggerConfig = (
  environment: string,
  output = 'console'
): winston.LoggerOptions => {
  const isProduction = environment === 'production'

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const formatMessage = winston.format((info: any) => {
    const { level, message, context, trace, ...meta } = info
    if (
      message === 'request' ||
      message === 'app.ready' ||
      message === 'app.error'
    ) {
      return { ...info, msg: message }
    }
    return {
      timestamp: new Date().toISOString(),
      level,
      context,
      message,
      ...(trace && { trace }),
      ...(Object.keys(meta).length > 0 && {
        meta: formatMeta(meta as TransformableInfo),
      }),
    }
  })

  const frameworkFormat = winston.format.combine(
    winston.format.timestamp(),
    winston.format.ms(),
    nestWinstonModuleUtilities.format.nestLike('NestApp', {
      prettyPrint: !isProduction,
      colors: !isProduction,
    })
  )

  const eventFormat = winston.format.printf((info) =>
    info.message === 'app.ready'
      ? `app.ready ${info.url}`
      : `${info.level} request ${info.method} ${info.route} ${info.status} ${info.duration_ms}ms id=${info.request_id}${info.error_kind ? ' error=' + info.error_kind : ''}`
  )
  const consoleFormat = winston.format((info) => {
    const format =
      info.message === 'request' || info.message === 'app.ready'
        ? eventFormat
        : frameworkFormat
    return format.transform(info, format.options)
  })()

  const jsonFormat = winston.format.combine(
    winston.format.timestamp(),
    formatMessage(),
    winston.format.json()
  )

  const transports: winston.transport[] = [
    new winston.transports.Console({
      format: isProduction ? jsonFormat : consoleFormat,
    }),
  ]

  if (output === 'file' || output === 'both') {
    transports.push(
      new winston.transports.DailyRotateFile({
        filename: 'logs/application-%DATE%.log',
        datePattern: 'YYYY-MM-DD',
        zippedArchive: true,
        maxSize: '20m',
        maxFiles: '14d',
        format: jsonFormat,
        level: isProduction ? 'info' : 'debug',
      }),
      new winston.transports.DailyRotateFile({
        filename: 'logs/error-%DATE%.log',
        datePattern: 'YYYY-MM-DD',
        zippedArchive: true,
        maxSize: '20m',
        maxFiles: '14d',
        format: jsonFormat,
        level: 'error',
      })
    )
  }

  return {
    levels: logLevels,
    level: isProduction ? 'info' : 'debug',
    transports,
  }
}

// Process failures and CLI commands can run before Nest's providers exist.
export const processLogger = winston.createLogger(
  createLoggerConfig(process.env.NODE_ENV ?? 'development')
)
