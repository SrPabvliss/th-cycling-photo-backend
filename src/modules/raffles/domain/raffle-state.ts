import { AppException } from '@shared/domain'
import { periodBounds } from './raffle-tickets'

export type RoundMode = 'rehearsal' | 'live'
export type RoundKind = 'elimination' | 'prize' | 'alternate'
export type VoidReason = 'accidental' | 'not_eligible' | 'other'
export type PrizeStatus = 'to_contact' | 'contacted' | 'confirmed' | 'delivered' | 'undeliverable'
export type RaffleStatus = 'ready' | 'in_progress' | 'closed'
export type ListState = 'updating' | 'complete' | 'frozen'
export type ResponseWindow = 'during_live' | 'after_live' | 'manual'
export type ReleaseReason = 'no_response'

export const ROUND_MODES: readonly RoundMode[] = ['rehearsal', 'live']
export const ROUND_KINDS: readonly RoundKind[] = ['elimination', 'prize', 'alternate']
export const RESPONSE_WINDOWS: readonly ResponseWindow[] = ['during_live', 'after_live', 'manual']
export const RELEASE_REASONS: readonly ReleaseReason[] = ['no_response']
export const VOID_REASONS: readonly VoidReason[] = ['accidental', 'not_eligible', 'other']
export const PRIZE_STATUSES: readonly PrizeStatus[] = [
  'to_contact',
  'contacted',
  'confirmed',
  'delivered',
  'undeliverable',
]

export interface LiveStage {
  mode: RoundMode
  prizeId: string | null
  kind: RoundKind
  showWinners: boolean
  resultRoundId: string | null
}

/**
 * How long a winner has to reply and how many alternates are spun live after each winner. With
 * `manual` there is neither: nothing is spun again and the organiser decides afterwards.
 */
export interface ResponseRules {
  window: ResponseWindow
  minutes: number
  alternatesPerPrize: number
}

/** Also what raffles created before the rules existed got. */
export const DEFAULT_RESPONSE_RULES: ResponseRules = {
  window: 'during_live',
  minutes: 10,
  alternatesPerPrize: 0,
}

const RESPONSE_LIMITS: Record<
  ResponseWindow,
  { minutes: [number, number]; alternates: [number, number] }
> = {
  // Within the stream: minutes, no alternates (the prize is spun again on air).
  during_live: { minutes: [1, 180], alternates: [0, 0] },
  // After the stream: 1 h to 30 days, with 1 or 2 alternates spun live.
  after_live: { minutes: [60, 43_200], alternates: [1, 2] },
  // No deadline at all: the minutes are stored but never used, and nobody is an alternate.
  manual: { minutes: [1, 43_200], alternates: [0, 0] },
}

/** A holder gets a clock unless the organiser handles what comes after the win (`manual`). */
export const hasResponseDeadline = (rules: ResponseRules): boolean => rules.window !== 'manual'

export function isValidResponseRules(r: ResponseRules): boolean {
  const limits = RESPONSE_LIMITS[r.window]
  const within = (n: number, [min, max]: [number, number]) =>
    Number.isInteger(n) && n >= min && n <= max
  return within(r.minutes, limits.minutes) && within(r.alternatesPerPrize, limits.alternates)
}

export const addMinutes = (at: Date, minutes: number): Date =>
  new Date(at.getTime() + minutes * 60_000)

export interface TicketCriteria {
  paidFrom: string
  paidTo: string
  allEvents: boolean
  eventIds: string[]
  includeGifted: boolean
}

export function deriveRaffleStatus(r: {
  frozenAt: Date | null
  closedAt: Date | null
}): RaffleStatus {
  if (r.closedAt) return 'closed'
  if (r.frozenAt) return 'in_progress'
  return 'ready'
}

/** The list keeps updating until the period ends in Ecuador, and stops for good once frozen. */
export function deriveListState(
  r: { frozenAt: Date | null; paidTo: string },
  now: Date,
): ListState {
  if (r.frozenAt) return 'frozen'
  return now.getTime() >= periodBounds(r.paidTo, r.paidTo).until.getTime() ? 'complete' : 'updating'
}

export function assertEditable(r: { frozenAt: Date | null; closedAt: Date | null }): void {
  if (r.closedAt) throw AppException.conflict('raffle.closed')
  if (r.frozenAt) throw AppException.conflict('raffle.frozen')
}

export function assertRunnable(r: { closedAt: Date | null }): void {
  if (r.closedAt) throw AppException.conflict('raffle.closed')
}

/** Period and events, the same rule for preview, create and update. */
export function assertTicketCriteria(
  c: Pick<TicketCriteria, 'paidFrom' | 'paidTo' | 'allEvents' | 'eventIds'>,
): void {
  if (c.paidTo < c.paidFrom) throw AppException.businessRule('raffle.invalid_period')
  if (!c.allEvents && c.eventIds.length === 0) {
    throw AppException.businessRule('raffle.events_required')
  }
}

export const DEFAULT_LIVE_STAGE = (firstPrizeId: string | null): LiveStage => ({
  mode: 'rehearsal',
  prizeId: firstPrizeId,
  kind: 'elimination',
  showWinners: false,
  resultRoundId: null,
})

/** The stored stage, or the default one on the first prize when the live screen never ran. */
export const stageOf = (r: { liveStage: LiveStage | null; prizes: { id: string }[] }): LiveStage =>
  r.liveStage ?? DEFAULT_LIVE_STAGE(r.prizes[0]?.id ?? null)

/** A remote control counts as connected while its last heartbeat is younger than this. */
export const REMOTE_TIMEOUT_MS = 12_000
