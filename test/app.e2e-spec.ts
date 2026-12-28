import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'
import request from 'supertest'
import type { App } from 'supertest/types.js'

import { AppModule } from '../src/app.module.js'
import { configureApplication } from '../src/application.js'
import { TasksService } from '../src/modules/tasks/tasks.service.js'
import { ApplicationExpressAdapter } from '../src/shared/http/application-express.adapter.js'
import { AppLogger } from '../src/shared/logger/logger.service.js'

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

const toPublicApiPrefix = (value: string | undefined): string => {
  const normalized = trimSlashes(value || '/api')
  return normalized ? `/${normalized}` : ''
}

interface TaskResponse {
  id: string
  title: string
  description?: string | null
  priority: number
  status: string
}

interface PaginatedTaskResponse {
  data: TaskResponse[]
  meta: {
    total: number
    page: number
    pageSize: number
  }
}

const dataOf = <T>(body: { data: T }): T => body.data

/**
 * E2E Tests
 *
 * Tests the entire application flow including:
 * - REST API endpoints for Tasks
 * - Health checks
 * - Metrics
 * - Input validation
 */
describe('AppController (e2e)', () => {
  let app: INestApplication<App>
  let logger: AppLogger
  let apiPrefix = '/api'

  beforeAll(async () => {
    vi.stubEnv('DOCS_ENABLED', 'true')
    vi.stubEnv('OPENAPI_SERVER_URL', '')
    vi.stubEnv('METRICS_ENABLED', 'true')

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile()

    app = moduleFixture.createNestApplication(new ApplicationExpressAdapter())

    configureApplication(app)
    const configService = app.get(ConfigService)
    apiPrefix = toPublicApiPrefix(
      configService.get<string>('config.app.apiPrefix')
    )
    logger = app.get(AppLogger)

    await app.init()
  })

  afterAll(async () => {
    await app.close()
    vi.unstubAllEnvs()
  })

  it('logs one safe completion per request across success and failure paths', async ({
    onTestFinished,
  }) => {
    const api = request(app.getHttpServer())
    const route = `${apiPrefix}/tasks`
    const info = vi.spyOn(logger, 'log')
    const debug = vi.spyOn(logger, 'debug')
    const warn = vi.spyOn(logger, 'warn')
    const errors = vi.spyOn(logger, 'error')
    onTestFinished(() => {
      for (const spy of [info, debug, warn, errors]) spy.mockRestore()
    })
    const ok = await api
      .post(route)
      .set('x-request-id', 'fixture-1')
      .send({ title: 'private-marker' })
      .expect(201)
    const invalid = await api
      .post(route)
      .set('User-Agent', 'private-marker')
      .send({ title: '', 'private-marker': 'private-marker' })
      .expect(422)
    const missing = await api
      .get('/private-marker?query=private-marker')
      .expect(404)
    const failed = vi
      .spyOn(app.get(TasksService), 'findAll')
      .mockRejectedValueOnce(new Error('private-marker'))
      .mockRejectedValueOnce({ code: 'P9999', clientVersion: 'fixture' })
    onTestFinished(() => failed.mockRestore())
    const error = await api.get(route).expect(500)
    const database = await api.get(route).expect(500)
    const calls = [
      ...info.mock.calls,
      ...debug.mock.calls,
      ...warn.mock.calls,
      ...errors.mock.calls,
    ]
    expect(JSON.stringify(calls)).not.toContain('private-marker')
    const events = calls
      .filter(([message]) => message === 'request')
      .map((args) => args.at(-1))
    expect(events).toHaveLength(5)
    for (const result of [ok, invalid, missing, error, database]) {
      const id = result.headers['x-request-id']
      expect(id).toBeTruthy()
      expect(result.body.meta.requestId).toBe(id)
      expect(events).toContainEqual(
        expect.objectContaining({
          route: result === missing ? 'unmatched' : route,
          status: result.status,
          request_id: id,
          method: result === ok || result === invalid ? 'POST' : 'GET',
          duration_ms: expect.any(Number),
          ...(result === error && { error_kind: 'application' }),
          ...(result === database && { error_kind: 'database' }),
        })
      )
    }
    expect(ok.headers['x-request-id']).toBe('fixture-1')
    await api.delete(`${route}/${ok.body.data.id}`).expect(204)
  })

  describe('Service Info', () => {
    it('/ (GET) should return service info', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect((res) => {
          const data = dataOf<{ name: string; status: string }>(res.body)

          expect(data.name).toBe(
            process.env.APP_NAME || 'NestJS Monolith Template'
          )
          expect(data).toHaveProperty('status', 'ok')
        })
    })

    it('returns the shared error envelope for an unmatched route', async () => {
      const requestId = '00000000-0000-4000-8000-000000000001'
      const response = await request(app.getHttpServer())
        .get(`${apiPrefix}/definitely-missing`)
        .set('X-Request-ID', requestId)
        .expect(404)

      expect(response.headers['x-request-id']).toBe(requestId)
      expect(response.body).toMatchObject({
        success: false,
        statusCode: 404,
        method: 'GET',
        path: `${apiPrefix}/definitely-missing`,
        meta: { requestId },
      })
    })

    it.each(['outside prefix', 'bare prefix', 'health child'])(
      'returns the shared error envelope for an unmatched %s route',
      async (location) => {
        const path =
          location === 'bare prefix'
            ? apiPrefix
            : location === 'health child'
              ? '/health/missing'
              : '/__conformance__/missing'
        const requestId = '00000000-0000-4000-8000-000000000002'
        const response = await request(app.getHttpServer())
          .get(path)
          .set('X-Request-ID', requestId)
          .expect(404)
          .expect('Content-Type', /application\/json/)

        expect(response.headers['x-request-id']).toBe(requestId)
        expect(response.body).toMatchObject({
          success: false,
          statusCode: 404,
          method: 'GET',
          path,
          meta: { requestId },
        })
      }
    )
  })

  describe('Health Checks', () => {
    it('/health/live (GET) should report liveness without dependency checks', () => {
      return request(app.getHttpServer())
        .get('/health/live')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('status', 'ok')
          expect(typeof res.body.timestamp).toBe('string')
          expect(typeof res.body.version).toBe('string')
          // Liveness must not probe dependencies, or a slow database would
          // trigger container restarts.
          expect(res.body.checks).toBeUndefined()
          expect(res.headers).not.toHaveProperty('x-ratelimit-limit')
        })
    })

    it('/health/ready (GET) should answer in the shared health contract', () => {
      return request(app.getHttpServer())
        .get('/health/ready')
        .expect((res) => {
          expect([200, 503]).toContain(res.status)
          expect(['ok', 'degraded', 'down']).toContain(res.body.status)
          expect(typeof res.body.timestamp).toBe('string')
          expect(typeof res.body.version).toBe('string')
          expect(['up', 'down']).toContain(res.body.checks.database)
          expect(['up', 'down']).toContain(res.body.checks.redis)
          // 200 only when everything is up; anything else takes the instance
          // out of rotation.
          expect(res.status).toBe(res.body.status === 'ok' ? 200 : 503)
        })
    })

    it('/health (GET) should agree with /health/ready', async () => {
      const overall = await request(app.getHttpServer()).get('/health')
      const ready = await request(app.getHttpServer()).get('/health/ready')

      expect(overall.body.status).toBe(ready.body.status)
      expect(overall.body.checks).toEqual(ready.body.checks)
    })
  })

  describe('Docs', () => {
    it('/docs (GET) should expose Swagger UI', () => {
      return request(app.getHttpServer())
        .get('/docs')
        .redirects(1)
        .expect(200)
        .expect('Content-Type', /text\/html/)
        .expect((response) => {
          expect(response.text).toContain('Swagger UI')
          expect(response.headers['content-security-policy']).toContain(
            "connect-src 'self'"
          )
        })
    })

    it('serves the Swagger UI initializer without an external validator', () => {
      return request(app.getHttpServer())
        .get('/docs/swagger-ui-init.js')
        .expect(200)
        .expect((response) => {
          expect(response.text).toContain('"validatorUrl": null')
        })
    })

    it('/openapi.json (GET) should expose shared contract schemas', () => {
      return request(app.getHttpServer())
        .get('/openapi.json')
        .expect(200)
        .expect((response) => {
          const schemas = response.body.components.schemas
          expect(schemas).toHaveProperty('ErrorEnvelopeDto')
          expect(schemas).toHaveProperty('SuccessEnvelopeDto')
          expect(schemas).toHaveProperty('PaginatedTasksResponseDto')
          expect(response.body.servers).toEqual([{ url: '/' }])
        })
    })

    it('publishes a usable create-task request and matching response examples', async () => {
      const api = request(app.getHttpServer())
      const spec = await api.get('/openapi.json').expect(200)
      const path = `${apiPrefix}/tasks`
      const create = spec.body.paths[path].post
      const requestExample =
        create.requestBody.content['application/json'].examples.task.value
      expect(requestExample).toEqual({
        title: 'Plan the release',
        description: 'Review the checklist',
        priority: 3,
        status: 'PENDING',
      })

      const created = await api.post(path).send(requestExample).expect(201)
      const success =
        create.responses['201'].content['application/json'].example
      expect(success).toMatchObject({
        success: created.body.success,
        statusCode: created.body.statusCode,
        method: created.body.method,
        data: requestExample,
      })
      expect(Object.keys(success.data).sort()).toEqual(
        Object.keys(created.body.data).sort()
      )

      const invalid = await api.post(path).send({ title: '  ' }).expect(422)
      const failure =
        create.responses['422'].content['application/json'].example
      expect(failure).toEqual({
        ...invalid.body,
        timestamp: expect.any(String),
        path: '/api/v1/tasks',
        meta: { requestId: expect.any(String) },
      })
    })

    it.each([undefined, 'false'])(
      'hides the UI and schemas in production with DOCS_ENABLED=%s',
      async (docsEnabled) => {
        const originalDocsEnabled = process.env.DOCS_ENABLED
        const originalNodeEnv = process.env.NODE_ENV
        vi.stubEnv('NODE_ENV', 'production')
        vi.stubEnv('DOCS_ENABLED', docsEnabled)
        const fixture = await Test.createTestingModule({
          imports: [AppModule],
        }).compile()
        const disabled = fixture.createNestApplication(
          new ApplicationExpressAdapter()
        )
        try {
          configureApplication(disabled)
          await disabled.init()
          const api = request(disabled.getHttpServer())
          for (const path of ['/docs', '/openapi.json', '/docs-yaml']) {
            expect((await api.get(path)).status).toBe(404)
          }
          await api.get('/health/live').expect(200)
        } finally {
          await disabled.close()
          vi.stubEnv('DOCS_ENABLED', originalDocsEnabled)
          vi.stubEnv('NODE_ENV', originalNodeEnv)
        }
      }
    )

    it('documents optional task descriptions as nullable strings', async () => {
      const response = await request(app.getHttpServer())
        .get('/openapi.json')
        .expect(200)

      for (const name of ['CreateTaskDto', 'UpdateTaskDto']) {
        const schema = response.body.components.schemas[name]
        expect(schema.properties.description).toMatchObject({
          type: 'string',
          nullable: true,
        })
        expect(schema.required ?? []).not.toContain('description')
      }
    })

    it('/openapi.json (GET) should document success payloads inside the envelope', () => {
      return request(app.getHttpServer())
        .get('/openapi.json')
        .expect(200)
        .expect((response) => {
          const listSchema =
            response.body.paths[`${apiPrefix}/tasks`].get.responses['200']
              .content['application/json'].schema

          expect(listSchema.allOf[0].$ref).toBe(
            '#/components/schemas/SuccessEnvelopeDto'
          )
          expect(listSchema.allOf[1].properties.data.$ref).toBe(
            '#/components/schemas/PaginatedTasksResponseDto'
          )

          const createSchema =
            response.body.paths[`${apiPrefix}/tasks`].post.responses['201']
              .content['application/json'].schema

          expect(createSchema.allOf[0].$ref).toBe(
            '#/components/schemas/SuccessEnvelopeDto'
          )
          expect(createSchema.allOf[1].properties.data.$ref).toBe(
            '#/components/schemas/TaskResponseDto'
          )

          // 204 has no body, so it must not advertise an envelope.
          const deleteResponses =
            response.body.paths[`${apiPrefix}/tasks/{id}`].delete.responses
          expect(deleteResponses['204'].content).toBeUndefined()

          // The 422 body maps each field to an array of messages.
          const failure =
            response.body.components.schemas.ValidationErrorEnvelopeDto
          expect(failure.required).toEqual(
            expect.arrayContaining(['success', 'error', 'errors'])
          )
          expect(failure.properties.errors.additionalProperties).toEqual({
            type: 'array',
            items: { type: 'string' },
          })
        })
    })
  })

  describe('Metrics', () => {
    it('/metrics (GET) should return Prometheus metrics', () => {
      return request(app.getHttpServer())
        .get('/metrics')
        .expect(200)
        .expect('Content-Type', /text\/plain/)
        .expect((res) => {
          expect(res.text).toContain('http_requests_total')
          expect(res.text).toContain('http_request_duration_seconds')
          expect(res.text).toContain('process_cpu_user_seconds_total')
          expect(res.headers).not.toHaveProperty('x-ratelimit-limit')
        })
    })
  })

  describe('Tasks API', () => {
    let createdTaskId: string

    it('/api/v1/tasks (GET) should return paginated tasks', async () => {
      const response = await request(app.getHttpServer())
        .get(`${apiPrefix}/tasks`)
        .expect(200)

      const data = dataOf<PaginatedTaskResponse>(response.body)
      expect(Array.isArray(data.data)).toBe(true)
      expect(data.meta).toMatchObject({
        page: 1,
        pageSize: 20,
      })
      expect(typeof data.meta.total).toBe('number')
    })

    it('/api/v1/tasks (POST) should create a task', async () => {
      const createTaskDto = {
        title: 'Test Task',
        description: 'This is a test task',
        priority: 5,
      }

      const response = await request(app.getHttpServer())
        .post(`${apiPrefix}/tasks`)
        .send(createTaskDto)
        .expect(201)

      const data = dataOf<TaskResponse>(response.body)

      expect(data).toHaveProperty('id')
      expect(data).toHaveProperty('title', createTaskDto.title)
      expect(data).toHaveProperty('description', createTaskDto.description)
      expect(data).toHaveProperty('priority', createTaskDto.priority)
      expect(data).toHaveProperty('status', 'PENDING')

      createdTaskId = data.id
    })

    it('/api/v1/tasks (POST) should validate input - missing title', async () => {
      const response = await request(app.getHttpServer())
        .post(`${apiPrefix}/tasks`)
        .send({
          description: 'Task without title',
        })
        .expect(422)

      expect(response.body).toHaveProperty('message')
      expect(response.body).toHaveProperty('errors')
      expect(response.body).toMatchObject({
        success: false,
        statusCode: 422,
        method: 'POST',
        error: 'ValidationError',
      })
      expect(response.body.path).toContain(`${apiPrefix}/tasks`)
      expect(response.body.meta).toHaveProperty('requestId')
    })

    it('/api/v1/tasks (POST) should validate input - invalid priority', async () => {
      const response = await request(app.getHttpServer())
        .post(`${apiPrefix}/tasks`)
        .send({
          title: 'Test Task',
          priority: 15, // Max is 10
        })
        .expect(422)

      expect(response.body).toHaveProperty('message')
      expect(response.body).toHaveProperty('errors')
    })

    it('/api/v1/tasks (POST) should validate input - invalid status', async () => {
      const response = await request(app.getHttpServer())
        .post(`${apiPrefix}/tasks`)
        .send({
          title: 'Test Task',
          status: 'INVALID_STATUS',
        })
        .expect(422)

      expect(response.body).toHaveProperty('message')
      expect(response.body).toHaveProperty('errors')
    })

    it('/api/v1/tasks/:id (GET) should return a task', async () => {
      const response = await request(app.getHttpServer())
        .get(`${apiPrefix}/tasks/${createdTaskId}`)
        .expect(200)

      const data = dataOf<TaskResponse>(response.body)

      expect(data).toHaveProperty('id', createdTaskId)
      expect(data).toHaveProperty('title', 'Test Task')
    })

    it('/api/v1/tasks/:id (GET) should return 404 for non-existent task', async () => {
      const response = await request(app.getHttpServer())
        .get(`${apiPrefix}/tasks/non_existent_id`)
        .expect(404)

      expect(response.body).toHaveProperty('message')
      expect(response.body).toHaveProperty('statusCode', 404)
      expect(response.body).toMatchObject({
        success: false,
        method: 'GET',
      })
      expect(response.body.path).toContain(`${apiPrefix}/tasks/non_existent_id`)
      expect(response.body.meta).toHaveProperty('requestId')
    })

    it('/api/v1/tasks/:id (PATCH) should update a task', async () => {
      const updateTaskDto = {
        title: 'Updated Task Title',
        status: 'IN_PROGRESS',
      }

      const response = await request(app.getHttpServer())
        .patch(`${apiPrefix}/tasks/${createdTaskId}`)
        .send(updateTaskDto)
        .expect(200)

      const data = dataOf<TaskResponse>(response.body)

      expect(data).toHaveProperty('id', createdTaskId)
      expect(data).toHaveProperty('title', updateTaskDto.title)
      expect(data).toHaveProperty('status', updateTaskDto.status)
    })

    it('/api/v1/tasks/:id (PATCH) should return 404 for non-existent task', async () => {
      const response = await request(app.getHttpServer())
        .patch(`${apiPrefix}/tasks/non_existent_id`)
        .send({ title: 'New Title' })
        .expect(404)

      expect(response.body).toHaveProperty('statusCode', 404)
    })

    it('/api/v1/tasks?status=IN_PROGRESS (GET) should filter by status', async () => {
      const response = await request(app.getHttpServer())
        .get(`${apiPrefix}/tasks?status=IN_PROGRESS`)
        .expect(200)

      const data = dataOf<PaginatedTaskResponse>(response.body)

      expect(Array.isArray(data.data)).toBe(true)
      for (const task of data.data) {
        expect(task.status).toBe('IN_PROGRESS')
      }
    })

    it('/api/v1/tasks (GET) rejects an invalid status with the error envelope', async () => {
      const response = await request(app.getHttpServer())
        .get(`${apiPrefix}/tasks?status=INVALID_STATUS`)
        .expect(422)

      expect(response.body).toMatchObject({
        success: false,
        statusCode: 422,
        method: 'GET',
        error: 'ValidationError',
      })
      expect(Object.keys(response.body.errors)).toEqual(['status'])
      expect(response.body.errors.status[0]).toContain('PENDING')
      expect(JSON.stringify(response.body.errors)).not.toContain(
        'INVALID_STATUS'
      )
      expect(response.body.meta).toHaveProperty('requestId')
    })

    it('/api/v1/tasks?priority=5 (GET) should filter by priority', async () => {
      const response = await request(app.getHttpServer())
        .get(`${apiPrefix}/tasks?priority=5`)
        .expect(200)

      const data = dataOf<PaginatedTaskResponse>(response.body)

      expect(Array.isArray(data.data)).toBe(true)
      for (const task of data.data) {
        expect(task.priority).toBeGreaterThanOrEqual(5)
      }
    })

    it('/api/v1/tasks/:id (DELETE) should delete a task', async () => {
      await request(app.getHttpServer())
        .delete(`${apiPrefix}/tasks/${createdTaskId}`)
        .expect(204)
        .expect((response) => {
          expect(response.text).toBe('')
        })
    })

    it('/api/v1/tasks/:id (GET) should return 404 after deletion', async () => {
      const response = await request(app.getHttpServer())
        .get(`${apiPrefix}/tasks/${createdTaskId}`)
        .expect(404)

      expect(response.body).toHaveProperty('statusCode', 404)
    })

    it('/api/v1/tasks/:id (DELETE) should return 404 for non-existent task', async () => {
      const response = await request(app.getHttpServer())
        .delete(`${apiPrefix}/tasks/non_existent_id`)
        .expect(404)

      expect(response.body).toHaveProperty('statusCode', 404)
    })
  })

  describe('Input and error rules', () => {
    const post = (body: string | object, type = 'application/json') =>
      request(app.getHttpServer())
        .post(`${apiPrefix}/tasks`)
        .set('Content-Type', type)
        .send(body)

    it.each([
      ['a blank title', { title: '   ' }],
      ['a null character', { title: 'a\u0000b' }],
      ['an unknown field', { title: 'a', unexpected: true }],
      ['an array body', [1]],
    ])('rejects %s with 422', async (_label, body) => {
      const response = await post(body).expect(422)
      expect(response.body).toMatchObject({
        success: false,
        statusCode: 422,
        error: 'ValidationError',
      })
    })

    it.each([
      ['a blank title', { title: '   ' }, 'title'],
      ['an unknown field', { title: 'a', unexpected: true }, 'unexpected'],
      ['a reserved field', { title: 'a', prototype: 1 }, 'prototype'],
      ['an array body', [1], 'body'],
    ])('names the field that failed for %s', async (_label, body, field) => {
      const response = await post(body).expect(422)
      expect(Object.keys(response.body.errors)).toEqual([field])
      for (const messages of Object.values<string[]>(response.body.errors)) {
        expect(messages.length).toBeGreaterThan(0)
      }
    })

    it('names the query parameter that failed', async () => {
      const response = await request(app.getHttpServer())
        .get(`${apiPrefix}/tasks?pageSize=0`)
        .expect(422)
      expect(response.body.error).toBe('ValidationError')
      expect(Object.keys(response.body.errors)).toEqual(['pageSize'])
    })

    it('rejects a body that is not JSON with the error envelope', async () => {
      const text = await post('title=a', 'text/plain')
      expect(text.status).toBe(422)
      expect(text.body.success).toBe(false)

      const broken = await post('{"title":')
      expect(broken.status).toBe(400)
      expect(broken.body).toMatchObject({ success: false, statusCode: 400 })
    })

    it.each(['page=0', 'page=abc', 'pageSize=101', 'priority=abc'])(
      'rejects the query %s with 422',
      async (query) => {
        const response = await request(app.getHttpServer()).get(
          `${apiPrefix}/tasks?${query}`
        )
        expect(response.status).toBe(422)
      }
    )

    it('clears a description with null and leaves other fields alone', async () => {
      const created = await post({
        title: 'Keep',
        description: 'x',
        priority: 4,
      }).expect(201)
      const id = (created.body as { data: TaskResponse }).data.id

      const updated = await request(app.getHttpServer())
        .patch(`${apiPrefix}/tasks/${id}`)
        .send({ description: null })
        .expect(200)
      expect(dataOf<TaskResponse>(updated.body)).toMatchObject({
        title: 'Keep',
        description: null,
        priority: 4,
      })

      await request(app.getHttpServer())
        .patch(`${apiPrefix}/tasks/${id}`)
        .send({ title: null })
        .expect(422)
      await request(app.getHttpServer())
        .delete(`${apiPrefix}/tasks/${id}`)
        .expect(204)
    })

    it('replaces an unsafe request ID', async () => {
      const response = await request(app.getHttpServer())
        .get(`${apiPrefix}/tasks`)
        .set('X-Request-ID', 'bad id <script>')
      expect(response.headers['x-request-id']).toMatch(/^[\w.-]{1,128}$/)
    })

    it('counts unmatched requests under one metric route', async () => {
      await request(app.getHttpServer()).get('/__scan__/one').expect(404)
      const metrics = await request(app.getHttpServer()).get('/metrics')
      expect(metrics.text).toContain('route="unmatched",status="404"')
      expect(metrics.text).not.toContain('__scan__')
    })

    it('answers an unknown task ID containing a null character with 404', async () => {
      const response = await request(app.getHttpServer()).get(
        `${apiPrefix}/tasks/a%00b`
      )
      expect(response.status).toBe(404)
    })
  })
})
