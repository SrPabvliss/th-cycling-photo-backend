import type { CartRemovalNoticeProjection } from '@cart/application/projections'
import { findActiveCart } from '@cart/application/support/find-active-cart'
import { CART_READ_REPOSITORY, type ICartReadRepository } from '@cart/domain/ports'
import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import { GetCartRemovalNoticesQuery } from './get-cart-removal-notices.query'

@QueryHandler(GetCartRemovalNoticesQuery)
export class GetCartRemovalNoticesHandler implements IQueryHandler<GetCartRemovalNoticesQuery> {
  constructor(@Inject(CART_READ_REPOSITORY) private readonly cartReadRepo: ICartReadRepository) {}

  async execute(query: GetCartRemovalNoticesQuery): Promise<CartRemovalNoticeProjection[]> {
    const cart = await findActiveCart(this.cartReadRepo, query.userId, query.sessionId)
    if (!cart) return []

    return this.cartReadRepo.getUnseenRemovalNotices(cart.id)
  }
}
