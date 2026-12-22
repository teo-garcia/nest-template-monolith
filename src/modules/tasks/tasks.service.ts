import { Injectable, NotFoundException } from '@nestjs/common'

import { Task, TaskStatus } from '../../generated/prisma/client.js'
import { PrismaService } from '../../shared/prisma/index.js'
import { CreateTaskDto, UpdateTaskDto } from './dto/index.js'

export interface TaskListOptions {
  status?: TaskStatus
  priority?: number
  page: number
  pageSize: number
}

export interface PaginationMeta {
  total: number
  page: number
  pageSize: number
}

export interface PaginatedTasks {
  data: Task[]
  meta: PaginationMeta
}

/**
 * Tasks Service
 *
 * Handles all business logic for task operations.
 * Uses Prisma for database operations.
 *
 * Operations:
 * - create: Create a new task
 * - findAll: Get all tasks with optional filters
 * - findOne: Get a single task by ID
 * - update: Update a task
 * - remove: Delete a task
 */
@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Create a new task
   *
   * @param createTaskDto - Task data from request body
   * @returns The created task
   */
  async create(createTaskDto: CreateTaskDto): Promise<Task> {
    return this.prisma.task.create({
      data: {
        title: createTaskDto.title,
        description: createTaskDto.description,
        status: createTaskDto.status ?? TaskStatus.PENDING,
        priority: createTaskDto.priority ?? 0,
      },
    })
  }

  /**
   * Find all tasks with optional filtering
   *
   * @param status - Optional status filter
   * @param priority - Optional minimum priority filter
   * @returns Paginated tasks matching the criteria
   */
  async findAll(options: TaskListOptions): Promise<PaginatedTasks> {
    const { page, pageSize, priority, status } = options

    // Build dynamic where clause based on provided filters
    const where: { status?: TaskStatus; priority?: { gte: number } } = {}

    if (status) {
      where.status = status
    }

    if (priority !== undefined) {
      where.priority = { gte: priority }
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])

    return {
      data,
      meta: {
        total,
        page,
        pageSize,
      },
    }
  }

  /**
   * Find a single task by ID
   *
   * @param id - Task ID
   * @returns The task
   * @throws NotFoundException if task not found
   */
  async findOne(id: string): Promise<Task> {
    // PostgreSQL rejects NUL in text, so such an ID can never exist.
    const task = id.includes('\0')
      ? null
      : await this.prisma.task.findUnique({ where: { id } })

    if (!task) {
      throw new NotFoundException(`Task with ID ${id} not found`)
    }

    return task
  }

  /**
   * Update a task
   *
   * @param id - Task ID
   * @param updateTaskDto - Fields to update
   * @returns The updated task
   * @throws NotFoundException if task not found
   */
  async update(id: string, updateTaskDto: UpdateTaskDto): Promise<Task> {
    // First check if task exists
    await this.findOne(id)

    return this.prisma.task.update({
      where: { id },
      data: updateTaskDto,
    })
  }

  /**
   * Delete a task
   *
   * @param id - Task ID
   * @returns Nothing
   * @throws NotFoundException if task not found
   */
  async remove(id: string): Promise<void> {
    // First check if task exists
    await this.findOne(id)

    await this.prisma.task.delete({
      where: { id },
    })
  }
}
