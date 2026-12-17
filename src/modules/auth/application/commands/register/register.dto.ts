import { Gender } from '@generated/prisma/client'
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsMobilePhone, NormalizeMobilePhone } from '@shared/http/decorators/mobile-phone.decorator'
import { NormalizeEmail } from '@shared/http/decorators/normalize-email.decorator'
import {
  Equals,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator'
import { IsAccountPassword } from '../../validators/is-account-password.validator'

export class RegisterDto {
  @ApiProperty({ description: 'Email address', example: 'customer@example.com' })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(255)
  email: string

  @ApiProperty({
    description: 'Password: 8 to 128 characters with at least one letter and one number',
    example: 'SecurePass123!',
    minLength: 8,
    maxLength: 128,
  })
  @IsAccountPassword()
  password: string

  @ApiProperty({ description: 'First name', example: 'Juan' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName: string

  @ApiProperty({ description: 'Last name', example: 'Perez' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName: string

  @ApiProperty({ description: 'Phone number with country code', example: '+593991234567' })
  @NormalizeMobilePhone()
  @IsMobilePhone()
  phoneNumber: string

  @ApiProperty({ description: 'Country ID', example: 1 })
  @IsInt()
  @Min(1)
  countryId: number

  @ApiPropertyOptional({ description: 'Province ID', example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  provinceId?: number

  @ApiPropertyOptional({ description: 'Canton ID', example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  cantonId?: number

  @ApiPropertyOptional({ description: 'Birth date (YYYY-MM-DD)', example: '1995-04-23' })
  @IsOptional()
  @IsDateString()
  birthDate?: string

  @ApiPropertyOptional({ enum: Gender, description: 'Gender', example: 'female' })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender

  @ApiPropertyOptional({
    description: 'Acceptance of the privacy policy and terms of service. Must be true when sent',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Equals(true)
  acceptedTerms?: boolean

  @ApiPropertyOptional({
    description:
      'Confirmation that a legal guardian is registering on behalf of a minor. Must be true when sent',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Equals(true)
  guardianConsent?: boolean

  @ApiPropertyOptional({
    description: 'Opt-in to community emails (birthday, Christmas, New Year). Ignored for minors',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  communityEmails?: boolean
}
