import { ApiProperty } from '@nestjs/swagger'
import { IsIn } from 'class-validator'
import { PRIZE_STATUSES, type PrizeStatus } from '../../../domain/raffle-state'

export class UpdatePrizeStatusDto {
  @ApiProperty({ enum: PRIZE_STATUSES })
  @IsIn(PRIZE_STATUSES)
  status: PrizeStatus
}
