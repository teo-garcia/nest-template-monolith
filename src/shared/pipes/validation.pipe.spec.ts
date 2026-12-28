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
  it('returns DTO instances, including nested objects', async () => {
    const result = await body({ name: 'a', inner: { size: 1 } })
    expect(result).toBeInstanceOf(Sample)
    expect(result).toHaveProperty('inner', expect.any(Inner))
  })

  it('leaves repeated query values intact for strict parsing', async () => {
    const values = ['1', '2']
    const result = await pipe.transform(values, {
      type: 'query',
      data: 'page',
      metatype: String,
    })
    expect(result).toBe(values)
  })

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

  it('reports reserved fields alongside ordinary validation failures', async () => {
    const response = await failure({
      name: 1,
      inner: { size: 1, prototype: 1 },
    })
    expect(Object.keys(response.errors).sort()).toEqual([
      'inner.prototype',
      'name',
    ])
  })

  it('reports a body that is not an object under "body"', async () => {
    const response = await failure([1])
    expect(response.errors).toEqual({
      body: ['Request body must be a JSON object'],
    })
  })
})
