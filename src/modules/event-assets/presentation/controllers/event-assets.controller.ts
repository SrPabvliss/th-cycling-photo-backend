import { OptionalJwtAuthGuard } from '@auth/infrastructure/guards/optional-jwt-auth.guard'
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'
import { CommandBus, QueryBus } from '@nestjs/cqrs'
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger'
import { EntityIdProjection } from '@shared/application'
import { CurrentUser, type ICurrentUser, Public } from '@shared/auth'
import { BlocksWhenFrozen } from '@shared/authorization/presentation/decorators/freeze-policy.decorator'
import { RequirePermission } from '@shared/authorization/presentation/decorators/require-permission.decorator'
import { ApiEnvelopeErrorResponse, ApiEnvelopeResponse, SuccessMessage } from '@shared/http'
import type { Request } from 'express'
import {
  ConfirmAssetUploadCommand,
  ConfirmAssetUploadDto,
  DeleteEventAssetCommand,
  GenerateAssetPresignedUrlCommand,
  GenerateAssetPresignedUrlDto,
  SetAssetFocalPointCommand,
  SetAssetFocalPointDto,
} from '../../application/commands'
import { AssetPresignedUrlProjection, EventAssetProjection } from '../../application/projections'
import { GetEventAssetsQuery } from '../../application/queries'
import type { EventAssetType } from '../../domain/value-objects/event-asset-type.enum'

@ApiTags('Event Assets')
@ApiBearerAuth()
@Controller('events/:eventId/assets')
export class EventAssetsController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  @SuccessMessage('success.LIST')
  @ApiOperation({ summary: 'List all assets for an event' })
  @ApiParam({ name: 'eventId', description: 'Event UUID', format: 'uuid' })
  @ApiEnvelopeResponse({
    status: 200,
    description: 'Event assets retrieved',
    type: EventAssetProjection,
    isArray: true,
  })
  @ApiEnvelopeErrorResponse({ status: 401, description: 'Authorization header sent but not valid' })
  async getAssets(@Req() req: Request, @Param('eventId') eventId: string) {
    const user = (req as Request & { user?: ICurrentUser }).user ?? null
    return this.queryBus.execute(new GetEventAssetsQuery(eventId, user?.userId ?? null))
  }

  @RequirePermission('event_asset.presign')
  @BlocksWhenFrozen()
  @Post(':assetType/presigned-url')
  @SuccessMessage('success.CREATED', { entity: 'entities.presigned_url' })
  @ApiOperation({ summary: 'Generate presigned URL for asset upload' })
  @ApiParam({ name: 'eventId', description: 'Event UUID', format: 'uuid' })
  @ApiParam({
    name: 'assetType',
    description: 'Asset type',
    enum: ['cover_image'],
  })
  @ApiEnvelopeResponse({
    status: 201,
    description: 'Presigned URL generated',
    type: AssetPresignedUrlProjection,
  })
  @ApiEnvelopeErrorResponse({ status: 404, description: 'Event not found' })
  async generatePresignedUrl(
    @Param('eventId') eventId: string,
    @Param('assetType') assetType: EventAssetType,
    @Body() dto: GenerateAssetPresignedUrlDto,
    @CurrentUser() user: ICurrentUser,
  ) {
    const command = new GenerateAssetPresignedUrlCommand(
      eventId,
      assetType,
      dto.fileName,
      dto.contentType,
      user.userId,
    )
    return this.commandBus.execute(command)
  }

  @RequirePermission('event_asset.confirm')
  @BlocksWhenFrozen()
  @Post(':assetType/confirm')
  @SuccessMessage('success.UPDATED', { entity: 'entities.event_asset' })
  @ApiOperation({ summary: 'Confirm asset upload after presigned URL flow' })
  @ApiParam({ name: 'eventId', description: 'Event UUID', format: 'uuid' })
  @ApiParam({
    name: 'assetType',
    description: 'Asset type',
    enum: ['cover_image'],
  })
  @ApiEnvelopeResponse({
    status: 200,
    description: 'Asset upload confirmed',
    type: EntityIdProjection,
  })
  @ApiEnvelopeErrorResponse({ status: 404, description: 'Event not found' })
  @ApiEnvelopeErrorResponse({ status: 422, description: 'Invalid storage key' })
  async confirmUpload(
    @Param('eventId') eventId: string,
    @Param('assetType') assetType: EventAssetType,
    @Body() dto: ConfirmAssetUploadDto,
    @CurrentUser() user: ICurrentUser,
  ) {
    const command = new ConfirmAssetUploadCommand(
      eventId,
      assetType,
      dto.storageKey,
      dto.fileSize ? BigInt(dto.fileSize) : null,
      dto.mimeType ?? null,
      user.userId,
      dto.focalX,
      dto.focalY,
    )
    return this.commandBus.execute(command)
  }

  @RequirePermission('event_asset.confirm')
  @BlocksWhenFrozen()
  @Patch(':assetType/focal-point')
  @SuccessMessage('success.UPDATED', { entity: 'entities.event_asset' })
  @ApiOperation({ summary: 'Move the crop origin of an asset without re-uploading it' })
  @ApiParam({ name: 'eventId', description: 'Event UUID', format: 'uuid' })
  @ApiParam({ name: 'assetType', description: 'Asset type', enum: ['cover_image'] })
  @ApiEnvelopeResponse({
    status: 200,
    description: 'Focal point updated',
    type: EntityIdProjection,
  })
  @ApiEnvelopeErrorResponse({ status: 404, description: 'Event or asset not found' })
  async setFocalPoint(
    @Param('eventId') eventId: string,
    @Param('assetType') assetType: EventAssetType,
    @Body() dto: SetAssetFocalPointDto,
    @CurrentUser() user: ICurrentUser,
  ) {
    return this.commandBus.execute(
      new SetAssetFocalPointCommand(eventId, assetType, dto.focalX, dto.focalY, user.userId),
    )
  }

  @RequirePermission('event_asset.delete')
  @BlocksWhenFrozen()
  @Delete(':assetType')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an event asset' })
  @ApiParam({ name: 'eventId', description: 'Event UUID', format: 'uuid' })
  @ApiParam({
    name: 'assetType',
    description: 'Asset type',
    enum: ['cover_image', 'event_logo', 'hero_image', 'poster'],
  })
  @ApiEnvelopeErrorResponse({ status: 404, description: 'Asset not found' })
  async deleteAsset(
    @Param('eventId') eventId: string,
    @Param('assetType') assetType: EventAssetType,
    @CurrentUser() user: ICurrentUser,
  ) {
    await this.commandBus.execute(new DeleteEventAssetCommand(eventId, assetType, user.userId))
  }
}
