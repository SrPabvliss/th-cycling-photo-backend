import type { PrizePhotoContentType } from './generate-prize-photo-url.dto'

export class GeneratePrizePhotoUrlCommand {
  constructor(
    public readonly fileName: string,
    public readonly contentType: PrizePhotoContentType,
  ) {}
}
