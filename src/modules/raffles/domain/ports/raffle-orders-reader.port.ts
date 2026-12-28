import type { Prisma } from '@generated/prisma/client'
import type { TicketCriteria } from '../raffle-state'
import type { EligibleOrder } from '../raffle-tickets'

export type { TicketCriteria }

export const RAFFLE_ORDERS_READER = Symbol('RAFFLE_ORDERS_READER')

export interface RaffleEventInfo {
  id: string
  name: string
  /** `YYYY-MM-DD` */
  startDate: string
  endDate: string
  place: string | null
}

export interface IRaffleOrdersReader {
  /** Paid/delivered orders (and gifted ones when asked) of non-deleted events inside the period. */
  findEligibleOrders(
    criteria: TicketCriteria,
    tx?: Prisma.TransactionClient,
  ): Promise<EligibleOrder[]>
  /** Distinct photos of those orders, id ascending. */
  findPhotoIdsByOrders(orderIds: string[], tx?: Prisma.TransactionClient): Promise<string[]>
  /** Non-deleted events only. */
  findEventsByIds(ids: string[]): Promise<RaffleEventInfo[]>
}
