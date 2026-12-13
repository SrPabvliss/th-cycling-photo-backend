import { Global, Module } from '@nestjs/common'
import { FEATURE_FLAGS } from './domain/ports/feature-flags.port'
import { GrowthBookFeatureFlags } from './infrastructure/adapters/growthbook-feature-flags'
import { FeatureFlagsController } from './presentation/controllers/feature-flags.controller'

@Global()
@Module({
  controllers: [FeatureFlagsController],
  providers: [{ provide: FEATURE_FLAGS, useClass: GrowthBookFeatureFlags }],
  exports: [FEATURE_FLAGS],
})
export class FeatureFlagsModule {}
