import { findActiveCart } from '@cart/application/support/find-active-cart'
import {
  CART_READ_REPOSITORY,
  CART_WRITE_REPOSITORY,
  type ICartReadRepository,
  type ICartWriteRepository,
} from '@cart/domain/ports'
import { EVENT_READ_REPOSITORY, type IEventReadRepository } from '@events/domain/ports'
import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { RetireUnavailableCartItemsCommand } from './retire-unavailable-items.command'

/**
 * Drops from the cart the photos of events that left public sale, leaving a notice for the buyer.
 * It runs whenever the cart is read, so a cart never shows what cannot be bought.
 *
 * It also undoes that for an event published again while the notice was still unread: the buyer
 * was never told anything, so the photos go back and the cart reads as they left it. A notice the
 * buyer closed, or a refused checkout, already told them: those photos stay out.
 */
@CommandHandler(RetireUnavailableCartItemsCommand)
export class RetireUnavailableCartItemsHandler
  implements ICommandHandler<RetireUnavailableCartItemsCommand>
{
  constructor(
    @Inject(CART_READ_REPOSITORY) private readonly cartReadRepo: ICartReadRepository,
    @Inject(CART_WRITE_REPOSITORY) private readonly cartWriteRepo: ICartWriteRepository,
    @Inject(EVENT_READ_REPOSITORY) private readonly eventReadRepo: IEventReadRepository,
  ) {}

  async execute(command: RetireUnavailableCartItemsCommand): Promise<void> {
    const cart = await findActiveCart(this.cartReadRepo, command.userId, command.sessionId)
    if (!cart) return

    const [liveEventIds, retiredEventIds] = await Promise.all([
      this.cartReadRepo.getLiveEventIds(cart.id),
      this.cartReadRepo.getUnseenRetiredEventIds(cart.id),
    ])
    const eventIds = [...new Set([...liveEventIds, ...retiredEventIds])]
    if (eventIds.length === 0) return

    const onSale = new Set(await this.eventReadRepo.findPublicEventIds(eventIds))

    const unavailable = liveEventIds.filter((eventId) => !onSale.has(eventId))
    if (unavailable.length > 0) await this.cartWriteRepo.retireItemsOfEvents(cart.id, unavailable)

    const backOnSale = retiredEventIds.filter((eventId) => onSale.has(eventId))
    if (backOnSale.length > 0) {
      await this.cartWriteRepo.restoreUnseenItemsOfEvents(cart.id, backOnSale)
    }
  }
}
