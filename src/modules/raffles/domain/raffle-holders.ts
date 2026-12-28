import type { RoundKind } from './raffle-state'

/** The round fields that decide who holds a prize. */
export interface HoldingRound {
  id: string
  seq: number
  kind: RoundKind
  prizeId: string | null
  voidedAt: Date | null
  releasedAt: Date | null
  deadlineAt: Date | null
}

export interface PrizeHolding<R extends HoldingRound> {
  /** Who has the prize now, or null. */
  holder: R | null
  /** Rank of the holder among the prize's alternates; null when the holder won it outright. */
  holderRank: number | null
  /** Alternates not promoted yet, in order. */
  waiting: { round: R; rank: number }[]
  /** Holders that did not reply, in order. */
  released: R[]
  /** Non-voided alternate rounds in any state: what counts against `alternatesPerPrize`. */
  alternateCount: number
  /** A non-voided, non-released `prize` round exists. */
  hasPrizeWinner: boolean
}

/**
 * Who holds a prize, among the rounds of one mode (addendum 23-dic). The holder is the standing
 * `prize` round; else the first promoted alternate (one that got a deadline) still standing.
 * An alternate's rank is its 1-based place by `seq` among the prize's non-voided alternate rounds,
 * so it never changes once spun: «Suplente 2» stays 2 after suplente 1 is promoted.
 */
export function prizeHolding<R extends HoldingRound>(
  rounds: R[],
  prizeId: string,
): PrizeHolding<R> {
  const own = rounds
    .filter((r) => r.prizeId === prizeId && r.voidedAt === null)
    .sort((a, b) => a.seq - b.seq)
  const alternates = own.filter((r) => r.kind === 'alternate')
  const rankOf = new Map(alternates.map((r, index) => [r.id, index + 1]))

  const winner = own.find((r) => r.kind === 'prize' && r.releasedAt === null)
  const promoted = alternates.find((r) => r.releasedAt === null && r.deadlineAt !== null)
  const holder = winner ?? promoted ?? null

  return {
    holder,
    holderRank: holder ? (rankOf.get(holder.id) ?? null) : null,
    waiting: alternates
      .filter((r) => r.releasedAt === null && r.deadlineAt === null)
      .map((round) => ({ round, rank: rankOf.get(round.id) as number })),
    released: own.filter((r) => r.releasedAt !== null),
    alternateCount: alternates.length,
    hasPrizeWinner: winner !== undefined,
  }
}

/** Prizes that have a holder in these rounds. */
export function prizeIdsWithHolder(rounds: HoldingRound[]): string[] {
  const prizeIds = new Set(rounds.flatMap((r) => (r.prizeId ? [r.prizeId] : [])))
  return [...prizeIds].filter((id) => prizeHolding(rounds, id).holder !== null)
}
