import type { RedisService } from './redis.service.js'
import { RedisThrottlerStorage } from './redis-throttler.storage.js'

const storageWith = (eval_: () => Promise<unknown>) =>
  new RedisThrottlerStorage({
    getClient: () => ({ eval: eval_ }),
  } as unknown as RedisService)

describe('RedisThrottlerStorage', () => {
  it('maps the script result', async () => {
    const storage = storageWith(async () => [3, 12, 1, 30])
    await expect(
      storage.increment('k', 60_000, 2, 60_000, 'default')
    ).resolves.toEqual({
      totalHits: 3,
      timeToExpire: 12,
      isBlocked: true,
      timeToBlockExpire: 30,
    })
  })

  it('fails open when Redis is unavailable', async () => {
    const storage = storageWith(async () => {
      throw new Error('Command timed out')
    })
    await expect(
      storage.increment('k', 60_000, 2, 60_000, 'default')
    ).resolves.toMatchObject({ isBlocked: false, totalHits: 0 })
  })
})
