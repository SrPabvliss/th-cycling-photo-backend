import type { Prisma } from '@generated/prisma/client'
import { Inject, Injectable } from '@nestjs/common'
import {
  type IRaffleOrdersReader,
  RAFFLE_ORDERS_READER,
} from '../../domain/ports/raffle-orders-reader.port'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
  type RaffleRow,
} from '../../domain/ports/raffle-repository.port'
import { buildRaffleTickets, type ComputedTicket } from '../../domain/raffle-tickets'

export interface RaffleTicketSet {
  tickets: ComputedTicket[]
  /**
   * Orders behind the list, per event. Before freezing these are the eligible orders; after, the
   * distinct orders of the frozen tickets (the only order set the raffle still has).
   */
  ordersByEvent: Map<string, { name: string; orders: number }>
}

/** The one place that picks the frozen list or the computed one. */
@Injectable()
export class RaffleTicketsService {
  constructor(
    @Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository,
    @Inject(RAFFLE_ORDERS_READER) private readonly ordersReader: IRaffleOrdersReader,
  ) {}

  async baseTickets(raffle: RaffleRow, tx?: Prisma.TransactionClient): Promise<ComputedTicket[]> {
    return (await this.ticketSet(raffle, tx)).tickets
  }

  /**
   * The photos a ticket may stand for. By photo, its own. By order, the photos of that order. By
   * person, the photos of every order of that person the raffle counts (up to the freeze). The
   * spin picks one of them, so a winning ticket always points at one photo: an account that bought
   * for a group has many riders, and the photo says which of them won. Chances between tickets
   * do not change.
   */
  async ticketPhotoIds(
    raffle: RaffleRow,
    ticket: ComputedTicket,
    tx?: Prisma.TransactionClient,
  ): Promise<string[]> {
    if (ticket.photoId) return [ticket.photoId]
    const orderIds = new Set([ticket.orderId])
    if (raffle.ticketMode === 'per_person') {
      const orders = await this.ordersReader.findEligibleOrders(this.criteriaOf(raffle), tx)
      const frozenAt = raffle.frozenAt
      for (const o of orders) {
        if (o.userId === ticket.userId && (!frozenAt || o.effectiveAt <= frozenAt)) {
          orderIds.add(o.orderId)
        }
      }
    }
    return this.ordersReader.findPhotoIdsByOrders([...orderIds], tx)
  }

  private criteriaOf(raffle: RaffleRow) {
    return {
      paidFrom: raffle.paidFrom,
      paidTo: raffle.paidTo,
      allEvents: raffle.allEvents,
      eventIds: raffle.eventIds,
      includeGifted: raffle.includeGifted,
    }
  }

  async ticketSet(raffle: RaffleRow, tx?: Prisma.TransactionClient): Promise<RaffleTicketSet> {
    const ordersByEvent = new Map<string, { name: string; orders: Set<string> }>()
    const add = (eventId: string, name: string, orderId: string) => {
      const entry = ordersByEvent.get(eventId) ?? { name, orders: new Set<string>() }
      entry.orders.add(orderId)
      ordersByEvent.set(eventId, entry)
    }

    let tickets: ComputedTicket[]
    if (raffle.frozenAt) {
      tickets = await this.raffleRepo.listFrozenTickets(raffle.id, tx)
      for (const t of tickets) add(t.eventId, t.eventName, t.orderId)
    } else {
      const orders = await this.ordersReader.findEligibleOrders(this.criteriaOf(raffle), tx)
      for (const o of orders) add(o.eventId, o.eventName, o.orderId)
      tickets = buildRaffleTickets(orders, raffle.ticketMode)
    }

    return {
      tickets,
      ordersByEvent: new Map(
        [...ordersByEvent].map(([id, e]) => [id, { name: e.name, orders: e.orders.size }]),
      ),
    }
  }
}
