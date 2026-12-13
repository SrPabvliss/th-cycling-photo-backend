import { OptionalJwtAuthGuard } from '@auth/infrastructure/guards/optional-jwt-auth.guard'
import {
  AddToCartCommand,
  AddToCartDto,
  CheckoutCartCommand,
  CheckoutCartDto,
  MarkRemovalNoticeSeenCommand,
  MarkRemovalNoticeSeenDto,
  MergeCartCommand,
  MergeCartDto,
  RemoveFromCartCommand,
  RetireUnavailableCartItemsCommand,
} from '@cart/application/commands'
import type { CartViewProjection } from '@cart/application/projections'
import {
  CartRemovalNoticeProjection,
  CartSummaryProjection,
  CartViewEventGroupProjection,
  CheckoutResultProjection,
  MergeResultProjection,
} from '@cart/application/projections'
import { GetCartQuery, GetCartRemovalNoticesQuery } from '@cart/application/queries'
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { CommandBus, QueryBus } from '@nestjs/cqrs'
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger'
import { CurrentUser, type ICurrentUser, Public } from '@shared/auth'
import { Authenticated } from '@shared/authorization/presentation/decorators/authenticated.decorator'
import { AllowedWhenFrozen } from '@shared/authorization/presentation/decorators/freeze-policy.decorator'
import { RequirePermission } from '@shared/authorization/presentation/decorators/require-permission.decorator'
import { ApiEnvelopeErrorResponse, ApiEnvelopeResponse, SuccessMessage } from '@shared/http'
import type { Request } from 'express'

