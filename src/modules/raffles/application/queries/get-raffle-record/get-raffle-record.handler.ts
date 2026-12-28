import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleOrdersReader,
  RAFFLE_ORDERS_READER,
} from '../../../domain/ports/raffle-orders-reader.port'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { prizeHolding } from '../../../domain/raffle-holders'
import type { RaffleRecordProjection } from '../../projections/raffle-record.projection'
import { toResponseRulesProjection } from '../../projections/response-rules.projection'
import { GetRaffleRecordQuery } from './get-raffle-record.query'

/** Data of the printable record. Built only from what the raffle froze: no contact fields. */
@QueryHandler(GetRaffleRecordQuery)
export class GetRaffleRecordHandler implements IQueryHandler<GetRaffleRecordQuery> {
  constructor(
    @Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository,
    @Inject(RAFFLE_ORDERS_READER) private readonly ordersReader: IRaffleOrdersReader,
  ) {}

  async execute({ raffleId }: GetRaffleRecordQuery): Promise<RaffleRecordProjection> {
    const raffle = await this.raffleRepo.findById(raffleId)
    if (!raffle) throw AppException.notFound('entities.raffle', raffleId)

    const [tickets, rounds] = await Promise.all([
      this.raffleRepo.listFrozenTickets(raffleId),
      this.raffleRepo.listRounds(raffleId, 'live'),
    ])
    const prizeById = new Map(raffle.prizes.map((p) => [p.id, p]))

    // Chosen events by name; with all events, those that put tickets on the frozen list.
    const eventNames = raffle.allEvents
      ? [...new Set(tickets.map((t) => t.eventName))]
      : (await this.ordersReader.findEventsByIds(raffle.eventIds)).map((e) => e.name)

    // Same rank as `prizeHolding`: place by seq among the prize's non-voided alternates.
    const alternateRank = new Map<string, number>()
    for (const prize of raffle.prizes) {
      rounds
        .filter((r) => r.prizeId === prize.id && r.kind === 'alternate' && r.voidedAt === null)
        .forEach((r, index) => {
          alternateRank.set(r.id, index + 1)
        })
    }
    // Final holders: the winner, or the alternate the prize passed to.
    const winners = raffle.prizes.flatMap((prize) => {
      const { holder } = prizeHolding(rounds, prize.id)
      if (!holder) return []
      return [
        {
          prizePosition: prize.position,
          prizeName: prize.name,
          ticketNumber: holder.ticketNumber,
          firstName: holder.firstName,
          lastName: holder.lastName,
          place: holder.place,
          photoFilename: holder.photoFilename,
          isAlternate: holder.kind === 'alternate',
        },
      ]
    })

    return {
      raffle: {
        id: raffle.id,
        name: raffle.name,
        scheduledAt: raffle.scheduledAt,
        frozenAt: raffle.frozenAt,
        closedAt: raffle.closedAt,
        paidFrom: raffle.paidFrom,
        paidTo: raffle.paidTo,
        allEvents: raffle.allEvents,
        eventNames,
        includeGifted: raffle.includeGifted,
        ticketMode: raffle.ticketMode,
        response: toResponseRulesProjection(raffle.response),
      },
      tickets: tickets.map((t) => ({
        number: t.number,
        firstName: t.firstName,
        lastName: t.lastName,
        place: t.place,
        eventName: t.eventName,
        effectiveAt: t.effectiveAt,
        gifted: t.isGifted,
      })),
      rounds: rounds.map((r) => {
        const prize = r.prizeId ? prizeById.get(r.prizeId) : undefined
        return {
          seq: r.seq,
          createdAt: r.createdAt,
          kind: r.kind,
          prizePosition: prize?.position ?? null,
          prizeName: prize?.name ?? null,
          ticketNumber: r.ticketNumber,
          firstName: r.firstName,
          lastName: r.lastName,
          place: r.place,
          photoFilename: r.photoFilename,
          voidedAt: r.voidedAt,
          voidReason: r.voidReason,
          voidNote: r.voidNote,
          alternateRank: alternateRank.get(r.id) ?? null,
          respondedAt: r.respondedAt,
          releasedAt: r.releasedAt,
          releaseReason: r.releaseReason,
        }
      }),
      winners,
    }
  }
}
