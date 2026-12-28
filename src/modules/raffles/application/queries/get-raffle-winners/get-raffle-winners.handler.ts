import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { toPrizeHoldingProjection } from '../../projections/raffle-live.projection'
import {
  type RaffleWinnerProjection,
  toNoteProjection,
} from '../../projections/raffle-winner.projection'
import { toResponseRulesProjection } from '../../projections/response-rules.projection'
import { RafflePrizePhotoUrls } from '../../services/raffle-prize-photo-urls.service'
import { GetRaffleWinnersQuery } from './get-raffle-winners.query'

/** One row per prize, position ascending, with the live holder and its contact. Alternates and
 * released holders carry no contact: only the holder is the one to reach. */
@QueryHandler(GetRaffleWinnersQuery)
export class GetRaffleWinnersHandler implements IQueryHandler<GetRaffleWinnersQuery> {
  constructor(
    @Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository,
    private readonly prizePhotos: RafflePrizePhotoUrls,
  ) {}

  async execute({ raffleId }: GetRaffleWinnersQuery): Promise<RaffleWinnerProjection[]> {
    const raffle = await this.raffleRepo.findById(raffleId)
    if (!raffle) throw AppException.notFound('entities.raffle', raffleId)

    const rounds = await this.raffleRepo.listRounds(raffleId, 'live')
    const [winners, notes, prizes] = await Promise.all([
      this.raffleRepo.findWinnerRows(raffleId, rounds),
      this.raffleRepo.listNotes(raffle.prizes.map((p) => p.id)),
      this.prizePhotos.resolve(raffle.prizes),
    ])
    const response = toResponseRulesProjection(raffle.response)

    return prizes.map((p) => {
      const win = winners.find((w) => w.prizeId === p.id)
      const { alternates, released } = toPrizeHoldingProjection(rounds, p.id)
      return {
        prize: {
          id: p.id,
          position: p.position,
          name: p.name,
          photoUrl: p.photoUrl,
          status: p.status,
        },
        winner: win
          ? {
              roundId: win.roundId,
              roundSeq: win.roundSeq,
              wonAt: win.wonAt,
              ticketNumber: win.ticketNumber,
              firstName: win.firstName,
              lastName: win.lastName,
              place: win.place,
              eventName: win.eventName,
              email: win.email,
              phone: win.phone,
              bibNumber: win.bibNumber,
              photoUrl: win.photoUrl,
              photoFilename: win.photoFilename,
              paidAt: win.paidAt,
              ticketNumbers: win.ticketNumbers,
              deadlineAt: win.deadlineAt,
              respondedAt: win.respondedAt,
              isAlternate: win.isAlternate,
              alternateRank: win.alternateRank,
            }
          : null,
        alternates,
        released,
        response,
        notes: notes.filter((n) => n.prizeId === p.id).map(toNoteProjection),
      }
    })
  }
}
