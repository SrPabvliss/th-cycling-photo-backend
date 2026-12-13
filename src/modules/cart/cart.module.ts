import { AuthModule } from '@auth/auth.module'
import { BillingModule } from '@billing/billing.module'
import { AddToCartHandler } from '@cart/application/commands/add-to-cart/add-to-cart.handler'
import { CheckoutCartHandler } from '@cart/application/commands/checkout-cart/checkout-cart.handler'
import { MarkRemovalNoticeSeenHandler } from '@cart/application/commands/mark-removal-notice-seen/mark-removal-notice-seen.handler'
import { MergeCartHandler } from '@cart/application/commands/merge-cart/merge-cart.handler'
import { RemoveFromCartHandler } from '@cart/application/commands/remove-from-cart/remove-from-cart.handler'
import { RetireUnavailableCartItemsHandler } from '@cart/application/commands/retire-unavailable-items/retire-unavailable-items.handler'
import { SettleCartHandler } from '@cart/application/commands/settle-cart/settle-cart.handler'
import { GetCartHandler } from '@cart/application/queries/get-cart/get-cart.handler'
import { GetCartRemovalNoticesHandler } from '@cart/application/queries/get-cart-removal-notices/get-cart-removal-notices.handler'
import { CART_READ_REPOSITORY, CART_WRITE_REPOSITORY } from '@cart/domain/ports'
import { CartReadRepository } from '@cart/infrastructure/repositories/cart-read.repository'
import { CartWriteRepository } from '@cart/infrastructure/repositories/cart-write.repository'
import { CartController } from '@cart/presentation/controllers/cart.controller'
import { EventsModule } from '@events/events.module'
import { forwardRef, Module } from '@nestjs/common'
import { CqrsModule } from '@nestjs/cqrs'
import { OrdersModule } from '@orders/orders.module'
import { PaymentsModule } from '@payments/payments.module'
import { PhotosModule } from '@photos/photos.module'
import { PricingModule } from '@pricing/pricing.module'

const CommandHandlers = [
  AddToCartHandler,
  RemoveFromCartHandler,
  MergeCartHandler,
  CheckoutCartHandler,
  SettleCartHandler,
  RetireUnavailableCartItemsHandler,
  MarkRemovalNoticeSeenHandler,
]
const QueryHandlers = [GetCartHandler, GetCartRemovalNoticesHandler]

@Module({
  imports: [
    CqrsModule,
    forwardRef(() => AuthModule),
    BillingModule,
    forwardRef(() => EventsModule),
    forwardRef(() => OrdersModule),
    forwardRef(() => PhotosModule),
    PaymentsModule,
    PricingModule,
  ],
  controllers: [CartController],
  providers: [
    ...CommandHandlers,
    ...QueryHandlers,
    { provide: CART_READ_REPOSITORY, useClass: CartReadRepository },
    { provide: CART_WRITE_REPOSITORY, useClass: CartWriteRepository },
  ],
  exports: [CART_READ_REPOSITORY, CART_WRITE_REPOSITORY],
})
export class CartModule {}
