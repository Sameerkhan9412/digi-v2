import { Controller, Get, HttpStatus, VERSION_NEUTRAL } from '@nestjs/common';
import { ERROR_CODES } from '@digimart/shared';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators';
import { AppException } from '../common/errors/app.exception';
import { ApiErrorResponses, ApiOkEnvelope } from '../common/swagger/api-envelope.decorator';
import { HealthDto, ReadinessDto } from './dto/health.dto';
import { HealthService } from './health.service';

/** Served at /health and /ready (outside /api/v1) for load balancers and orchestrators. */
@ApiTags('health')
@Public()
@Controller({ version: VERSION_NEUTRAL })
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('health')
  @ApiOperation({
    operationId: 'getHealth',
    summary: 'Liveness probe',
    description: 'Returns 200 while the process is running. Does not check dependencies.',
  })
  @ApiOkEnvelope(HealthDto)
  getHealth(): HealthDto {
    return this.health.liveness();
  }

  @Get('ready')
  @ApiOperation({
    operationId: 'getReadiness',
    summary: 'Readiness probe',
    description: 'Returns 200 when PostgreSQL and Redis are reachable, 503 otherwise.',
  })
  @ApiOkEnvelope(ReadinessDto)
  @ApiErrorResponses({
    status: 503,
    description: 'SERVICE_NOT_READY; `details` lists each dependency check.',
  })
  async getReadiness(): Promise<ReadinessDto> {
    const result = await this.health.readiness();
    if (result.status !== 'ok') {
      throw new AppException(
        ERROR_CODES.SERVICE_NOT_READY,
        'One or more dependencies are unavailable.',
        HttpStatus.SERVICE_UNAVAILABLE,
        result.checks,
      );
    }
    return result;
  }
}
