import { ApiProperty } from '@nestjs/swagger'
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator'

export const PRIZE_PHOTO_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type PrizePhotoContentType = (typeof PRIZE_PHOTO_CONTENT_TYPES)[number]

export class GeneratePrizePhotoUrlDto {
  @ApiProperty({ example: 'bicicleta.jpg', maxLength: 200 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fileName: string

  @ApiProperty({ enum: PRIZE_PHOTO_CONTENT_TYPES })
  @IsIn(PRIZE_PHOTO_CONTENT_TYPES)
  contentType: PrizePhotoContentType
}
