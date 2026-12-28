import { ApiPropertyOptional } from '@nestjs/swagger'
import { IsIn, IsOptional } from 'class-validator'
import { ROUND_MODES, type RoundMode } from '../../../domain/raffle-state'

export class GetRaffleLiveDto {
  @ApiPropertyOptional({ enum: ROUND_MODES, description: 'Defaults to the stage mode' })
  @IsOptional()
  @IsIn(ROUND_MODES)
  mode?: RoundMode
}
