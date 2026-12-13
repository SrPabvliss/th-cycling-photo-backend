import { parseRecapManifest } from './recap-manifest'

const USER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const own = (file: string) => `recaps/2026/u/${USER}/${file}`

const manifest = (over: Record<string, unknown> = {}) => ({
  version: 1,
  year: 2026,
  userId: USER,
  kind: 'con',
  name: 'Ana',
  video: { play: own('recap-bajada.mp4'), share: own('recap.mp4') },
  cards: [{ file: own('revista.jpg'), alt: 'Portada de revista', kind: 'revista' }],
  fan: [own('revista.jpg')],
  ...over,
})

describe('parseRecapManifest', () => {
  it('accepts own-folder keys and shared no-purchase keys', () => {
    const shared = {
      play: 'recaps/2026/sin/abcdef0123456789/recap-bajada.mp4',
      share: 'recaps/2026/sin/abcdef0123456789/recap.mp4',
    }
    expect(parseRecapManifest(manifest(), USER, 2026).cards).toHaveLength(1)
    expect(
      parseRecapManifest(manifest({ kind: 'sin', video: shared, cards: [], fan: [] }), USER, 2026)
        .video,
    ).toEqual(shared)
  })

  it.each([
    ['another user folder', `recaps/2026/u/${OTHER}/recap.mp4`],
    ['parent traversal', `recaps/2026/u/${USER}/../${OTHER}/recap.mp4`],
    ['outside recaps', 'events/1/photos/a.mp4'],
    ['another year', `recaps/2025/u/${USER}/recap.mp4`],
    ['a file that is not a video', own('manifest.json')],
  ])('rejects a manifest whose video key is in %s', (_case, key) => {
    expect(() =>
      parseRecapManifest(manifest({ video: { play: key, share: own('recap.mp4') } }), USER, 2026),
    ).toThrow('recap manifest invalid')
  })

  it('rejects a card or a fan image in another user folder', () => {
    const foreign = `recaps/2026/u/${OTHER}/revista.jpg`
    expect(() =>
      parseRecapManifest(
        manifest({ cards: [{ file: foreign, alt: '', kind: 'revista' }] }),
        USER,
        2026,
      ),
    ).toThrow('recap manifest invalid')
    expect(() => parseRecapManifest(manifest({ fan: [foreign] }), USER, 2026)).toThrow(
      'recap manifest invalid',
    )
  })

  it('rejects a manifest written for another user id', () => {
    expect(() => parseRecapManifest(manifest({ userId: OTHER }), USER, 2026)).toThrow(
      'recap manifest invalid',
    )
  })

  it('rejects version 2', () => {
    expect(() => parseRecapManifest(manifest({ version: 2 }), USER, 2026)).toThrow(
      'recap manifest invalid',
    )
  })

  it('rejects an empty name and something that is not an object', () => {
    expect(() => parseRecapManifest(manifest({ name: ' ' }), USER, 2026)).toThrow(
      'recap manifest invalid',
    )
    expect(() => parseRecapManifest('x', USER, 2026)).toThrow('recap manifest invalid')
  })
})
