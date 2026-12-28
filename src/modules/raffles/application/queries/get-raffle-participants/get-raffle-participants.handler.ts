import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import { PaginatedResult, Pagination } from '@shared/application'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { matchesParticipantSearch, summarizeParticipants } from '../../../domain/raffle-tickets'
import type { RaffleParticipantProjection } from '../../projections/raffle-participant.projection'
import { RaffleTicketsService } from '../../services/raffle-tickets.service'
import { GetRaffleParticipantsQuery } from './get-raffle-participants.query'

@QueryHandler(GetRaffleParticipantsQuery)
export class GetRaffleParticipantsHandler implements IQueryHandler<GetRaffleParticipantsQuery> {
  constructor(
    @Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository,
    private readonly raffleTickets: RaffleTicketsService,
  ) {}

  // Paged in memory: the whole list is ~1000 tickets, and search by ticket number needs the
  // grouped ranges, which only exist after numbering.
  async execute(
    query: GetRaffleParticipantsQuery,
  ): Promise<PaginatedResult<RaffleParticipantProjection>> {
    const raffle = await this.raffleRepo.findById(query.raffleId)
    if (!raffle) throw AppException.notFound('entities.raffle', query.raffleId)

    const matching = summarizeParticipants(await this.raffleTickets.baseTickets(raffle)).filter(
      (p) =>
        (!query.search || matchesParticipantSearch(p, query.search)) &&
        (query.minTickets === undefined || p.ticketCount >= query.minTickets) &&
        (query.maxTickets === undefined || p.ticketCount <= query.maxTickets),
    )

    const pagination = new Pagination(query.page, query.limit)
    const items = matching.slice(pagination.skip, pagination.skip + pagination.take).map((p) => ({
      userId: p.userId,
      firstName: p.firstName,
      lastName: p.lastName,
      place: p.place,
      email: p.email,
      phone: p.phone,
      ticketCount: p.ticketCount,
      ranges: p.ranges,
    }))
    return new PaginatedResult(items, matching.length, pagination)
  }
}
