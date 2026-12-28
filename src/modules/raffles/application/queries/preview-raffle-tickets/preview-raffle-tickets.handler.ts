import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import {
  type IRaffleOrdersReader,
  RAFFLE_ORDERS_READER,
} from '../../../domain/ports/raffle-orders-reader.port'
import { assertTicketCriteria } from '../../../domain/raffle-state'
import { countTicketModes } from '../../../domain/raffle-tickets'
import type { RafflePreviewProjection } from '../../projections/raffle-preview.projection'
import { PreviewRaffleTicketsQuery } from './preview-raffle-tickets.query'

@QueryHandler(PreviewRaffleTicketsQuery)
export class PreviewRaffleTicketsHandler implements IQueryHandler<PreviewRaffleTicketsQuery> {
  constructor(@Inject(RAFFLE_ORDERS_READER) private readonly ordersReader: IRaffleOrdersReader) {}

  // Orders are read once for every event so the event picker can show each event's count,
  // then narrowed to the chosen events for the mode counts.
  async execute({ criteria }: PreviewRaffleTicketsQuery): Promise<RafflePreviewProjection> {
    assertTicketCriteria(criteria)
    const all = await this.ordersReader.findEligibleOrders({ ...criteria, allEvents: true })

    const ordersPerEvent = new Map<string, number>()
    for (const o of all) ordersPerEvent.set(o.eventId, (ordersPerEvent.get(o.eventId) ?? 0) + 1)
    const events = (await this.ordersReader.findEventsByIds([...ordersPerEvent.keys()]))
      .sort((a, b) => b.startDate.localeCompare(a.startDate) || a.name.localeCompare(b.name))
      .map((e) => ({ ...e, orders: ordersPerEvent.get(e.id) ?? 0 }))

    const chosen = new Set(criteria.eventIds)
    const counted = criteria.allEvents ? all : all.filter((o) => chosen.has(o.eventId))
    return { modes: countTicketModes(counted), events }
  }
}
