import type { ActiveCartProjection } from '@cart/application/projections'
import type { ICartReadRepository } from '@cart/domain/ports'

/** The active cart of the signed-in user, else of the anonymous session, else none. */
export async function findActiveCart(
  cartReadRepo: ICartReadRepository,
  userId: string | null,
  sessionId: string | null,
): Promise<ActiveCartProjection | null> {
  if (userId) return cartReadRepo.findActiveByUserId(userId)
  if (sessionId) return cartReadRepo.findActiveBySessionId(sessionId)
  return null
}
