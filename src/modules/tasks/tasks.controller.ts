import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common'
import {
  ApiBody,
  ApiExtraModels,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiQuery,
  ApiTags,
  ApiUnprocessableEntityResponse,
  getSchemaPath,
} from '@nestjs/swagger'

import { TaskStatus } from '../../generated/prisma/client.js'
import {
  ApiEnvelopeResponse,
  ErrorEnvelopeDto,
  ValidationErrorEnvelopeDto,
} from '../../shared/dto/index.js'
import { validationError } from '../../shared/validation/index.js'
import {
  CreateTaskDto,
  PaginatedTasksResponseDto,
  TaskResponseDto,
  UpdateTaskDto,
} from './dto/index.js'
import { TasksService } from './tasks.service.js'

const createTaskExample = {
  title: 'Plan the release',
  description: 'Review the checklist',
  priority: 3,
  status: TaskStatus.PENDING,
}

@ApiTags('Tasks')
@ApiExtraModels(CreateTaskDto, PaginatedTasksResponseDto, ErrorEnvelopeDto)
@ApiUnprocessableEntityResponse({ type: ValidationErrorEnvelopeDto })
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  private parseStatus(value: string | undefined): TaskStatus | undefined {
    if (value === undefined) {
      return undefined
    }
    if (!Object.values(TaskStatus).includes(value as TaskStatus)) {
      throw validationError({
        status: [
          `status must be one of the following values: ${Object.values(TaskStatus).join(', ')}`,
        ],
      })
    }
    return value as TaskStatus
  }

  private parseInteger(
    name: string,
    value: string | undefined,
    defaultValue: number | undefined,
    min: number,
    max?: number
  ): number | undefined {
    if (value === undefined) {
      return defaultValue
    }

    const parsed = /^\d{1,9}$/.test(value) ? Number.parseInt(value, 10) : -1
    if (parsed < min || (max !== undefined && parsed > max)) {
      const range = max === undefined ? `at least ${min}` : `${min} to ${max}`
      throw validationError({
        [name]: [`${name} must be an integer from ${range}`],
      })
    }

    return parsed
  }

  @Post()
  @ApiBody({
    schema: { $ref: getSchemaPath(CreateTaskDto) },
    examples: { task: { value: createTaskExample } },
  })
  @ApiEnvelopeResponse(TaskResponseDto, {
    status: 201,
    description: 'The created task, wrapped in the success envelope.',
    example: {
      success: true,
      statusCode: 201,
      timestamp: '2026-12-28T15:00:00.006Z',
      path: '/api/v1/tasks',
      method: 'POST',
      data: {
        id: 'cmj94au810000fzjdbfmkoc7v',
        ...createTaskExample,
        createdAt: '2026-12-28T15:00:00.000Z',
        updatedAt: '2026-12-28T15:00:00.000Z',
      },
      meta: {
        requestId: '48249e48-654e-4b57-98db-582848205fc8',
        version: '1',
        duration: 6,
      },
    },
  })
  @ApiUnprocessableEntityResponse({
    type: ValidationErrorEnvelopeDto,
    description: 'Validation failed',
    example: {
      success: false,
      statusCode: 422,
      timestamp: '2026-12-28T15:00:01.000Z',
      path: '/api/v1/tasks',
      method: 'POST',
      message: 'Validation failed',
      error: 'ValidationError',
      errors: { title: ['title must not be blank'] },
      meta: { requestId: '4e4b21a8-7af6-4bd8-91c4-a74e0f886d46' },
    },
  })
  async create(@Body() createTaskDto: CreateTaskDto) {
    return this.tasksService.create(createTaskDto)
  }

  /**
   * Get all tasks with optional filtering
   *
   * @param status - Optional filter by task status
   * @param priority - Optional filter for minimum priority
   * @returns Paginated tasks
   *
   * Examples:
   * GET /api/v1/tasks
   * GET /api/v1/tasks?status=PENDING
   * GET /api/v1/tasks?priority=5
   * GET /api/v1/tasks?status=IN_PROGRESS&priority=3
   */
  @Get()
  @ApiQuery({ name: 'status', required: false, enum: TaskStatus })
  @ApiQuery({
    name: 'priority',
    required: false,
    description: 'Only tasks with at least this priority',
    schema: { type: 'integer', minimum: 0, maximum: 10 },
  })
  @ApiQuery({
    name: 'page',
    required: false,
    schema: { type: 'integer', minimum: 1, default: 1 },
  })
  @ApiQuery({
    name: 'pageSize',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
  })
  @ApiEnvelopeResponse(PaginatedTasksResponseDto, {
    description: 'A page of tasks, wrapped in the success envelope.',
  })
  async findAll(
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ) {
    return this.tasksService.findAll({
      status: this.parseStatus(status),
      priority: this.parseInteger('priority', priority, undefined, 0, 10),
      page: this.parseInteger('page', page, 1, 1) as number,
      pageSize: this.parseInteger('pageSize', pageSize, 20, 1, 100) as number,
    })
  }

  /**
   * Get a specific task by ID
   *
   * @param id - Task ID from URL parameter
   * @returns Task data
   * @throws NotFoundException if task not found
   *
   * Example:
   * GET /api/v1/tasks/clx1234567890
   */
  @Get(':id')
  @ApiEnvelopeResponse(TaskResponseDto, {
    description: 'The requested task, wrapped in the success envelope.',
  })
  @ApiNotFoundResponse({ type: ErrorEnvelopeDto })
  async findOne(@Param('id') id: string) {
    return this.tasksService.findOne(id)
  }

  /**
   * Update a task
   *
   * @param id - Task ID from URL parameter
   * @param updateTaskDto - Fields to update
   * @returns Updated task
   * @throws NotFoundException if task not found
   *
   * Example request:
   * PATCH /api/v1/tasks/clx1234567890
   * {
   *   "status": "COMPLETED"
   * }
   */
  @Patch(':id')
  @ApiEnvelopeResponse(TaskResponseDto, {
    description: 'The updated task, wrapped in the success envelope.',
  })
  @ApiNotFoundResponse({ type: ErrorEnvelopeDto })
  async update(@Param('id') id: string, @Body() updateTaskDto: UpdateTaskDto) {
    return this.tasksService.update(id, updateTaskDto)
  }

  /**
   * Delete a task
   *
   * @param id - Task ID from URL parameter
   * @returns Deleted task
   * @throws NotFoundException if task not found
   *
   * Example:
   * DELETE /api/v1/tasks/clx1234567890
   */
  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse({
    description: 'Task deleted. 204 carries no body, so it is not enveloped.',
  })
  @ApiNotFoundResponse({ type: ErrorEnvelopeDto })
  async remove(@Param('id') id: string) {
    await this.tasksService.remove(id)
  }
}
