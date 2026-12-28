import { ApiProperty } from '@nestjs/swagger'
import type { ReleaseReason, RoundKind, VoidReason } from '../../domain/raffle-state'
import type { TicketMode } from '../../domain/raffle-tickets'
import { ROUND_KIND_ENUM } from './raffle-round.projection'
import { ResponseRulesProjection } from './response-rules.projection'

export class RaffleRecordRaffleProjection {
  @ApiProperty() id: string
  @ApiProperty() name: string
  @ApiProperty() scheduledAt: Date
  @ApiProperty({ nullable: true, type: Date }) frozenAt: Date | null
  @ApiProperty({ nullable: true, type: Date }) closedAt: Date | null
  @ApiProperty({ description: 'YYYY-MM-DD' }) paidFrom: string
  @ApiProperty({ description: 'YYYY-MM-DD' }) paidTo: string
  @ApiProperty() allEvents: boolean
  @ApiProperty({ type: [String] }) eventNames: string[]
  @ApiProperty() includeGifted: boolean
  @ApiProperty({ enum: ['per_person', 'per_order', 'per_photo'] }) ticketMode: TicketMode
  @ApiProperty({ type: ResponseRulesProjection }) response: ResponseRulesProjection
}

export class RaffleRecordTicketProjection {
  @ApiProperty() number: number
  @ApiProperty() firstName: string
  @ApiProperty() lastName: string
  @ApiProperty({ nullable: true, type: String }) place: string | null
  @ApiProperty() eventName: string
  @ApiProperty() effectiveAt: Date
  @ApiProperty() gifted: boolean
}

export class RaffleRecordRoundProjection {
  @ApiProperty() seq: number
  @ApiProperty() createdAt: Date
  @ApiProperty({ enum: ROUND_KIND_ENUM }) kind: RoundKind
  @ApiProperty({ nullable: true, type: Number }) prizePosition: number | null
  @ApiProperty({ nullable: true, type: String }) prizeName: string | null
  @ApiProperty() ticketNumber: number
  @ApiProperty() firstName: string
  @ApiProperty() lastName: string
  @ApiProperty({ nullable: true, type: String }) place: string | null
  @ApiProperty({ nullable: true, type: String, description: 'File name of the photo picked' })
  photoFilename: string | null
  @ApiProperty({ nullable: true, type: Date }) voidedAt: Date | null
  @ApiProperty({ nullable: true, enum: ['accidental', 'not_eligible', 'other'] })
  voidReason: VoidReason | null
  @ApiProperty({ nullable: true, type: String }) voidNote: string | null
  @ApiProperty({ nullable: true, type: Number, description: 'Alternate rounds only' })
  alternateRank: number | null
  @ApiProperty({ nullable: true, type: Date }) respondedAt: Date | null
  @ApiProperty({ nullable: true, type: Date }) releasedAt: Date | null
  @ApiProperty({ nullable: true, enum: ['no_response'] }) releaseReason: ReleaseReason | null
}

export class RaffleRecordWinnerProjection {
  @ApiProperty() prizePosition: number
  @ApiProperty() prizeName: string
  @ApiProperty() ticketNumber: number
  @ApiProperty() firstName: string
  @ApiProperty() lastName: string
  @ApiProperty({ nullable: true, type: String }) place: string | null
  @ApiProperty({ nullable: true, type: String, description: 'File name of the photo that won' })
  photoFilename: string | null
  @ApiProperty({ description: 'The prize passed to this alternate' }) isAlternate: boolean
}

/** The record of a raffle. No contact data at any depth: it is printed and shared. */
export class RaffleRecordProjection {
  @ApiProperty({ type: RaffleRecordRaffleProjection }) raffle: RaffleRecordRaffleProjection
  @ApiProperty({
    type: [RaffleRecordTicketProjection],
    description: 'Frozen list; empty if never frozen',
  })
  tickets: RaffleRecordTicketProjection[]
  @ApiProperty({ type: [RaffleRecordRoundProjection], description: 'Live rounds, voided included' })
  rounds: RaffleRecordRoundProjection[]
  @ApiProperty({ type: [RaffleRecordWinnerProjection], description: 'Final holders' })
  winners: RaffleRecordWinnerProjection[]
}
