import { ApiPropertyOptional } from '@nestjs/swagger'
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator'
import {
  ROUND_KINDS,
  ROUND_MODES,
  type RoundKind,
  type RoundMode,
} from '../../../domain/raffle-state'

/** Every field is optional: only what is sent changes. `resultRoundId` is set by spinning only. */
export class UpdateLiveStageDto {
  @ApiPropertyOptional({
    enum: ROUND_MODES,
    description: 'Switching to live deletes rehearsal rounds',
  })
  @IsOptional()
  @IsIn(ROUND_MODES)
  mode?: RoundMode

  @ApiPropertyOptional({ description: 'Prize of the next round' })
  @IsOptional()
  @IsUUID()
  prizeId?: string

  @ApiPropertyOptional({ enum: ROUND_KINDS })
  @IsOptional()
  @IsIn(ROUND_KINDS)
  kind?: RoundKind

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showWinners?: boolean

  @ApiPropertyOptional({ description: 'Take the round result off the screen («Seguir»)' })
  @IsOptional()
  @IsBoolean()
  clearResult?: boolean

  @ApiPropertyOptional({
    description:
      'With clearResult: the round the client is clearing. If another round is on screen by now, nothing changes',
  })
  @IsOptional()
  @IsUUID()
  expectedResultRoundId?: string
}
