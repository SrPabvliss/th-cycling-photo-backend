import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsMobilePhone, NormalizeMobilePhone } from '@shared/http/decorators/mobile-phone.decorator'
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class AddUserPhoneDto {
  @ApiProperty({ description: 'Phone number', example: '+593999123456' })
  @NormalizeMobilePhone()
  @IsMobilePhone()
  phoneNumber: string

  @ApiPropertyOptional({ description: 'Label (e.g. Personal, Work)', example: 'Personal' })
  @IsString()
  @IsOptional()
  @MinLength(1)
  @MaxLength(50)
  label?: string

  @ApiPropertyOptional({ description: 'Whether this number has WhatsApp', example: true })
  @IsBoolean()
  @IsOptional()
  isWhatsapp?: boolean
}
