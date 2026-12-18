import { Global, Module } from '@nestjs/common'

import { MetricsController } from './metrics.controller.js'
import { MetricsService } from './metrics.service.js'

/**
 * Metrics Module
 *
 * Provides Prometheus-compatible metrics collection and exposure.
 * This module is global to allow any service to access MetricsService for custom metrics.
 */
@Global()
@Module({
  controllers: [MetricsController],
  providers: [MetricsService],
  exports: [MetricsService],
})
export class MetricsModule {}
