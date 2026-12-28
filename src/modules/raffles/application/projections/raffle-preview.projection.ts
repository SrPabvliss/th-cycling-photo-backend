import { ApiProperty } from '@nestjs/swagger'
import type { TicketMode } from '../../domain/raffle-tickets'

export class RaffleModeCountProjection {
  @ApiProperty() tickets: number
  @ApiProperty() people: number
}

export class RafflePreviewEventProjection {
  @ApiProperty() id: string
  @ApiProperty() name: string
  @ApiProperty({ description: 'YYYY-MM-DD' }) startDate: string
  @ApiProperty({ description: 'YYYY-MM-DD' }) endDate: string
  @ApiProperty({ nullable: true, type: String }) place: string | null
  @ApiProperty({ description: 'Eligible orders of the event in the period' }) orders: number
}

export class RafflePreviewProjection {
  @ApiProperty({ description: 'Tickets and people for each ticket mode' })
  modes: Record<TicketMode, RaffleModeCountProjection>

  @ApiProperty({
    type: [RafflePreviewEventProjection],
    description: 'Events with eligible orders, start date descending',
  })
  events: RafflePreviewEventProjection[]
}
