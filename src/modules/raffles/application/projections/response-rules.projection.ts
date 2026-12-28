import { ApiProperty } from '@nestjs/swagger'
import type { ResponseRules, ResponseWindow } from '../../domain/raffle-state'

export class ResponseRulesProjection implements ResponseRules {
  @ApiProperty({ enum: ['during_live', 'after_live', 'manual'] }) window: ResponseWindow
  @ApiProperty({ description: 'Minutes a holder has to reply' }) minutes: number
  @ApiProperty({ description: 'Alternates spun live after each winner (after_live only)' })
  alternatesPerPrize: number
}

export const toResponseRulesProjection = (r: ResponseRules): ResponseRulesProjection => ({
  window: r.window,
  minutes: r.minutes,
  alternatesPerPrize: r.alternatesPerPrize,
})
