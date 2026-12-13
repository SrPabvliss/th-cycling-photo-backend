import { ApiProperty } from '@nestjs/swagger'

export class CartRemovalNoticeProjection {
  @ApiProperty({ description: 'Event whose photos left the cart' })
  eventId: string

  @ApiProperty({ description: 'Event name' })
  eventName: string

  @ApiProperty({
    description: 'Photos of the event retired from the cart and not yet acknowledged',
  })
  photoCount: number
}
