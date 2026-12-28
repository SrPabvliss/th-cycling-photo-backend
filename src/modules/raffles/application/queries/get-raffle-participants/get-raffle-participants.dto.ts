import { ApiPropertyOptional } from '@nestjs/swagger'
import { PaginationQueryDto } from '@shared/application'
import { Transform } from 'class-transformer'
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator'

export class GetRaffleParticipantsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Piece of the name (accents ignored) or a ticket number' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  search?: string

  @ApiPropertyOptional({ description: 'Only people with at least this many tickets' })
  @IsOptional()
  @IsInt()
  @Min(1)
  minTickets?: number

  @ApiPropertyOptional({ description: 'Only people with at most this many tickets' })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxTickets?: number
}
