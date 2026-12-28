import { randomUUID } from 'node:crypto'
import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { type IStorageAdapter, STORAGE_ADAPTER } from '@shared/storage/domain/ports'
import type { PrizePhotoUploadProjection } from '../../projections/prize-photo-upload.projection'
import { PRIZE_PHOTO_KEY_PREFIX } from '../../services/raffle-input.service'
import { GeneratePrizePhotoUrlCommand } from './generate-prize-photo-url.command'

const PRESIGNED_URL_EXPIRY_SECONDS = 300

@CommandHandler(GeneratePrizePhotoUrlCommand)
export class GeneratePrizePhotoUrlHandler implements ICommandHandler<GeneratePrizePhotoUrlCommand> {
  constructor(@Inject(STORAGE_ADAPTER) private readonly storage: IStorageAdapter) {}

  async execute(command: GeneratePrizePhotoUrlCommand): Promise<PrizePhotoUploadProjection> {
    const sanitizedFileName = command.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
    const result = await this.storage.getPresignedUrl({
      key: `${PRIZE_PHOTO_KEY_PREFIX}${randomUUID()}-${sanitizedFileName}`,
      contentType: command.contentType,
      expiresIn: PRESIGNED_URL_EXPIRY_SECONDS,
    })
    return { url: result.url, key: result.objectKey, expiresIn: result.expiresIn }
  }
}
