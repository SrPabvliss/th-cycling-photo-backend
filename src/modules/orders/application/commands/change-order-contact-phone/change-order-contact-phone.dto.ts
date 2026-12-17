import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsMobilePhone, NormalizeMobilePhone } from '@shared/http/decorators/mobile-phone.decorator'
import { IsBoolean, IsOptional } from 'class-validator'

export class ChangeOrderContactPhoneDto {
  @ApiProperty({ description: 'Phone number with country code', example: '+593991234567' })
  @NormalizeMobilePhone()
  @IsMobilePhone()
  phoneNumber: string

  @ApiPropertyOptional({
    description: "Also make it the primary number of the buyer's account. True when omitted.",
    example: true,
  })
  @IsBoolean()
  @IsOptional()
  updateAccount?: boolean
}
