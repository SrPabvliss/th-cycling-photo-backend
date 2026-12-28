import { ApiProperty } from '@nestjs/swagger'
import { IsIn } from 'class-validator'

/** Only rehearsal rounds can be wiped; live ones stay in the record. */
export class ResetRehearsalDto {
  @ApiProperty({ enum: ['rehearsal'] })
  @IsIn(['rehearsal'])
  mode: 'rehearsal'
}
