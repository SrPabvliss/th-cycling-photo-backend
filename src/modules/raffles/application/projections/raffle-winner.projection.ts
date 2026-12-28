import { ApiProperty } from '@nestjs/swagger'
import type { PrizeNoteRow } from '../../domain/ports/raffle-repository.port'
import type { PrizeStatus } from '../../domain/raffle-state'
import { RaffleAlternateProjection, RaffleReleasedHolderProjection } from './raffle-live.projection'
import { ResponseRulesProjection } from './response-rules.projection'

const PRIZE_STATUS_ENUM = ['to_contact', 'contacted', 'confirmed', 'delivered', 'undeliverable']

export class RaffleWinnerPrizeProjection {
  @ApiProperty() id: string
  @ApiProperty() position: number
  @ApiProperty() name: string
  @ApiProperty({ nullable: true, type: String }) photoUrl: string | null
  @ApiProperty({ enum: PRIZE_STATUS_ENUM }) status: PrizeStatus
}

export class RaffleWinnerPersonProjection {
  @ApiProperty() roundId: string
  @ApiProperty() roundSeq: number
  @ApiProperty() wonAt: Date
  @ApiProperty() ticketNumber: number
  @ApiProperty() firstName: string
  @ApiProperty() lastName: string
  @ApiProperty({ nullable: true, type: String }) place: string | null
  @ApiProperty() eventName: string
  @ApiProperty({ nullable: true, type: String }) email: string | null
  @ApiProperty({ nullable: true, type: String }) phone: string | null
  @ApiProperty({ nullable: true, type: String }) bibNumber: string | null
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Watermarked photo that won, picked in the spin among those of the ticket',
  })
  photoUrl: string | null
  @ApiProperty({ nullable: true, type: String }) photoFilename: string | null
  @ApiProperty({ description: 'Payment (or gift) time of the winning ticket' }) paidAt: Date
  @ApiProperty({ type: [Number], description: 'All the winner numbers, ascending' })
  ticketNumbers: number[]
  @ApiProperty({ nullable: true, type: Date }) deadlineAt: Date | null
  @ApiProperty({ nullable: true, type: Date }) respondedAt: Date | null
  @ApiProperty({ description: 'The prize passed to this alternate' }) isAlternate: boolean
  @ApiProperty({ nullable: true, type: Number }) alternateRank: number | null
}

export class RafflePrizeNoteProjection {
  @ApiProperty() id: string
  @ApiProperty({ description: 'For a status change, the new status value' }) text: string
  @ApiProperty() isStatusChange: boolean
  @ApiProperty() createdAt: Date
  @ApiProperty() authorName: string
}

export class RaffleWinnerProjection {
  @ApiProperty({ type: RaffleWinnerPrizeProjection }) prize: RaffleWinnerPrizeProjection
  @ApiProperty({
    nullable: true,
    type: RaffleWinnerPersonProjection,
    description: 'The current holder',
  })
  winner: RaffleWinnerPersonProjection | null
  @ApiProperty({ type: [RaffleAlternateProjection], description: 'Waiting alternates, no contact' })
  alternates: RaffleAlternateProjection[]
  @ApiProperty({ type: [RaffleReleasedHolderProjection], description: 'Oldest first' })
  released: RaffleReleasedHolderProjection[]
  @ApiProperty({ type: ResponseRulesProjection, description: 'Same on every row' })
  response: ResponseRulesProjection
  @ApiProperty({ type: [RafflePrizeNoteProjection], description: 'Oldest first' })
  notes: RafflePrizeNoteProjection[]
}

export class RafflePrizeStatusProjection {
  @ApiProperty() id: string
  @ApiProperty({ enum: PRIZE_STATUS_ENUM }) status: PrizeStatus
}

export function toNoteProjection(n: PrizeNoteRow): RafflePrizeNoteProjection {
  return {
    id: n.id,
    text: n.text,
    isStatusChange: n.isStatusChange,
    createdAt: n.createdAt,
    authorName: n.authorName,
  }
}
