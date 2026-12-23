import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { NormalizeEmail } from '@shared/http/decorators/normalize-email.decorator'
import { IsEmail, IsOptional, IsString, Matches, MaxLength } from 'class-validator'

export class RequestPasswordResetDto {
  @ApiProperty({ description: 'Email address', example: 'customer@example.com' })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(255)
  email: string

  /** One leading slash and never `//` or a backslash: a path of our own site, not another one. */
  @ApiPropertyOptional({
    description: 'Path of the web front to return to after signing in',
    example: '/recap/2026',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Matches(/^\/(?!\/)[\w\-./?=&%]*$/)
  redirect?: string
}
