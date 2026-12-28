import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { prizeHolding } from '../../../domain/raffle-holders'
import {
  type RespondRoundResultProjection,
  toRoundProjection,
} from '../../projections/raffle-round.projection'
import { RespondRaffleRoundCommand } from './respond-raffle-round.command'

/**
 * The holder replied («Respondió»), before or after the deadline, also after closing: the clock
 * never acts alone. A live prize still `to_contact` moves to `contacted` with a status note.
 */
@CommandHandler(RespondRaffleRoundCommand)
export class RespondRaffleRoundHandler implements ICommandHandler<RespondRaffleRoundCommand> {
  constructor(@Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository) {}

  async execute(command: RespondRaffleRoundCommand): Promise<RespondRoundResultProjection> {
    const { raffleId, roundId } = command
    return this.raffleRepo.withLock(raffleId, async (tx, raffle) => {
      const round = await this.raffleRepo.findRound(raffleId, roundId, tx)
      if (!round) throw AppException.notFound('entities.raffle_round', roundId)
      const rounds = await this.raffleRepo.listRounds(raffleId, round.mode, tx)
      if (!round.prizeId || prizeHolding(rounds, round.prizeId).holder?.id !== round.id) {
        throw AppException.conflict('raffle.not_holder')
      }
      if (round.respondedAt) throw AppException.conflict('raffle.already_responded')

      const responded = await this.raffleRepo.respondRound(roundId, new Date(), tx)
      // Follow-up (status and notes) belongs to live prizes only.
      const prize = raffle.prizes.find((p) => p.id === round.prizeId)
      if (round.mode === 'live' && prize?.status === 'to_contact') {
        await this.raffleRepo.setPrizeStatus(prize.id, 'contacted', tx)
        await this.raffleRepo.insertNote(
          {
            prizeId: prize.id,
            text: 'contacted',
            isStatusChange: true,
            createdById: command.userId,
          },
          tx,
        )
      }
      return { round: toRoundProjection(responded) }
    })
  }
}
