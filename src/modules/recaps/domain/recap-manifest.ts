import { AppException } from '@shared/domain'

export const RECAP_YEARS = [2026] as const

export type RecapKind = 'con' | 'sin'
export type RecapCardKind = 'revista' | 'pasaporte' | 'afiche' | 'mosaico'

/** The list of files of one person's recap, as the generator uploads it. Every file is a full bucket key. */
export interface RecapManifest {
  version: 1
  year: number
  userId: string
  kind: RecapKind
  name: string
  video: { play: string; share: string }
  cards: { file: string; alt: string; kind: RecapCardKind }[]
  fan: string[]
}

const CARD_KINDS: readonly string[] = ['revista', 'pasaporte', 'afiche', 'mosaico']

/** Where the manifest of a person lives. */
export function recapManifestKey(year: number, userId: string): string {
  return `recaps/${year}/u/${userId}/manifest.json`
}

function invalid(reason: string): AppException {
  return AppException.internal(`recap manifest invalid: ${reason}`)
}

/**
 * Reads a stored manifest and refuses it unless every file belongs to this person.
 *
 * A key may live in the person's own folder or in the folder of the shared no-purchase videos,
 * and nowhere else: this is what keeps one person from ever being handed a link to another
 * person's files, whatever the stored manifest says.
 */
export function parseRecapManifest(raw: unknown, userId: string, year: number): RecapManifest {
  if (typeof raw !== 'object' || raw === null) throw invalid('not an object')
  const m = raw as Record<string, unknown>
  if (m.version !== 1) throw invalid('unknown version')
  if (m.year !== year) throw invalid('another year')
  if (m.userId !== userId) throw invalid('another user')
  if (m.kind !== 'con' && m.kind !== 'sin') throw invalid('unknown kind')
  if (typeof m.name !== 'string' || m.name.trim() === '') throw invalid('empty name')

  const own = `recaps/${year}/u/${userId}/`
  const shared = `recaps/${year}/sin/`
  const key = (value: unknown, extension: string): string => {
    if (typeof value !== 'string') throw invalid('a file is not a string')
    if (value.includes('..') || value.includes('//') || value.includes('\\')) {
      throw invalid('a file leaves its folder')
    }
    if (!value.startsWith(own) && !value.startsWith(shared)) {
      throw invalid('a file is outside the folders of this person')
    }
    if (!value.endsWith(extension)) throw invalid(`a file is not ${extension}`)
    return value
  }

  const video = m.video as Record<string, unknown> | undefined
  if (typeof video !== 'object' || video === null) throw invalid('no video')
  if (!Array.isArray(m.cards) || !Array.isArray(m.fan)) throw invalid('no cards')

  return {
    version: 1,
    year,
    userId,
    kind: m.kind,
    name: m.name,
    video: { play: key(video.play, '.mp4'), share: key(video.share, '.mp4') },
    cards: m.cards.map((card: Record<string, unknown>) => {
      if (typeof card !== 'object' || card === null) throw invalid('a card is not an object')
      if (typeof card.kind !== 'string' || !CARD_KINDS.includes(card.kind)) {
        throw invalid('unknown card kind')
      }
      return {
        file: key(card.file, '.jpg'),
        alt: typeof card.alt === 'string' ? card.alt : '',
        kind: card.kind as RecapCardKind,
      }
    }),
    fan: m.fan.map((file: unknown) => key(file, '.jpg')),
  }
}
