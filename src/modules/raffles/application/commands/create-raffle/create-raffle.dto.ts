import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Transform, Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator'
import { RESPONSE_WINDOWS, type ResponseWindow } from '../../../domain/raffle-state'
import { TICKET_MODES, type TicketMode } from '../../../domain/raffle-tickets'
import { PreviewRaffleTicketsDto } from '../../queries/preview-raffle-tickets/preview-raffle-tickets.dto'

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)

export class RafflePrizeInputDto {
  @ApiPropertyOptional({ description: 'Id of a prize to keep (edit only)' })
  @IsOptional()
  @IsUUID()
  id?: string

  @ApiProperty({ example: 'Bicicleta' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description:
      'Key from the prize photo upload. Omitted keeps the current photo, null removes it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  photoKey?: string | null
}

export class CreateRaffleDto extends PreviewRaffleTicketsDto {
  @ApiProperty({ example: 'Sorteo de fin de año 2026' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string

  @ApiProperty({
    description: 'Date and time of the live show',
    example: '2026-12-31T20:00:00-05:00',
  })
  @IsISO8601()
  scheduledAt: string

  @ApiProperty({ enum: TICKET_MODES })
  @IsIn(TICKET_MODES)
  ticketMode: TicketMode

  @ApiPropertyOptional({
    enum: RESPONSE_WINDOWS,
    description:
      'If a winner does not reply: re-spin on air, pass to alternates after it, or nothing (manual)',
    default: 'during_live',
  })
  @IsOptional()
  @IsIn(RESPONSE_WINDOWS)
  responseWindow?: ResponseWindow

  @ApiPropertyOptional({
    description: 'Minutes to reply: 1–180 during_live, 60–43200 after_live; unused in manual',
    default: 10,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(43_200)
  responseMinutes?: number

  @ApiPropertyOptional({ description: '0 during_live and manual; 1 or 2 after_live', default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2)
  alternatesPerPrize?: number

  @ApiProperty({ type: [RafflePrizeInputDto], description: 'In drawing order' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RafflePrizeInputDto)
  prizes: RafflePrizeInputDto[]
}
