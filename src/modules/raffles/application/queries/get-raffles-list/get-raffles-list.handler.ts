import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { deriveRaffleStatus } from '../../../domain/raffle-state'
import type { RaffleListItemProjection } from '../../projections/raffle-list-item.projection'
import { RaffleTicketsService } from '../../services/raffle-tickets.service'
import { GetRafflesListQuery } from './get-raffles-list.query'

@QueryHandler(GetRafflesListQuery)
export class GetRafflesListHandler implements IQueryHandler<GetRafflesListQuery> {
  constructor(
    @Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository,
    private readonly raffleTickets: RaffleTicketsService,
  ) {}

  async execute(_query: GetRafflesListQuery): Promise<RaffleListItemProjection[]> {
    const raffles = await this.raffleRepo.listAll()
    return Promise.all(
      raffles.map(async (raffle) => {
        const tickets = await this.raffleTickets.baseTickets(raffle)
        return {
          id: raffle.id,
          name: raffle.name,
          scheduledAt: raffle.scheduledAt,
          paidFrom: raffle.paidFrom,
          paidTo: raffle.paidTo,
          status: deriveRaffleStatus(raffle),
          people: new Set(tickets.map((t) => t.userId)).size,
          tickets: tickets.length,
          prizes: raffle.prizes.length,
        }
      }),
    )
  }
}