@ApiTags('Cart')
@ApiBearerAuth()
@Controller('cart')
export class CartController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  /**
   * The signed-in user, or null for an anonymous visitor. `OptionalJwtAuthGuard` has already
   * answered 401 to any request whose `Authorization` header did not hold.
   */
  private static sessionOf(req: Request): ICurrentUser | null {
    return (req as Request & { user?: ICurrentUser }).user ?? null
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  @SuccessMessage('success.FETCHED', { entity: 'entities.cart' })
  @ApiOperation({ summary: 'Get the current cart (authenticated or anonymous)' })
  @ApiQuery({ name: 'sessionId', required: false, description: 'Session ID for anonymous carts' })
  @ApiEnvelopeResponse({
    status: 200,
    description: 'Cart contents',
    type: CartViewEventGroupProjection,
    isArray: true,
  })
  @ApiEnvelopeErrorResponse({ status: 401, description: 'Authorization header sent but not valid' })
  async getCart(
    @Req() req: Request,
    @Query('sessionId') sessionId?: string,
  ): Promise<CartViewProjection> {
    const user = CartController.sessionOf(req)
    await this.commandBus.execute(
      new RetireUnavailableCartItemsCommand(user?.userId ?? null, sessionId ?? null),
    )
    const query = new GetCartQuery(user?.userId ?? null, sessionId ?? null)
    return this.queryBus.execute(query)
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get('removal-notices')
  @SuccessMessage('success.FETCHED', { entity: 'entities.cart' })
  @ApiOperation({ summary: 'Photos that left the cart because their event left public sale' })
  @ApiQuery({ name: 'sessionId', required: false, description: 'Session ID for anonymous carts' })
  @ApiEnvelopeResponse({
    status: 200,
    description: 'One notice per event with retired photos not yet acknowledged',
    type: CartRemovalNoticeProjection,
    isArray: true,
  })
  @ApiEnvelopeErrorResponse({ status: 401, description: 'Authorization header sent but not valid' })
  async getRemovalNotices(
    @Req() req: Request,
    @Query('sessionId') sessionId?: string,
  ): Promise<CartRemovalNoticeProjection[]> {
    const user = CartController.sessionOf(req)
    await this.commandBus.execute(
      new RetireUnavailableCartItemsCommand(user?.userId ?? null, sessionId ?? null),
    )
    return this.queryBus.execute(
      new GetCartRemovalNoticesQuery(user?.userId ?? null, sessionId ?? null),
    )
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Post('removal-notices/seen')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Mark the removal notice of an event as seen (idempotent)' })
  @ApiEnvelopeErrorResponse({ status: 401, description: 'Authorization header sent but not valid' })
  async markRemovalNoticeSeen(
    @Req() req: Request,
    @Body() dto: MarkRemovalNoticeSeenDto,
  ): Promise<void> {
    const user = CartController.sessionOf(req)
    await this.commandBus.execute(
      new MarkRemovalNoticeSeenCommand(dto.eventId, user?.userId ?? null, dto.sessionId ?? null),
    )
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Post('items')
  @SuccessMessage('success.CREATED', { entity: 'entities.cart' })
  @ApiOperation({ summary: 'Add a photo to the cart' })
  @ApiEnvelopeResponse({
    status: 201,
    description: 'Item added to cart',
    type: CartSummaryProjection,
  })
  @ApiEnvelopeErrorResponse({ status: 401, description: 'Authorization header sent but not valid' })
  @ApiEnvelopeErrorResponse({ status: 404, description: 'Photo not found' })
  async addItem(@Req() req: Request, @Body() dto: AddToCartDto): Promise<CartSummaryProjection> {
    const user = CartController.sessionOf(req)
    const command = new AddToCartCommand(dto.photoId, user?.userId ?? null, dto.sessionId ?? null)
    return this.commandBus.execute(command)
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Delete('items/:photoId')
  @SuccessMessage('success.DELETED', { entity: 'entities.cart' })
  @ApiOperation({ summary: 'Remove a photo from the cart' })
  @ApiQuery({ name: 'sessionId', required: false, description: 'Session ID for anonymous carts' })
  @ApiEnvelopeResponse({
    status: 200,
    description: 'Item removed from cart',
    type: CartSummaryProjection,
  })
  @ApiEnvelopeErrorResponse({ status: 401, description: 'Authorization header sent but not valid' })
  @ApiEnvelopeErrorResponse({ status: 422, description: 'No active cart found' })
  async removeItem(
    @Req() req: Request,
    @Param('photoId') photoId: string,
    @Query('sessionId') sessionId?: string,
  ): Promise<CartSummaryProjection> {
    const user = CartController.sessionOf(req)
    const command = new RemoveFromCartCommand(photoId, user?.userId ?? null, sessionId ?? null)
    return this.commandBus.execute(command)
  }

  @Authenticated()
  @Post('merge')
  @SuccessMessage('success.UPDATED', { entity: 'entities.cart' })
  @ApiOperation({ summary: 'Merge anonymous cart into authenticated user cart' })
  @ApiEnvelopeResponse({ status: 200, description: 'Cart merged', type: MergeResultProjection })
  async merge(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: MergeCartDto,
  ): Promise<MergeResultProjection> {
    const command = new MergeCartCommand(user.userId, dto.sessionId)
    return this.commandBus.execute(command)
  }

  @RequirePermission('cart.checkout')
  @AllowedWhenFrozen()
  @Post('checkout')
  @SuccessMessage('success.CREATED', { entity: 'entities.order' })
  @ApiOperation({ summary: 'Checkout the cart — creates orders per event' })
  @ApiEnvelopeResponse({
    status: 201,
    description: 'Orders created from cart checkout',
    type: CheckoutResultProjection,
  })
  @ApiEnvelopeErrorResponse({ status: 422, description: 'Cart empty or checkout failed' })
  async checkout(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: CheckoutCartDto,
  ): Promise<CheckoutResultProjection> {
    const command = new CheckoutCartCommand(
      user.userId,
      dto.items.map((i) => ({
        eventId: i.eventId,
        bibNumber: i.bibNumber ?? null,
        snapCategoryName: i.snapCategoryName ?? null,
      })),
      dto.method,
      dto.billingAccountId,
    )
    return this.commandBus.execute(command)
  }
}
