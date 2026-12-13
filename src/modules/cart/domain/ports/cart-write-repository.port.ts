import type { CartSummaryProjection } from '@cart/application/projections'

export interface ICartWriteRepository {
  createCart(data: { userId?: string; sessionId?: string; expiresAt: Date }): Promise<string>
  addItem(cartId: string, photoId: string, eventId: string): Promise<CartSummaryProjection>
  removeItem(cartId: string, photoId: string): Promise<CartSummaryProjection>
  removeItems(cartId: string, photoIds: string[]): Promise<void>
  /** Soft-removes the live items of these events, leaving a notice (already seen when `seen`). */
  retireItemsOfEvents(cartId: string, eventIds: string[], seen?: boolean): Promise<void>
  /** Puts back the retired items of these events whose notice the buyer never closed. */
  restoreUnseenItemsOfEvents(cartId: string, eventIds: string[]): Promise<void>
  markRemovalNoticeSeen(cartId: string, eventId: string): Promise<void>
  mergeAnonymousToUser(sessionCartId: string, userCartId: string): Promise<number>
  transferCartToUser(cartId: string, userId: string): Promise<void>
  markConverted(cartId: string): Promise<void>
}

export const CART_WRITE_REPOSITORY = Symbol('CART_WRITE_REPOSITORY')
