import { ApiProperty } from '@nestjs/swagger'
import type { RaffleStatus } from '../../domain/raffle-state'

export class RaffleListItemProjection {
  @ApiProperty() id: string
  @ApiProperty() name: string
  @ApiProperty() scheduledAt: Date
  @ApiProperty({ description: 'YYYY-MM-DD' }) paidFrom: string
  @ApiProperty({ description: 'YYYY-MM-DD' }) paidTo: string
  @ApiProperty({ enum: ['ready', 'in_progress', 'closed'] }) status: RaffleStatus
  @ApiProperty() people: number
  @ApiProperty() tickets: number
  @ApiProperty() prizes: number
}
