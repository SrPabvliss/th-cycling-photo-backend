import { Controller, Get, Inject } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { Public } from '@shared/auth'
import type { FeatureFlagSnapshot } from '../../domain/feature-flag-catalog'
import { FEATURE_FLAGS, type IFeatureFlags } from '../../domain/ports/feature-flags.port'

@ApiTags('feature-flags')
@Controller('feature-flags')
export class FeatureFlagsController {
  constructor(@Inject(FEATURE_FLAGS) private readonly featureFlags: IFeatureFlags) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Feature flags for a visitor without a session',
    description: 'A signed-in user reads their own flags in GET /auth/me instead.',
  })
  forVisitor(): FeatureFlagSnapshot {
    return this.featureFlags.snapshot(null)
  }
}
