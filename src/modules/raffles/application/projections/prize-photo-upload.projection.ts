import { ApiProperty } from '@nestjs/swagger'

export class PrizePhotoUploadProjection {
  @ApiProperty({ description: 'Presigned PUT URL' }) url: string
  @ApiProperty({ description: 'Storage key to send back as the prize photoKey' }) key: string
  @ApiProperty({ description: 'Seconds the URL stays valid' }) expiresIn: number
}
