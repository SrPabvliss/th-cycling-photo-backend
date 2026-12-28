import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import { AppException, toEcuadorDateOnly } from '@shared/domain'
import {
  type IRaffleOrdersReader,
  RAFFLE_ORDERS_READER,
} from '../../../domain/ports/raffle-orders-reader.port'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { deriveListState, deriveRaffleStatus } from '../../../domain/raffle-state'
import { summarizeParticipants, ticketsPerPerson } from '../../../domain/raffle-tickets'
import type {
  RaffleDetailEventProjection,
  RaffleDetailProjection,
} from '../../projections/raffle-detail.projection'
import { toResponseRulesProjection } from '../../projections/response-rules.projection'
import { RafflePrizePhotoUrls } from '../../services/raffle-prize-photo-urls.service'
import { RaffleTicketsService } from '../../services/raffle-tickets.service'
import { GetRaffleDetailQuery } from './get-raffle-detail.query'

@QueryHandler(GetRaffleDetailQuery)
export class GetRaffleDetailHandler implements IQueryHandler<GetRaffleDetailQuery> {
  constructor(
    @Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository,
    @Inject(RAFFLE_ORDERS_READER) private readonly ordersReader: IRaffleOrdersReader,
    private readonly raffleTickets: RaffleTicketsService,
    private readonly prizePhotos: RafflePrizePhotoUrls,
  ) {}

  async execute({ raffleId }: GetRaffleDetailQuery): Promise<RaffleDetailProjection> {
    const raffle = await this.raffleRepo.findById(raffleId)
    if (!raffle) throw AppException.notFound('entities.raffle', raffleId)

    const now = new Date()
    const [{ tickets, ordersByEvent }, rounds, prizesWithWinner, prizes] = await Promise.all([
      this.raffleTickets.ticketSet(raffle),
      this.raffleRepo.countRounds(raffle.id),
      this.raffleRepo.findPrizeIdsWithWinner(raffle.id, 'live'),
      this.prizePhotos.resolve(raffle.prizes, now),
    ])
    const participants = summarizeParticipants(tickets)
    const today = toEcuadorDateOnly(now)
    const won = new Set(prizesWithWinner)

    return {
      id: raffle.id,
      name: raffle.name,
      scheduledAt: raffle.scheduledAt,
      paidFrom: raffle.paidFrom,
      paidTo: raffle.paidTo,
      allEvents: raffle.allEvents,
      eventIds: raffle.eventIds,
      includeGifted: raffle.includeGifted,
      ticketMode: raffle.ticketMode,
      response: toResponseRulesProjection(raffle.response),
      status: deriveRaffleStatus(raffle),
      editable: !raffle.frozenAt && !raffle.closedAt,
      deletable: !raffle.frozenAt,
      frozenAt: raffle.frozenAt,
      closedAt: raffle.closedAt,
      listState: deriveListState(raffle, now),
      checkedAt: now,
      counts: {
        people: participants.length,
        tickets: tickets.length,
        ticketsToday: raffle.frozenAt
          ? 0
          : tickets.filter((t) => toEcuadorDateOnly(t.effectiveAt) === today).length,
      },
      ticketsPerPerson: ticketsPerPerson(participants),
      events: await this.events(
        raffle.allEvents ? [...ordersByEvent.keys()] : raffle.eventIds,
        ordersByEvent,
      ),
      prizes: prizes.map((p) => ({
        id: p.id,
        position: p.position,
        name: p.name,
        photoUrl: p.photoUrl,
        status: p.status,
        hasWinner: won.has(p.id),
      })),
      rounds,
    }
  }

  /** The chosen events (or, for all events, those contributing orders), start date descending. */
  private async events(
    ids: string[],
    ordersByEvent: Map<string, { name: string; orders: number }>,
  ): Promise<RaffleDetailEventProjection[]> {
    const meta = new Map((await this.ordersReader.findEventsByIds(ids)).map((e) => [e.id, e]))
    return ids
      .flatMap((id) => {
        const name = meta.get(id)?.name ?? ordersByEvent.get(id)?.name
        if (!name) return []
        return [
          {
            id,
            name,
            orders: ordersByEvent.get(id)?.orders ?? 0,
            startDate: meta.get(id)?.startDate ?? '',
          },
        ]
      })
      .sort((a, b) => b.startDate.localeCompare(a.startDate) || a.name.localeCompare(b.name))
      .map(({ startDate: _startDate, ...event }) => event)
  }
}
