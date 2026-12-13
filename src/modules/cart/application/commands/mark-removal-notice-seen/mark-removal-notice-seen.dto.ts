import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'

export class MarkRemovalNoticeSeenDto {
  @ApiProperty({ description: 'Event whose removal notice the buyer has seen', format: 'uuid' })
  @IsUUID()
  eventId: string

  @ApiPropertyOptional({ description: 'Session ID of an anonymous cart' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sessionId?: string
}
