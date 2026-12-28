import { ApiProperty } from '@nestjs/swagger'

export class RaffleTicketRangeProjection {
  @ApiProperty() from: number
  @ApiProperty() to: number
  @ApiProperty({ description: 'Tickets of a gifted order' }) gifted: boolean
}

export class RaffleParticipantProjection {
  @ApiProperty() userId: string
  @ApiProperty() firstName: string
  @ApiProperty() lastName: string
  @ApiProperty({ nullable: true, type: String }) place: string | null
  @ApiProperty({ nullable: true, type: String }) email: string | null
  @ApiProperty({ nullable: true, type: String }) phone: string | null
  @ApiProperty() ticketCount: number
  @ApiProperty({ type: [RaffleTicketRangeProjection] }) ranges: RaffleTicketRangeProjection[]
}
