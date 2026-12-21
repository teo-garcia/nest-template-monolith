import { UnprocessableEntityException } from '@nestjs/common'

/**
 * The one 422 shape: `errors` maps a field (the JSON field or query parameter
 * name, a dotted path for nested fields, `body` for a body that is not an
 * object) to plain sentences for a person. Never echo the raw input.
 */
export const validationError = (errors: Record<string, string[]>) =>
  new UnprocessableEntityException({
    message: 'Validation failed',
    error: 'ValidationError',
    errors,
    statusCode: 422,
  })
