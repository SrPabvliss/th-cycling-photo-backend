import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { RANDOM_INT, type RandomInt } from '../../../domain/ports/random-int.port'
import { prizeHolding } from '../../../domain/raffle-holders'
import {
  addMinutes,
  assertRunnable,
  hasResponseDeadline,
  stageOf,
} from '../../../domain/raffle-state'
import { ticketPool } from '../../../domain/raffle-tickets'
import {
  type SpinResultProjection,
  toRoundProjection,
} from '../../projections/raffle-round.projection'
import { RaffleTicketsService } from '../../services/raffle-tickets.service'
import { SpinRaffleCommand } from './spin-raffle.command'

/**
 * Spins the wheel on the server (spec 6.4). Everything happens under the raffle row lock, so a
 * double tap or two devices spinning at once serialise: the second one finds the first result on
 * screen and is refused.
 */
@CommandHandler(SpinRaffleCommand)
export class SpinRaffleHandler implements ICommandHandler<SpinRaffleCommand> {
  constructor(
    @Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository,
    private readonly raffleTickets: RaffleTicketsService,
    @Inject(RANDOM_INT) private readonly randomInt: RandomInt,
  ) {}

  async execute(command: SpinRaffleCommand): Promise<SpinResultProjection> {
    const { raffleId, mode, kind } = command
    return this.raffleRepo.withLock(raffleId, async (tx, raffle) => {
      assertRunnable(raffle)
      const stage = stageOf(raffle)
      if (mode !== stage.mode) throw AppException.conflict('raffle.mode_mismatch')
      if (stage.resultRoundId) throw AppException.conflict('raffle.result_pending')
      if (kind === 'alternate' && raffle.response.window !== 'after_live') {
        throw AppException.conflict('raffle.no_alternates')
      }

      // The first live spin freezes the list: from here on numbers never move.
      const tickets = await this.raffleTickets.baseTickets(raffle, tx)
      if (mode === 'live' && !raffle.frozenAt) {
        if (tickets.length === 0) throw AppException.businessRule('raffle.pool_empty')
        await this.raffleRepo.insertTickets(raffleId, tickets, tx)
        await this.raffleRepo.markFrozen(raffleId, new Date(), tx)
      }

      const ownPrize = (id: string | null | undefined) =>
        id != null && raffle.prizes.some((p) => p.id === id)
      if (command.prizeId !== undefined && !ownPrize(command.prizeId)) {
        throw AppException.notFound('entities.raffle_prize', command.prizeId)
      }
      const prizeId = command.prizeId ?? (ownPrize(stage.prizeId) ? stage.prizeId : null)

      const rounds = await this.raffleRepo.listRounds(raffleId, mode, tx)
      if (kind === 'prize' && prizeId && prizeHolding(rounds, prizeId).holder) {
        throw AppException.conflict('raffle.prize_has_winner')
      }
      if (kind === 'alternate') {
        if (!prizeId) throw AppException.businessRule('raffle.prize_without_winner')
        const holding = prizeHolding(rounds, prizeId)
        // Alternates follow a winner: there must be one (or alternates already spun for it).
        if (!holding.hasPrizeWinner && holding.alternateCount === 0) {
          throw AppException.businessRule('raffle.prize_without_winner')
        }
        if (holding.alternateCount >= raffle.response.alternatesPerPrize) {
          throw AppException.conflict('raffle.alternates_full')
        }
      }

      const pool = ticketPool(tickets, rounds)
      if (pool.length === 0) throw AppException.businessRule('raffle.pool_empty')
      const number = pool[this.randomInt(pool.length)]
      const ticket = tickets.find((t) => t.number === number)
      if (!ticket) throw AppException.businessRule('raffle.pool_empty')

      // Second step, same spin: one photo among those the ticket stands for. It never changes
      // who wins between tickets; it says which photo (which rider of a group order) won.
      const photoIds = await this.raffleTickets.ticketPhotoIds(raffle, ticket, tx)
      const photoId =
        photoIds.length > 1 ? photoIds[this.randomInt(photoIds.length)] : (photoIds[0] ?? null)

      // A winner's clock starts with the spin; an alternate's only when the prize passes to it.
      const createdAt = new Date()
      const round = await this.raffleRepo.insertRound(
        {
          raffleId,
          mode,
          seq: await this.raffleRepo.nextRoundSeq(raffleId, mode, tx),
          kind,
          prizeId,
          ticketNumber: number,
          orderId: ticket.orderId,
          userId: ticket.userId,
          photoId,
          firstName: ticket.firstName,
          lastName: ticket.lastName,
          place: ticket.place,
          eventName: ticket.eventName,
          createdById: command.createdById,
          createdAt,
          deadlineAt:
            kind === 'prize' && hasResponseDeadline(raffle.response)
              ? addMinutes(createdAt, raffle.response.minutes)
              : null,
        },
        tx,
      )
      const next = { ...stage, resultRoundId: round.id }
      await this.raffleRepo.saveStage(raffleId, next, tx)

      return {
        round: toRoundProjection(round),
        stage: next,
        poolCount: pool.length - 1,
        ticketCount: tickets.length,
      }
    })
  }
}
