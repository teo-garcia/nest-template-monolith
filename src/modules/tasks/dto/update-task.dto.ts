import { ApiPropertyOptional } from '@nestjs/swagger'
import {
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator'

import { TaskStatus } from '../../../generated/prisma/client.js'
import {
  IsRequiredText,
  IsStoredText,
} from '../../../shared/validation/index.js'

export class UpdateTaskDto {
  @ApiPropertyOptional({ example: 'Updated title', maxLength: 255 })
  @IsRequiredText()
  @ValidateIf((_, value) => value !== undefined)
  @MaxLength(255)
  title?: string

  @ApiPropertyOptional({
    example: 'Updated description',
    maxLength: 2000,
    nullable: true,
    type: String,
  })
  @IsStoredText()
  @IsOptional()
  @MaxLength(2000)
  description?: string | null

  @ApiPropertyOptional({ enum: TaskStatus })
  @IsEnum(TaskStatus)
  @ValidateIf((_, value) => value !== undefined)
  status?: TaskStatus

  @ApiPropertyOptional({ example: 8, minimum: 0, maximum: 10 })
  @IsInt()
  @ValidateIf((_, value) => value !== undefined)
  @Min(0)
  @Max(10)
  priority?: number
}
