import { findActiveCart } from '@cart/application/support/find-active-cart'
import {
  CART_READ_REPOSITORY,
  CART_WRITE_REPOSITORY,
  type ICartReadRepository,
  type ICartWriteRepository,
} from '@cart/domain/ports'
import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { MarkRemovalNoticeSeenCommand } from './mark-removal-notice-seen.command'

/** Idempotent: no cart, an unknown event or nothing left to mark all end quietly. */
@CommandHandler(MarkRemovalNoticeSeenCommand)
export class MarkRemovalNoticeSeenHandler implements ICommandHandler<MarkRemovalNoticeSeenCommand> {
  constructor(
    @Inject(CART_READ_REPOSITORY) private readonly cartReadRepo: ICartReadRepository,
    @Inject(CART_WRITE_REPOSITORY) private readonly cartWriteRepo: ICartWriteRepository,
  ) {}

  async execute(command: MarkRemovalNoticeSeenCommand): Promise<void> {
    const cart = await findActiveCart(this.cartReadRepo, command.userId, command.sessionId)
    if (!cart) return

    await this.cartWriteRepo.markRemovalNoticeSeen(cart.id, command.eventId)
  }
}
