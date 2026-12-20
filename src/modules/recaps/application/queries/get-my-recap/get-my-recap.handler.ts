import { CONSENT_TYPE } from '@auth/domain/constants/consent.constants'
import { CONSENT_REPOSITORY, type IConsentRepository } from '@auth/domain/ports'
import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import { parseRecapManifest, RECAP_YEARS, recapManifestKey } from '@recaps/domain/recap-manifest'
import {
  type IPermissionRepository,
  PERMISSION_REPOSITORY,
} from '@shared/authorization/domain/ports/permission-repository.port'
import { AppException } from '@shared/domain'
import { FEATURE_FLAGS, type IFeatureFlags } from '@shared/feature-flags'
import { type IStorageAdapter, STORAGE_ADAPTER } from '@shared/storage/domain/ports'
import { GetMyRecapQuery } from './get-my-recap.query'
import type { MyRecapProjection } from './my-recap.projection'

// Every link of one answer is signed for the same lifetime, so they stop working together.
const SIGNED_LINK_SECONDS = 3600

@QueryHandler(GetMyRecapQuery)
export class GetMyRecapHandler implements IQueryHandler<GetMyRecapQuery> {
  constructor(
    @Inject(STORAGE_ADAPTER) private readonly storage: IStorageAdapter,
    @Inject(FEATURE_FLAGS) private readonly featureFlags: IFeatureFlags,
    @Inject(PERMISSION_REPOSITORY) private readonly permissionRepo: IPermissionRepository,
    @Inject(CONSENT_REPOSITORY) private readonly consentRepo: IConsentRepository,
  ) {}

  async execute(query: GetMyRecapQuery): Promise<MyRecapProjection> {
    const notFound = () => AppException.notFound('entities.recap', String(query.year))
    if (!(RECAP_YEARS as readonly number[]).includes(query.year)) throw notFound()

    const p = await this.permissionRepo.load(query.userId)
    const subject = {
      userId: query.userId,
      email: query.email,
      tenantId: p.tenantId,
      isPlatform: p.isPlatform,
    }
    if (!this.featureFlags.isOn('recap-2026', subject)) throw notFound()

    const stored = await this.storage.downloadIfExists(recapManifestKey(query.year, query.userId))
    if (!stored) throw notFound()

    // The recap is built from the person's profile, races and photos: it opens only once they
    // have said yes to that use. Asked after the 404 so "no recap" never reads as "accept first".
    const consent = await this.consentRepo.findActive(
      query.userId,
      CONSENT_TYPE.COMMUNITY_EXPERIENCE,
    )
    if (!consent) throw AppException.forbidden('recap.consent_required')

    let raw: unknown
    try {
      raw = JSON.parse(stored.toString('utf-8'))
    } catch {
      throw AppException.internal('recap manifest invalid: not JSON')
    }
    const manifest = parseRecapManifest(raw, query.userId, query.year)

    const sign = (key: string) =>
      this.storage.getPresignedDownloadUrl({ key, expiresIn: SIGNED_LINK_SECONDS })
    const expiresAt = new Date(Date.now() + SIGNED_LINK_SECONDS * 1000).toISOString()

    const [play, share] = await Promise.all([sign(manifest.video.play), sign(manifest.video.share)])
    const cards = await Promise.all(
      manifest.cards.map(async (card) => ({
        url: await sign(card.file),
        alt: card.alt,
        kind: card.kind,
      })),
    )
    const fan = await Promise.all(manifest.fan.map(sign))

    return {
      year: manifest.year,
      kind: manifest.kind,
      name: manifest.name,
      video: { play, share },
      cards,
      fan,
      expiresAt,
    }
  }
}
