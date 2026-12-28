import type { IStorageAdapter } from '@shared/storage/domain/ports'
import {
  PRIZE_PHOTO_URL_TTL_SECONDS,
  RafflePrizePhotoUrls,
  startOfUtcHour,
} from './raffle-prize-photo-urls.service'

describe('startOfUtcHour', () => {
  it('drops minutes, seconds and milliseconds', () => {
    expect(startOfUtcHour(new Date('2026-12-31T23:59:59.999Z')).toISOString()).toBe(
      '2026-12-31T23:00:00.000Z',
    )
  })

  it('keeps an exact hour as it is', () => {
    expect(startOfUtcHour(new Date('2026-12-31T05:00:00.000Z')).toISOString()).toBe(
      '2026-12-31T05:00:00.000Z',
    )
  })

  it('rounds in UTC, not in the local offset', () => {
    // 19:30 in Ecuador (UTC-5) is 00:30 UTC of the next day.
    expect(startOfUtcHour(new Date('2026-12-31T19:30:00-05:00')).toISOString()).toBe(
      '2027-01-01T00:00:00.000Z',
    )
  })

  it('does not mutate its input', () => {
    const at = new Date('2026-12-31T10:42:00Z')
    startOfUtcHour(at)
    expect(at.toISOString()).toBe('2026-12-31T10:42:00.000Z')
  })
})

describe('RafflePrizePhotoUrls', () => {
  const getPresignedDownloadUrl = jest.fn(
    async ({ key, signingDate }: { key: string; signingDate?: Date }) =>
      `https://signed.test/${key}?d=${signingDate?.toISOString()}`,
  )
  const service = new RafflePrizePhotoUrls({
    getPresignedDownloadUrl,
  } as unknown as IStorageAdapter)

  beforeEach(() => getPresignedDownloadUrl.mockClear())

  it('signs each key at the start of the hour for 3 h and leaves missing photos null', async () => {
    const prizes = [
      { id: 'a', photoKey: 'raffles/prizes/a.jpg' },
      { id: 'b', photoKey: null },
    ]

    const result = await service.resolve(prizes, new Date('2026-12-31T21:17:05Z'))

    expect(result).toEqual([
      {
        id: 'a',
        photoKey: 'raffles/prizes/a.jpg',
        photoUrl: 'https://signed.test/raffles/prizes/a.jpg?d=2026-12-31T21:00:00.000Z',
      },
      { id: 'b', photoKey: null, photoUrl: null },
    ])
    expect(getPresignedDownloadUrl).toHaveBeenCalledTimes(1)
    expect(getPresignedDownloadUrl).toHaveBeenCalledWith({
      key: 'raffles/prizes/a.jpg',
      expiresIn: PRIZE_PHOTO_URL_TTL_SECONDS,
      signingDate: new Date('2026-12-31T21:00:00Z'),
    })
  })

  it('gives the same URL to every request within the hour', async () => {
    const prizes = [{ photoKey: 'raffles/prizes/a.jpg' }]
    const [first] = await service.resolve(prizes, new Date('2026-12-31T21:00:01Z'))
    const [last] = await service.resolve(prizes, new Date('2026-12-31T21:59:59Z'))
    expect(first.photoUrl).toBe(last.photoUrl)
  })
})
