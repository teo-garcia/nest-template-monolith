import { UnprocessableEntityException } from '@nestjs/common'
import { Type } from 'class-transformer'
import { IsString, Max, ValidateNested } from 'class-validator'
import { describe, expect, it } from 'vitest'

import { GlobalValidationPipe } from './validation.pipe.js'

class Inner {
  @Max(10)
  size!: number
}

class Sample {
  @IsString()
  name!: string

  @ValidateNested()
  @Type(() => Inner)
  inner!: Inner
}

const pipe = new GlobalValidationPipe()
const body = (value: unknown) =>
  pipe.transform(value, { type: 'body', metatype: Sample })

const failure = async (value: unknown) => {
  const error = await body(value).catch((error_: unknown) => error_)
  expect(error).toBeInstanceOf(UnprocessableEntityException)
  return (error as UnprocessableEntityException).getResponse() as {
    error: string
    errors: Record<string, string[]>
  }
}

describe('GlobalValidationPipe', () => {
  it('maps each failing field to its messages', async () => {
    const response = await failure({ name: 1, inner: { size: 99 }, extra: 1 })
    expect(response.error).toBe('ValidationError')
    expect(Object.keys(response.errors).sort()).toEqual([
      'extra',
      'inner.size',
      'name',
    ])
    expect(JSON.stringify(response.errors)).not.toContain('99')
  })

  it('reports a body that is not an object under "body"', async () => {
    const response = await failure([1])
    expect(response.errors).toEqual({
      body: ['Request body must be a JSON object'],
    })
  })
})
