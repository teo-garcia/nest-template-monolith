import { registerAs } from '@nestjs/config'

const trimSlashes = (value: string): string => {
  let start = 0
  let end = value.length

  while (start < end && value[start] === '/') {
    start += 1
  }

  while (end > start && value[end - 1] === '/') {
    end -= 1
  }

  return value.slice(start, end)
}

const normalizeApiPrefix = (value = '/api/v1'): string => trimSlashes(value)

/**
 * Environment Configuration
 *
 * Centralizes all environment variables for the monolith.
 * This configuration is designed to work across different deployment environments.
 */
export default registerAs('config', () => ({
  // Application Settings
  app: {
    env: process.env.NODE_ENV || 'development',
    port: Number.parseInt(process.env.PORT || '3000', 10),
    apiPrefix: normalizeApiPrefix(process.env.API_PREFIX),
    name: process.env.APP_NAME || 'NestJS Monolith Template',
    version: process.env.API_VERSION || '1',
    shutdownTimeout: Number.parseInt(
      process.env.SHUTDOWN_TIMEOUT || '10000',
      10
    ),
  },

  docs: {
    enabled:
      process.env.DOCS_ENABLED === undefined
        ? process.env.NODE_ENV !== 'production'
        : process.env.DOCS_ENABLED === 'true',
    serverUrl:
      process.env.OPENAPI_SERVER_URL ||
      `http://localhost:${process.env.PORT || '3000'}`,
  },

  // Database Configuration
  database: {
    host: process.env.DATABASE_HOST || 'localhost',
    port: Number.parseInt(process.env.DATABASE_PORT || '5432', 10),
    username: process.env.DATABASE_USER || 'postgres',
    password: process.env.DATABASE_PASSWORD || 'postgres',
    name: process.env.DATABASE_NAME || 'nest_monolith',
    url: process.env.DATABASE_URL,
    poolMax: Number.parseInt(process.env.DATABASE_POOL_MAX || '10', 10),
    synchronize: process.env.DATABASE_SYNCHRONIZE === 'true',
    logging: process.env.DATABASE_LOGGING === 'true',
  },

  // Redis Cache
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: Number.parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || '',
    ttl: Number.parseInt(process.env.REDIS_TTL || '3600', 10),
  },

  // Logging
  logging: {
    level: process.env.LOG_LEVEL || 'debug',
    output: process.env.LOG_OUTPUT || 'console',
  },

  // CORS
  cors: {
    enabled: process.env.CORS_ENABLED === 'true',
    origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  },

  // Rate Limiting
  throttle: {
    ttl: Number.parseInt(process.env.THROTTLE_TTL || '60', 10),
    limit: Number.parseInt(process.env.THROTTLE_LIMIT || '100', 10),
    trustProxyHops: Number.parseInt(process.env.TRUST_PROXY_HOPS || '0', 10),
  },

  // Metrics
  metrics: {
    enabled: process.env.METRICS_ENABLED !== 'false', // Enabled by default
  },

  telemetry: {
    enabled: process.env.OTEL_ENABLED !== 'false',
    serviceName: process.env.OTEL_SERVICE_NAME || 'nest-template-monolith',
    tracesEndpoint:
      process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ||
      'http://localhost:4318/v1/traces',
  },
}))
