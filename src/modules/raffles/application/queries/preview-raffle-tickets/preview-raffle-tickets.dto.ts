import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsArray, IsBoolean, IsDateString, IsOptional, IsUUID, Matches } from 'class-validator'

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/** Who takes part: the same fields drive the preview, the creation and the edit. */
export class PreviewRaffleTicketsDto {
  @ApiProperty({
    description: 'First day of the payment period (Ecuador), YYYY-MM-DD',
    example: '2026-01-01',
  })
  @Matches(DATE_ONLY)
  @IsDateString({ strict: true })
  paidFrom: string

  @ApiProperty({
    description: 'Last day of the payment period (Ecuador), YYYY-MM-DD',
    example: '2026-12-25',
  })
  @Matches(DATE_ONLY)
  @IsDateString({ strict: true })
  paidTo: string

  @ApiProperty({ description: 'Every non-deleted event, or only `eventIds`' })
  @IsBoolean()
  allEvents: boolean

  @ApiPropertyOptional({ type: [String], description: 'Chosen events when `allEvents` is false' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  eventIds: string[] = []

  @ApiProperty({ description: 'Gifted orders count too, dated by their delivery' })
  @IsBoolean()
  includeGifted: boolean
}
