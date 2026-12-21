# NestJS monolith

Started from
[`nest-template-monolith`](https://github.com/teo-garcia/nest-template-monolith).
Setup, commands, and settings are in the README.

The tasks module is the worked example: `src/modules/tasks` (controller,
service, DTOs). Copy its shape for a new module, and delete it once the project
has its own.

## Done means

- `pnpm check` passes, and so does `pnpm test:e2e` when behavior changes.
- The tests need their own PostgreSQL and Redis. The example settings use
  `localhost:5432` and `6379`; when another project owns those ports, pass
  different addresses instead of sharing its database.

## API contract

Clients, and the types generated from `/openapi.json`, depend on these:

- Success and error envelopes. A `422` has `error: "ValidationError"` and
  `errors`, a map from each field to an array of messages.
- camelCase fields, string ids, unknown fields rejected, errors without SQL or
  stack traces.
- Every new endpoint is documented exactly: required and nullable fields, enums,
  and the error responses it can return.

CI runs the shared suite against the production build, including PostgreSQL and
Redis outages. It exercises `/api/v1/tasks`, so remove the "Shared backend
conformance" step when you delete the tasks module.

## Data

- After editing `prisma/schema.prisma`, run `make db-migrate`, then
  `make db-generate`. `src/generated` is generated; leave it to Prisma.
- Applied migrations are permanent: change the schema with a new one. Migrations
  run as their own step (`make db-deploy`), never at application startup.

## Gotchas

- The project is native ESM: relative imports end in `.js`, even from `.ts`.
- Use `IsRequiredText` and `IsStoredText` from `src/shared/validation` for text.
  They reject blank text and null characters, which PostgreSQL cannot store.
- Use `@ValidateIf((_, value) => value !== undefined)` for optional update
  fields that cannot be null. `@IsOptional()` also lets `null` through.
- Request ids and metrics are middleware, so they also cover 404 and 429
  responses, which interceptors never see.
- Redis is optional at runtime. Code that uses it must keep the request working
  when it is down.
