import 'dotenv/config'

import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'

import { PrismaClient, TaskStatus } from '../src/generated/prisma/client.js'
import { processLogger } from '../src/shared/logger/logger.config.js'

const seedTasks = [
  {
    title: 'Review onboarding checklist',
    description: 'Confirm the template health, docs, metrics, and task APIs.',
    status: TaskStatus.PENDING,
    priority: 3,
  },
  {
    title: 'Ship API contract polish',
    description: 'Validate pagination, errors, and OpenAPI schema examples.',
    status: TaskStatus.IN_PROGRESS,
    priority: 7,
  },
  {
    title: 'Archive completed setup',
    description: 'Keep a completed task available for filtering examples.',
    status: TaskStatus.COMPLETED,
    priority: 1,
  },
]

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to seed the database')
  }

  const pool = new Pool({
    connectionString: databaseUrl,
  })

  const prisma = new PrismaClient({
    adapter: new PrismaPg(pool),
    errorFormat: 'colorless',
  })

  try {
    await prisma.task.deleteMany()
    await prisma.task.createMany({ data: seedTasks })
  } finally {
    await prisma.$disconnect()
    await pool.end()
  }
  processLogger.info(`Seeded ${seedTasks.length} tasks`)
}

void main().catch(() => {
  processLogger.error('Seed failed', { error_kind: 'seed' })
  process.exitCode = 1
})
