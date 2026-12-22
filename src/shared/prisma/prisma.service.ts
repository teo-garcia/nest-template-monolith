import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'

import { PrismaClient } from '../../generated/prisma/client.js'

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name)
  private pool: Pool

  constructor(private configService: ConfigService) {
    const databaseUrl = configService.get<string>('config.database.url')
    const poolMax = configService.get<number>('config.database.poolMax', 10)

    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required')
    }

    const pool = new Pool({
      connectionString: databaseUrl,
      max: poolMax,
      // Fail fast when the database is down instead of queueing requests.
      connectionTimeoutMillis: 3000,
    })
    // An idle connection dropped by the server must not crash the process.
    const logger = new Logger(PrismaService.name)
    pool.on('error', () => {
      logger.warn('Idle database connection lost')
    })

    const adapter = new PrismaPg(pool)

    super({
      adapter,
      errorFormat: 'colorless',
    })

    this.pool = pool
  }

  async onModuleInit(): Promise<void> {
    await this.$connect()
    this.logger.log('Successfully connected to database')
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.$disconnect()
      await this.pool.end()
      this.logger.log('Disconnected from database')
    } catch {
      this.logger.error('Error disconnecting from database')
    }
  }

  /**
   * Health check method to verify database connectivity
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`
      return true
    } catch {
      this.logger.error('Database health check failed')
      return false
    }
  }
}
