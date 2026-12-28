import { ArgumentMetadata, Injectable, ValidationPipe } from '@nestjs/common'
import { ClassConstructor, plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'

import { validationError } from '../validation/index.js'

@Injectable()
export class GlobalValidationPipe extends ValidationPipe {
  override async transform(
    value: unknown,
    metadata: ArgumentMetadata
  ): Promise<unknown> {
    const { metatype, type } = metadata
    if (!metatype || !this.toValidate(metadata)) return value

    if (
      type === 'body' &&
      (typeof value !== 'object' || value === null || Array.isArray(value))
    ) {
      throw validationError({ body: ['Request body must be a JSON object'] })
    }

    // Nest's default transform silently drops "prototype" before validation.
    // Keep unknown fields visible to the whitelist, including in nested DTOs.
    const dto = plainToInstance(metatype as ClassConstructor<object>, value)
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    })
    if (errors.length > 0) {
      throw validationError(this.groupValidationErrors(errors))
    }

    return dto
  }
}
