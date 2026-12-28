import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { deriveRaffleStatus, REMOTE_TIMEOUT_MS, stageOf } from '../../../domain/raffle-state'
import { ticketPool } from '../../../domain/raffle-tickets'
import {
  type RaffleLiveProjection,
  toPrizeHoldingProjection,
} from '../../projections/raffle-live.projection'
import { toRoundProjection } from '../../projections/raffle-round.projection'
import { toResponseRulesProjection } from '../../projections/response-rules.projection'
import { RafflePrizePhotoUrls } from '../../services/raffle-prize-photo-urls.service'
import { RaffleTicketsService } from '../../services/raffle-tickets.service'
import { GetRaffleLiveQuery } from './get-raffle-live.query'

@QueryHandler(GetRaffleLiveQuery)
export class GetRaffleLiveHandler implements IQueryHandler<GetRaffleLiveQuery> {
  constructor(
    @Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository,
    private readonly raffleTickets: RaffleTicketsService,
    private readonly prizePhotos: RafflePrizePhotoUrls,
  ) {}

  async execute(query: GetRaffleLiveQuery): Promise<RaffleLiveProjection> {
    const raffle = await this.raffleRepo.findById(query.raffleId)
    if (!raffle) throw AppException.notFound('entities.raffle', query.raffleId)

    const stage = stageOf(raffle)
    const mode = query.mode ?? stage.mode
    const now = new Date()
    const [tickets, rounds, prizes] = await Promise.all([
      this.raffleTickets.baseTickets(raffle),
      this.raffleRepo.listRounds(raffle.id, mode),
      this.prizePhotos.resolve(raffle.prizes, now),
    ])
    const pool = ticketPool(tickets, rounds)
    const onWheel = new Set(pool)

    return {
      id: raffle.id,
      name: raffle.name,
      status: deriveRaffleStatus(raffle),
      frozen: raffle.frozenAt !== null,
      closed: raffle.closedAt !== null,
      mode,
      stage,
      response: toResponseRulesProjection(raffle.response),
      prizes: prizes.map((p) => ({
        id: p.id,
        position: p.position,
        name: p.name,
        photoUrl: p.photoUrl,
        ...toPrizeHoldingProjection(rounds, p.id),
      })),
      ticketCount: tickets.length,
      pool,
      poolPeople: new Set(tickets.filter((t) => onWheel.has(t.number)).map((t) => t.userId)).size,
      rounds: rounds.map(toRoundProjection),
      remoteConnected:
        raffle.remoteSeenAt !== null &&
        now.getTime() - raffle.remoteSeenAt.getTime() < REMOTE_TIMEOUT_MS,
      serverTime: now,
    }
  }
}
