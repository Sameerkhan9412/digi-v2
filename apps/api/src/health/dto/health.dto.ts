import { APP_ENVS, type AppEnv } from '@digimart/shared';
import { ApiProperty } from '@nestjs/swagger';

export class HealthDto {
  @ApiProperty({ enum: ['ok'], example: 'ok' })
  status!: 'ok';

  @ApiProperty({ example: 'api' })
  service!: string;

  @ApiProperty({ description: 'Image tag / git SHA of the running build.', example: '3f9c2ab' })
  version!: string;

  @ApiProperty({ enum: APP_ENVS, example: 'staging' })
  environment!: AppEnv;

  @ApiProperty({ example: 3605.2 })
  uptimeSeconds!: number;

  @ApiProperty({ format: 'date-time', example: '2026-11-08T10:15:30.000Z' })
  timestamp!: string;
}

export const DEPENDENCY_NAMES = ['database', 'redis'] as const;
export type DependencyName = (typeof DEPENDENCY_NAMES)[number];

export class DependencyCheckDto {
  @ApiProperty({ enum: DEPENDENCY_NAMES, example: 'database' })
  name!: DependencyName;

  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  status!: 'up' | 'down';

  @ApiProperty({ example: 3 })
  latencyMs!: number;
}

export class ReadinessDto {
  @ApiProperty({ enum: ['ok', 'unavailable'], example: 'ok' })
  status!: 'ok' | 'unavailable';

  @ApiProperty({ type: [DependencyCheckDto] })
  checks!: DependencyCheckDto[];
}
