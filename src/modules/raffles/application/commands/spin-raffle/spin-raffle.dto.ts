import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsIn, IsUUID, ValidateIf } from 'class-validator'
import {
  ROUND_KINDS,
  ROUND_MODES,
  type RoundKind,
  type RoundMode,
} from '../../../domain/raffle-state'

export class SpinRaffleDto {
  @ApiProperty({ enum: ROUND_MODES, description: 'Must match the stage mode' })
  @IsIn(ROUND_MODES)
  mode: RoundMode

  @ApiProperty({ enum: ROUND_KINDS })
  @IsIn(ROUND_KINDS)
  kind: RoundKind

  @ApiPropertyOptional({ description: 'Required for a prize or an alternate round' })
  @ValidateIf(
    (o: SpinRaffleDto) => o.kind === 'prize' || o.kind === 'alternate' || o.prizeId !== undefined,
  )
  @IsUUID()
  prizeId?: string
}
