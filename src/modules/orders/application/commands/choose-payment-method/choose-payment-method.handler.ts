import { SettleCartCommand } from '@cart/application/commands'
import { EVENT_READ_REPOSITORY, type IEventReadRepository } from '@events/domain/ports'
import { Inject, Logger } from '@nestjs/common'
import { CommandBus, CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { NotificationsService } from '@notifications/application/services/notifications.service'
import type { Order } from '@orders/domain/entities'
import {
  type IOrderReadRepository,
  type IOrderWriteRepository,
  ORDER_READ_REPOSITORY,
  ORDER_WRITE_REPOSITORY,
} from '@orders/domain/ports'
import { PaymentMethod } from '@orders/domain/value-objects/payment-method.vo'
import { PaymentReceiverResolver } from '@payments/application/services/payment-receiver-resolver.service'
import {
  type IPaymentTransactionWriteRepository,
  PAYMENT_TRANSACTION_WRITE_REPOSITORY,
} from '@payments/domain/ports'
import { EventScope } from '@shared/authorization/domain/event-scope.vo'
import { AppException } from '@shared/domain'
import { ChoosePaymentMethodCommand } from './choose-payment-method.command'

@CommandHandler(ChoosePaymentMethodCommand)
export class ChoosePaymentMethodHandler implements ICommandHandler<ChoosePaymentMethodCommand> {
  private readonly logger = new Logger(ChoosePaymentMethodHandler.name)

  constructor(
    @Inject(ORDER_WRITE_REPOSITORY) private readonly writeRepo: IOrderWriteRepository,
    @Inject(ORDER_READ_REPOSITORY) private readonly readRepo: IOrderReadRepository,
    @Inject(PAYMENT_TRANSACTION_WRITE_REPOSITORY)
    private readonly transactionWriteRepo: IPaymentTransactionWriteRepository,
    private readonly notifications: NotificationsService,
    private readonly receiverResolver: PaymentReceiverResolver,
    @Inject(EVENT_READ_REPOSITORY) private readonly eventReadRepo: IEventReadRepository,
    private readonly commandBus: CommandBus,
  ) {}

  async execute(command: ChoosePaymentMethodCommand): Promise<{ orderIds: string[] }> {
    const orders = await Promise.all(command.orderIds.map((id) => this.readRepo.findById(id)))

    const missing = command.orderIds.filter((_, index) => orders[index] === null)
    if (missing.length > 0) throw AppException.notFound('entities.order', missing[0])

    const found = orders as NonNullable<(typeof orders)[number]>[]
    if (found.some((order) => order.userId !== command.buyerUserId)) {
      throw AppException.forbidden('payment.order_not_yours')
    }

    const eventIds = [...new Set(found.map((order) => order.eventId))]
    const publicEventIds = await this.eventReadRepo.findPublicEventIds(eventIds)
    if (eventIds.some((eventId) => !publicEventIds.includes(eventId))) {
      throw AppException.businessRule('payment.event_not_available')
    }

    if (command.method === PaymentMethod.CARD) {
      for (const eventId of eventIds) {
        if (!(await this.receiverResolver.acceptsCard(eventId))) {
          throw AppException.businessRule('payment.card_unavailable')
        }
      }
    }

    const promoted: Order[] = []

    found.forEach((order) => {
      order.choosePaymentMethod(command.method)
      if (command.method === PaymentMethod.TRANSFER && order.isDraft) {
        order.confirmDraftAsPending()
        promoted.push(order)
      }
    })
    await Promise.all(found.map((order) => this.writeRepo.save(order)))

    await Promise.all(
      promoted.map(async (order) => {
        await this.transactionWriteRepo.expireOpenByOrderId(order.id)

        // Ownership, not tenant scope, is the boundary here: the buyer was verified against
        // `order.userId` above, and a customer's own EventScope is empty so it would match nothing.
        const detail = await this.readRepo.getDetail(order.id, EventScope.unrestricted())
        if (!detail) return

        this.notifications.emitOrderCreated({
          orderId: order.id,
          eventName: detail.eventName,
          customerName: detail.userName,
          photoCount: detail.photos.length,
          subtotal: detail.subtotal !== null ? Number(detail.subtotal) : null,
          currency: detail.snapCurrency,
          createdAt: order.createdAt,
          actorUserId: order.userId,
        })
      }),
    )

    await this.settleCart(command.buyerUserId, promoted)

    return { orderIds: command.orderIds }
  }

  /**
   * A card order switched to transfer is now a placed order, exactly like one checked out by
   * transfer, so its photos leave the buyer's cart the same way: through the operation the paid
   * card path uses. The order is already pending by now, so a cart that cannot be updated is
   * logged instead of failing the switch.
   */
  private async settleCart(buyerUserId: string, promoted: Order[]): Promise<void> {
    if (promoted.length === 0) return

    const orderIds = promoted.map((order) => order.id)
    try {
      await this.commandBus.execute(new SettleCartCommand(buyerUserId, orderIds))
    } catch (error) {
      this.logger.error(
        `A card order switched to transfer but its photos could not be taken out of the cart. orderIds=${orderIds.join(',')} reason=${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }
}
