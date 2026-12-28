import { ApiProperty } from '@nestjs/swagger'
import type { ListState, PrizeStatus, RaffleStatus } from '../../domain/raffle-state'
import type { TicketMode } from '../../domain/raffle-tickets'
import { ResponseRulesProjection } from './response-rules.projection'

export class RaffleDetailCountsProjection {
  @ApiProperty() people: number
  @ApiProperty() tickets: number
  @ApiProperty({ description: 'Tickets whose payment fell today in Ecuador (0 once frozen)' })
  ticketsToday: number
}

export class RaffleTicketsPerPersonProjection {
  @ApiProperty() tickets: number
  @ApiProperty() people: number
}

export class RaffleDetailEventProjection {
  @ApiProperty() id: string
  @ApiProperty() name: string
  @ApiProperty() orders: number
}

export class RaffleDetailPrizeProjection {
  @ApiProperty() id: string
  @ApiProperty() position: number
  @ApiProperty() name: string
  @ApiProperty({ nullable: true, type: String }) photoUrl: string | null
  @ApiProperty({ enum: ['to_contact', 'contacted', 'confirmed', 'delivered', 'undeliverable'] })
  status: PrizeStatus
  @ApiProperty({ description: 'Someone holds it in live mode (winner or promoted alternate)' })
  hasWinner: boolean
}

export class RaffleDetailRoundsProjection {
  @ApiProperty({ description: 'Live rounds, voided included' }) live: number
  @ApiProperty() liveVoided: number
  @ApiProperty() rehearsal: number
}

export class RaffleDetailProjection {
  @ApiProperty() id: string
  @ApiProperty() name: string
  @ApiProperty() scheduledAt: Date
  @ApiProperty({ description: 'YYYY-MM-DD' }) paidFrom: string
  @ApiProperty({ description: 'YYYY-MM-DD' }) paidTo: string
  @ApiProperty() allEvents: boolean
  @ApiProperty({ type: [String] }) eventIds: string[]
  @ApiProperty() includeGifted: boolean
  @ApiProperty({ enum: ['per_person', 'per_order', 'per_photo'] }) ticketMode: TicketMode
  @ApiProperty({ type: ResponseRulesProjection }) response: ResponseRulesProjection
  @ApiProperty({ enum: ['ready', 'in_progress', 'closed'] }) status: RaffleStatus
  @ApiProperty() editable: boolean
  @ApiProperty() deletable: boolean
  @ApiProperty({ nullable: true, type: Date }) frozenAt: Date | null
  @ApiProperty({ nullable: true, type: Date }) closedAt: Date | null
  @ApiProperty({ enum: ['updating', 'complete', 'frozen'] }) listState: ListState
  @ApiProperty() checkedAt: Date
  @ApiProperty({ type: RaffleDetailCountsProjection }) counts: RaffleDetailCountsProjection
  @ApiProperty({ type: [RaffleTicketsPerPersonProjection], description: 'Ascending by tickets' })
  ticketsPerPerson: RaffleTicketsPerPersonProjection[]
  @ApiProperty({ type: [RaffleDetailEventProjection] }) events: RaffleDetailEventProjection[]
  @ApiProperty({ type: [RaffleDetailPrizeProjection] }) prizes: RaffleDetailPrizeProjection[]
  @ApiProperty({ type: RaffleDetailRoundsProjection }) rounds: RaffleDetailRoundsProjection
}
