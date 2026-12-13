import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import { RECAP_YEARS, recapManifestKey } from '@recaps/domain/recap-manifest'
import {
  type IPermissionRepository,
  PERMISSION_REPOSITORY,
} from '@shared/authorization/domain/ports/permission-repository.port'
import { FEATURE_FLAGS, type IFeatureFlags } from '@shared/feature-flags'
import { type IStorageAdapter, STORAGE_ADAPTER } from '@shared/storage/domain/ports'
import { GetMyRecapAvailabilityQuery } from './get-my-recap-availability.query'
import type { MyRecapAvailabilityProjection } from './my-recap-availability.projection'

/**
 * How long "this person has (or has not) a recap in storage" is remembered, in this process.
 * The banner and the tab ask on every visit; storage is asked at most once a minute per person.
 */
const REMEMBER_MS = 60_000

@QueryHandler(GetMyRecapAvailabilityQuery)
export class GetMyRecapAvailabilityHandler implements IQueryHandler<GetMyRecapAvailabilityQuery> {
  private readonly stored = new Map<string, { exists: boolean; until: number }>()

  constructor(
    @Inject(STORAGE_ADAPTER) private readonly storage: IStorageAdapter,
    @Inject(FEATURE_FLAGS) private readonly featureFlags: IFeatureFlags,
    @Inject(PERMISSION_REPOSITORY) private readonly permissionRepo: IPermissionRepository,
  ) {}

  async execute(query: GetMyRecapAvailabilityQuery): Promise<MyRecapAvailabilityProjection> {
    if (!(RECAP_YEARS as readonly number[]).includes(query.year)) return { available: false }

    const p = await this.permissionRepo.load(query.userId)
    const subject = {
      userId: query.userId,
      email: query.email,
      tenantId: p.tenantId,
      isPlatform: p.isPlatform,
    }
    // The flag is asked every time: closing it takes effect at once, whatever is remembered.
    if (!this.featureFlags.isOn('recap-2026', subject)) return { available: false }

    return { available: await this.existsInStorage(query.year, query.userId) }
  }

  /** A storage failure is thrown and never remembered: an outage must not read as "no recap". */
  private async existsInStorage(year: number, userId: string): Promise<boolean> {
    const key = recapManifestKey(year, userId)
    const now = Date.now()
    const known = this.stored.get(key)
    if (known && known.until > now) return known.exists

    const exists = (await this.storage.downloadIfExists(key)) !== null
    if (this.stored.size > 5000) this.stored.clear()
    this.stored.set(key, { exists, until: now + REMEMBER_MS })
    return exists
  }
}
