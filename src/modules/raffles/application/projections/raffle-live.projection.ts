import { ApiProperty } from '@nestjs/swagger'
import type { RoundRow } from '../../domain/ports/raffle-repository.port'
import { prizeHolding } from '../../domain/raffle-holders'
import type { RaffleStatus, RoundMode } from '../../domain/raffle-state'
import { LiveStageProjection, RaffleRoundProjection } from './raffle-round.projection'
import { ResponseRulesProjection } from './response-rules.projection'

/** The current holder of a prize: the winner, or the alternate it passed to. */
export class RaffleLiveWinnerProjection {
  @ApiProperty() roundId: string
  @ApiProperty() ticketNumber: number
  @ApiProperty() firstName: string
  @ApiProperty() lastName: string
  @ApiProperty({ nullable: true, type: String }) place: string | null
  @ApiProperty({ nullable: true, type: Date }) deadlineAt: Date | null
  @ApiProperty({ nullable: true, type: Date }) respondedAt: Date | null
  @ApiProperty() isAlternate: boolean
  @ApiProperty({ nullable: true, type: Number }) alternateRank: number | null
}

/** An alternate still waiting for its turn. */
export class RaffleAlternateProjection {
  @ApiProperty() roundId: string
  @ApiProperty({ description: '1-based, by spin order; never changes' }) rank: number
  @ApiProperty() ticketNumber: number
  @ApiProperty() firstName: string
  @ApiProperty() lastName: string
  @ApiProperty({ nullable: true, type: String }) place: string | null
}

/** A holder that did not reply. */
export class RaffleReleasedHolderProjection {
  @ApiProperty() roundId: string
  @ApiProperty() ticketNumber: number
  @ApiProperty() firstName: string
  @ApiProperty() lastName: string
  @ApiProperty() releasedAt: Date
}

export class RaffleLivePrizeProjection {
  @ApiProperty() id: string
  @ApiProperty() position: number
  @ApiProperty() name: string
  @ApiProperty({ nullable: true, type: String }) photoUrl: string | null
  @ApiProperty({ nullable: true, type: RaffleLiveWinnerProjection })
  winner: RaffleLiveWinnerProjection | null
  @ApiProperty({ type: [RaffleAlternateProjection], description: 'Waiting alternates, by rank' })
  alternates: RaffleAlternateProjection[]
  @ApiProperty({ type: [RaffleReleasedHolderProjection], description: 'Oldest first' })
  released: RaffleReleasedHolderProjection[]
}

/** What the live screen shows. No contact data at any depth: it is shared on stream. */
export class RaffleLiveProjection {
  @ApiProperty() id: string
  @ApiProperty() name: string
  @ApiProperty({ enum: ['ready', 'in_progress', 'closed'] }) status: RaffleStatus
  @ApiProperty() frozen: boolean
  @ApiProperty() closed: boolean
  @ApiProperty({ enum: ['rehearsal', 'live'], description: 'Mode these rounds and pool belong to' })
  mode: RoundMode
  @ApiProperty({ type: LiveStageProjection }) stage: LiveStageProjection
  @ApiProperty({ type: ResponseRulesProjection }) response: ResponseRulesProjection
  @ApiProperty({ type: [RaffleLivePrizeProjection] }) prizes: RaffleLivePrizeProjection[]
  @ApiProperty({ description: 'The base list is numbered 1..ticketCount' }) ticketCount: number
  @ApiProperty({ type: [Number], description: 'Numbers still on the wheel, ascending' })
  pool: number[]
  @ApiProperty() poolPeople: number
  @ApiProperty({ type: [RaffleRoundProjection], description: 'Seq ascending, voided included' })
  rounds: RaffleRoundProjection[]
  @ApiProperty({ description: 'A remote control sent a heartbeat in the last 12 s' })
  remoteConnected: boolean
  @ApiProperty() serverTime: Date
}

/** Holder, waiting alternates and released holders of one prize, without contact data. */
export function toPrizeHoldingProjection(
  rounds: RoundRow[],
  prizeId: string,
): Pick<RaffleLivePrizeProjection, 'winner' | 'alternates' | 'released'> {
  const { holder, holderRank, waiting, released } = prizeHolding(rounds, prizeId)
  return {
    winner: holder
      ? {
          roundId: holder.id,
          ticketNumber: holder.ticketNumber,
          firstName: holder.firstName,
          lastName: holder.lastName,
          place: holder.place,
          deadlineAt: holder.deadlineAt,
          respondedAt: holder.respondedAt,
          isAlternate: holder.kind === 'alternate',
          alternateRank: holderRank,
        }
      : null,
    alternates: waiting.map(({ round, rank }) => ({
      roundId: round.id,
      rank,
      ticketNumber: round.ticketNumber,
      firstName: round.firstName,
      lastName: round.lastName,
      place: round.place,
    })),
    released: released.map((r) => ({
      roundId: r.id,
      ticketNumber: r.ticketNumber,
      firstName: r.firstName,
      lastName: r.lastName,
      releasedAt: r.releasedAt as Date,
    })),
  }
}
