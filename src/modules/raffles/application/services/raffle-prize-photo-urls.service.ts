import { Inject, Injectable } from '@nestjs/common'
import { type IStorageAdapter, STORAGE_ADAPTER } from '@shared/storage/domain/ports'

/** Lifetime of a signed prize photo URL; signed at the top of the hour, so it stays valid ≥ 2 h. */
export const PRIZE_PHOTO_URL_TTL_SECONDS = 3 * 60 * 60

/** The start of the UTC hour `at` falls in. */
export function startOfUtcHour(at: Date): Date {
  const hour = new Date(at.getTime())
  hour.setUTCMinutes(0, 0, 0)
  return hour
}

/**
 * Turns stored prize photo keys into signed GET URLs of the private bucket. Every request within
 * the same UTC hour gets the same URL, so screens polling `/live` keep a stable `<img src>`.
 */
@Injectable()
export class RafflePrizePhotoUrls {
  constructor(@Inject(STORAGE_ADAPTER) private readonly storage: IStorageAdapter) {}

  async resolve<T extends { photoKey: string | null }>(
    prizes: readonly T[],
    now: Date = new Date(),
  ): Promise<(T & { photoUrl: string | null })[]> {
    const signingDate = startOfUtcHour(now)
    return Promise.all(
      prizes.map(async (prize) => ({
        ...prize,
        photoUrl: prize.photoKey
          ? await this.storage.getPresignedDownloadUrl({
              key: prize.photoKey,
              expiresIn: PRIZE_PHOTO_URL_TTL_SECONDS,
              signingDate,
            })
          : null,
      })),
    )
  }
}
