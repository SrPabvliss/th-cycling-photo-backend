import type {
  ActiveCartProjection,
  CartItemsByEventProjection,
  CartRemovalNoticeProjection,
  CartSummaryProjection,
  CartViewProjection,
} from '@cart/application/projections'

export interface ICartReadRepository {
  findActiveByUserId(userId: string): Promise<ActiveCartProjection | null>
  findActiveBySessionId(sessionId: string): Promise<ActiveCartProjection | null>
  getCartView(cartId: string): Promise<CartViewProjection>
  getCartItemsByEvent(cartId: string): Promise<CartItemsByEventProjection[]>
  getCartSummary(cartId: string): Promise<CartSummaryProjection>
  getLiveEventIds(cartId: string): Promise<string[]>
  /** Events with photos retired from this cart whose notice the buyer never closed. */
  getUnseenRetiredEventIds(cartId: string): Promise<string[]>
  getUnseenRemovalNotices(cartId: string): Promise<CartRemovalNoticeProjection[]>
}

export const CART_READ_REPOSITORY = Symbol('CART_READ_REPOSITORY')
