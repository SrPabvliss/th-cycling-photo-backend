import { OptionalJwtAuthGuard } from '@auth/infrastructure/guards/optional-jwt-auth.guard'
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { CommandBus, QueryBus } from '@nestjs/cqrs'
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger'
import { SkipThrottle } from '@nestjs/throttler'
import { EntityIdProjection } from '@shared/application'
import { CurrentUser, type ICurrentUser, Public } from '@shared/auth'
import { Authenticated } from '@shared/authorization/presentation/decorators/authenticated.decorator'
import {
  AllowedWhenFrozen,
  BlocksWhenFrozen,
} from '@shared/authorization/presentation/decorators/freeze-policy.decorator'
import { RequirePermission } from '@shared/authorization/presentation/decorators/require-permission.decorator'
import { ApiEnvelopeErrorResponse, ApiEnvelopeResponse, SuccessMessage } from '@shared/http'
import type { Request } from 'express'
import {
  AssignCategoryToEventCommand,
  AssignCategoryToEventDto,
  CreatePhotoCategoryCommand,
  CreatePhotoCategoryDto,
  UnassignCategoryFromEventCommand,
} from '../../application/commands'
import { PhotoCategoryProjection } from '../../application/projections'
import { GetAllCategoriesQuery, GetPhotoCategoriesQuery } from '../../application/queries'

@ApiTags('Photo Categories')
@ApiBearerAuth()
@Controller()
export class PhotoCategoriesController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  // ─── Global category endpoints ────────────────────────────────────────────

  @Authenticated()
  @Get('photo-categories')
  @SuccessMessage('success.LIST')
  @ApiOperation({ summary: 'List all global photo categories' })
  @ApiEnvelopeResponse({
    status: 200,
    description: 'All photo categories',
    type: PhotoCategoryProjection,
    isArray: true,
  })
  @ApiQuery({
    name: 'eventId',
    required: false,
    description: 'Event UUID whose organizer to list for',
  })
  async getAll(
    @CurrentUser() user: ICurrentUser,
    @Query('eventId', new ParseUUIDPipe({ optional: true })) eventId?: string,
  ) {
    return this.queryBus.execute(new GetAllCategoriesQuery(user.userId, eventId ?? null))
  }

  @RequirePermission('photo_category.create')
  @AllowedWhenFrozen()
  @Post('photo-categories')
  @SuccessMessage('success.CREATED', { entity: 'entities.photo_category' })
  @ApiOperation({ summary: 'Create a global photo category' })
  @ApiEnvelopeResponse({ status: 201, description: 'Category created', type: EntityIdProjection })
  @ApiEnvelopeErrorResponse({ status: 409, description: 'Category name already exists' })
  async create(@Body() dto: CreatePhotoCategoryDto, @CurrentUser() user: ICurrentUser) {
    return this.commandBus.execute(
      new CreatePhotoCategoryCommand(dto.name, user.userId, dto.base ?? false),
    )
  }

  // ─── Event-scoped category endpoints ──────────────────────────────────────

  @SkipThrottle()
  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get('events/:eventId/photo-categories')
  @SuccessMessage('success.LIST')
  @ApiOperation({ summary: 'List photo categories assigned to an event' })
  @ApiParam({ name: 'eventId', description: 'Event UUID', format: 'uuid' })
  @ApiEnvelopeResponse({
    status: 200,
    description: 'Event photo categories with photo count',
    type: PhotoCategoryProjection,
    isArray: true,
  })
  @ApiEnvelopeErrorResponse({ status: 401, description: 'Authorization header sent but not valid' })
  async getByEvent(@Req() req: Request, @Param('eventId') eventId: string) {
    const user = (req as Request & { user?: ICurrentUser }).user ?? null
    return this.queryBus.execute(new GetPhotoCategoriesQuery(eventId, user?.userId ?? null))
  }

  @RequirePermission('photo_category.event.assign')
  @BlocksWhenFrozen()
  @Post('events/:eventId/photo-categories')
  @SuccessMessage('success.CREATED', { entity: 'entities.photo_category' })
  @ApiOperation({ summary: 'Assign a global category to an event' })
  @ApiParam({ name: 'eventId', description: 'Event UUID', format: 'uuid' })
  @ApiEnvelopeResponse({ status: 201, description: 'Category assigned', type: EntityIdProjection })
  @ApiEnvelopeErrorResponse({ status: 404, description: 'Event or category not found' })
  async assignToEvent(
    @Param('eventId') eventId: string,
    @Body() dto: AssignCategoryToEventDto,
    @CurrentUser() user: ICurrentUser,
  ) {
    return this.commandBus.execute(
      new AssignCategoryToEventCommand(eventId, dto.photoCategoryId, user.userId),
    )
  }

  @RequirePermission('photo_category.event.remove')
  @BlocksWhenFrozen()
  @Delete('events/:eventId/photo-categories/:photoCategoryId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unassign a category from an event' })
  @ApiParam({ name: 'eventId', description: 'Event UUID', format: 'uuid' })
  @ApiParam({ name: 'photoCategoryId', description: 'Photo Category ID', type: Number })
  async unassignFromEvent(
    @Param('eventId') eventId: string,
    @Param('photoCategoryId', ParseIntPipe) photoCategoryId: number,
    @CurrentUser() user: ICurrentUser,
  ) {
    await this.commandBus.execute(
      new UnassignCategoryFromEventCommand(eventId, photoCategoryId, user.userId),
    )
  }
}
