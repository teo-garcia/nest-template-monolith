<div align="center">

# NestJS Template Monolith

**Production-ready NestJS monolith with Prisma, Redis caching, health checks,
and metrics**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-24.15+-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-11+-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![NestJS](https://img.shields.io/badge/NestJS-12-E0234E?logo=nestjs&logoColor=white)](https://nestjs.com)
[![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)](https://prisma.io)

Part of the [@teo-garcia/stack](https://github.com/teo-garcia/stack) ecosystem

</div>

---

## Features

| Category          | Technologies                                          |
| ----------------- | ----------------------------------------------------- |
| **Framework**     | NestJS 12 with native ESM and modular architecture    |
| **Database**      | Prisma ORM with PostgreSQL                            |
| **Cache**         | Redis for caching                                     |
| **Observability** | Health checks, Prometheus metrics, structured logging |
| **Type Safety**   | TypeScript with strict mode                           |
| **Testing**       | Vitest with SWC for unit and E2E tests                |
| **Code Quality**  | ESLint, Prettier, Husky, commitlint                   |
| **DevOps**        | Docker, GitHub Actions CI/CD                          |

---

## Requirements

- Node.js 24.15+ on the 24.x line, or Node.js 26+ (matches the Nest CLI
  generators)
- pnpm 11 (the exact version is pinned in `package.json`)
- Docker and Docker Compose
- PostgreSQL
- Redis

---

## Quick Start

```bash
pnpm install
cp .env.example .env
cp .env.test.example .env.test
docker compose up -d db redis
pnpm db:generate
pnpm db:migrate
pnpm dev
```

The app starts on `http://localhost:3000`. Development runs enable Swagger UI at
`/docs` and the schema at `/openapi.json` by default. Open **Tasks**, expand
**POST /api/v1/tasks**, and select **Try it out** to submit the example. To see
the validation response, change the title to spaces and submit again. Swagger
sends requests to the current origin by default. Set `OPENAPI_SERVER_URL` to
override the API base URL.

---

Run `make help` to list the available shortcuts for the pnpm scripts.

---

## Scripts

| Command            | Description                            |
| ------------------ | -------------------------------------- |
| `pnpm dev`         | Start with hot reload                  |
| `pnpm build`       | Create production build                |
| `pnpm check`       | Run lint, typecheck, format, and tests |
| `pnpm start:prod`  | Run production server                  |
| `pnpm test`        | Run unit tests                         |
| `pnpm test:e2e`    | Run E2E tests                          |
| `pnpm test:cov`    | Unit and E2E tests, one coverage total |
| `pnpm lint:es`     | Lint and fix with ESLint               |
| `pnpm lint:ts`     | TypeScript type checking               |
| `pnpm format`      | Format with Prettier                   |
| `pnpm db:migrate`  | Run database migrations                |
| `pnpm db:generate` | Generate Prisma client                 |
| `pnpm db:seed`     | Seed deterministic sample data         |
| `pnpm db:studio`   | Open Prisma Studio                     |
| `pnpm db:deploy`   | Deploy migrations (production)         |

---

## Migration Safety

Run Prisma migrations as a pre-deploy step with `pnpm db:deploy` before the new
application version starts. Do not run migrations from application startup,
request handlers, seed scripts, or tests that point at a shared database.

For container deployments, build the separate migration target from the same
commit as the application image. It includes the pinned Prisma CLI, config,
schema, and migration history; the application image contains runtime
dependencies only:

```bash
docker build -f docker/Dockerfile --target migration -t nest-migration:release .
docker run --rm --network <application-network> \
  --env DATABASE_URL nest-migration:release
```

Supply `DATABASE_URL` through the deployment's secret environment. Run this job
successfully before starting the new application version. Re-running it with no
pending migrations leaves the schema unchanged.

Production migrations must be backward-compatible with the currently running
version. Use expand-contract changes: add nullable columns, new tables, and new
indexes before code depends on them; backfill explicitly when needed; deploy
code that stops reading the old shape; then remove or narrow schema in a later
release.

`pnpm db:deploy` is safe to re-run when there are no pending migrations.
`pnpm db:seed` replaces the sample task rows and is only for disposable
local/test databases. It runs TypeScript with `tsx`; the Prisma client is
generated as ESM with `.js` imports for both the production build and the seed
runner. Production rollback is a database backup restore plus compatible code,
or a forward-fix migration. Prisma does not provide a production `db:rollback`
command in this template; `pnpm db:reset` is local/test-only.

Avoid destructive one-step migrations, renaming columns without a compatibility
window, adding non-null columns without defaults/backfills, and combining schema
contraction with the first code release that stops using the old shape.

---

## Health and Observability

| Endpoint            | Description                                    |
| ------------------- | ---------------------------------------------- |
| `GET /health/live`  | Liveness probe                                 |
| `GET /health/ready` | Readiness probe (checks Redis + DB)            |
| `GET /health`       | Full dependency health summary                 |
| `GET /metrics`      | Prometheus metrics when `METRICS_ENABLED=true` |

Structured JSON logs via Winston with daily rotation and request ID tracking. An
incoming `X-Request-ID` is kept only if it matches `^[A-Za-z0-9._-]{1,128}$`;
otherwise a new one is generated. Requests that match no route are counted in
metrics with `route="unmatched"`. The server emits `app.ready` once it listens.
Each response produces one `request` event with the matched route pattern,
method, status, elapsed milliseconds and request ID. Look up `request_id` in
production JSON or `id=` in development. An aborted request has status 499.

### Errors and outages

- Invalid input (bad body, unknown fields, blank titles, NUL characters, bad
  `page`/`pageSize`/`status`) returns a 422 error envelope with
  `error: "ValidationError"` and `errors`, a map from each field (or query
  parameter; a dotted path for nested fields; `body` when the body is not an
  object) to its messages. Task IDs are strings. Broken JSON returns 400, an
  oversized body 413. Unknown or malformed task IDs return 404.
- Unexpected errors return a generic 500 envelope; use the request ID to find
  the failed route and status in the logs.
- Redis down: requests keep working (rate limiting fails open) and readiness
  returns 503. Redis commands time out after 1 second.
- Database down: readiness returns 503 and requests fail with an enveloped 500
  after at most 3 seconds. Both dependencies are picked up again on return.

### Rate limiting and proxies

Limits are per client address. With `TRUST_PROXY_HOPS=0` the socket address is
used and `X-Forwarded-For` is ignored. With `N`, the Nth entry from the right of
`X-Forwarded-For` is used (`1` is the entry nginx appends, as in
`docker-compose.prod.yml`); a missing or invalid entry falls back to the socket
address. A 429 carries `X-RateLimit-Limit`, `-Remaining`, `-Reset` and
`Retry-After`.

The development, production, and Docker entrypoints register OpenTelemetry's ESM
loader hook. Startup loads `.env`, starts telemetry, then dynamically imports
the application so instrumented dependencies load in the correct order. Keep
this ordering and loader when adding another entrypoint. Set
`OTEL_ENABLED=false` to disable tracing; otherwise configure `OTEL_SERVICE_NAME`
and `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` for your collector. Logs default to
Winston output and metrics to Prometheus; additional OpenTelemetry exporters
require explicit `OTEL_LOGS_EXPORTER` or `OTEL_METRICS_EXPORTER` settings.

---

## Environment Variables

| Variable             | Description                             | Default                                 |
| -------------------- | --------------------------------------- | --------------------------------------- |
| `PORT`               | Direct and development Compose port     | `3000`                                  |
| `HTTP_PORT`          | Nginx host port in production compose   | `8080`                                  |
| `API_PREFIX`         | Versioned API route prefix              | `/api/v1`                               |
| `DOCS_ENABLED`       | Enables Swagger UI and the schema       | `false` in production, `true` otherwise |
| `OPENAPI_SERVER_URL` | Server URL advertised in OpenAPI output | `/`                                     |
| `DATABASE_URL`       | PostgreSQL connection string            | Required                                |
| `DATABASE_POOL_MAX`  | Maximum PostgreSQL pool size            | `10`                                    |
| `REDIS_HOST`         | Redis server host                       | `localhost`                             |
| `REDIS_PORT`         | Redis server port                       | `6379`                                  |
| `METRICS_ENABLED`    | Enables `/metrics` and metric recording | `true`                                  |
| `TRUST_PROXY_HOPS`   | Trusted reverse proxies (see below)     | `0`                                     |
| `LOG_LEVEL`          | Logging verbosity                       | `debug`                                 |

See `.env.example` for the full list.

### Environment Promotion

Use `.env.example` as the complete variable inventory, then review values before
promoting beyond local development:

- Set `NODE_ENV=production`, `LOG_LEVEL=info`, and `LOG_OUTPUT=json`.
- The UI and schema default to disabled in production. Set `DOCS_ENABLED=true`
  only when you intend to expose both routes.
- Replace local Postgres, Redis, and pgAdmin defaults; pgAdmin is local-only.
- Set `CORS_ORIGIN` to the deployed frontend origin. Do not use wildcards.
- Keep `DATABASE_SYNCHRONIZE=false`; production schema changes go through
  `pnpm db:deploy`.
- Use `docker-compose.prod.yml` for a production-like local smoke test:
  `docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build`.
  Set `HTTP_PORT` to change the public nginx port. In production Compose, nginx
  always forwards to `app:3000` regardless of `PORT`. The app, Postgres and
  Redis stay internal to the Compose network.

### Container Releases

Pushing a `vX.Y.Z` tag verifies the production image, then publishes semver tags
to `ghcr.io/<owner>/<repository>` with an SBOM and provenance attestation. Run
`pnpm db:deploy` as a separate pre-deploy step. Roll back application code by
deploying a prior immutable image digest; keep database changes compatible with
both versions.

---

## Project Structure

| Path                  | Purpose                                              |
| --------------------- | ---------------------------------------------------- |
| `src/modules/tasks/`  | Sample tasks domain with controllers and services    |
| `src/shared/health/`  | Health checks and readiness probes                   |
| `src/shared/metrics/` | Prometheus instrumentation                           |
| `src/config/`         | Environment, Swagger, logger, and application config |
| `prisma/`             | Prisma schema, migrations, and seed data             |
| `test/`               | E2E coverage                                         |
| `docker/`             | Development and production container files           |

---

## Shared Configs

| Package                              | Role                |
| ------------------------------------ | ------------------- |
| `@teo-garcia/eslint-config-shared`   | ESLint rules        |
| `@teo-garcia/prettier-config-shared` | Prettier formatting |
| `@teo-garcia/tsconfig-shared`        | TypeScript settings |

---

## Related Templates

| Template                          | Description                 |
| --------------------------------- | --------------------------- |
| `next-template-fullstack`         | Next.js full-stack app      |
| `react-router-template-fullstack` | React Router full-stack app |
| `fastapi-template-monolith`       | FastAPI equivalent          |

---

## License

MIT

---

<div align="center">
  <sub>Built by <a href="https://github.com/teo-garcia">teo-garcia</a></sub>
</div>
