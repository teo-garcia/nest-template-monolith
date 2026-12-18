import { applyDecorators } from '@nestjs/common'
import {
  IsNotEmpty,
  IsString,
  Matches,
  ValidationOptions,
} from 'class-validator'

// PostgreSQL text cannot store NUL, so reject it before it reaches the driver.
const NO_NULL_CHARACTER = new RegExp(String.raw`^[^\u0000]*$`)

/** A string that is safe to store: no NUL characters. */
export const IsStoredText = () =>
  applyDecorators(
    IsString(),
    Matches(NO_NULL_CHARACTER, {
      message: '$property must not contain null characters',
    })
  )

/** A stored string with at least one non-whitespace character. */
export const IsRequiredText = (options?: ValidationOptions) =>
  applyDecorators(
    IsStoredText(),
    IsNotEmpty(options),
    Matches(/\S/, { message: '$property must not be blank' })
  )
