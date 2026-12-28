import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'

export class ErrorMetaDto {
  @ApiProperty()
  requestId!: string
}

export class ErrorEnvelopeDto {
  @ApiProperty({ enum: [false] })
  success!: false

  @ApiProperty({ minimum: 400 })
  statusCode!: number

  @ApiProperty({ format: 'date-time' })
  timestamp!: string

  @ApiProperty()
  path!: string

  @ApiProperty()
  method!: string

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
  })
  message!: string | string[]

  @ApiProperty()
  error!: string

  @ApiPropertyOptional({ type: ErrorMetaDto })
  meta?: ErrorMetaDto
}

/** The 422 body: every field that failed, with sentences a form can show. */
export class ValidationErrorEnvelopeDto extends ErrorEnvelopeDto {
  @ApiProperty({
    additionalProperties: {
      type: 'array',
      items: { type: 'string' },
    },
    description:
      'Field (or query parameter, dotted path when nested, "body" when the body is not an object) to its messages.',
  })
  errors!: Record<string, string[]>
}
