import { bootstrapApplication } from './bootstrap.js'

// Load Winston only after telemetry has had a chance to instrument it.
async function reportFailure(kind: 'startup' | 'unhandled_rejection') {
  try {
    const { processLogger } = await import('./shared/logger/logger.config.js')
    processLogger.error('app.error', { error_kind: kind })
    if (kind === 'startup') {
      // A failed initialization can leave dependency retries alive.
      processLogger.once('finish', () => process.exit(1))
      processLogger.end()
    }
  } catch {
    // A broken logger must not trigger another unhandled rejection.
    if (kind === 'startup') process.exit(1)
  }
}

process.on('unhandledRejection', () => {
  void reportFailure('unhandled_rejection')
})

void bootstrapApplication(async () => {
  const { startApplication } = await import('./application.js')
  await startApplication()
}).catch(() => reportFailure('startup'))
