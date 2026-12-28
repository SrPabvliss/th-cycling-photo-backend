import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import type { RafflePrizeStatusProjection } from '../../projections/raffle-winner.projection'
import { UpdatePrizeStatusCommand } from './update-prize-status.command'

/**
 * Follow-up stays open after closing (spec 6.4b), so this never checks the raffle state. Each real
 * change leaves a status note holding the new value; the same status again changes nothing.
 */
@CommandHandler(UpdatePrizeStatusCommand)
export class UpdatePrizeStatusHandler implements ICommandHandler<UpdatePrizeStatusCommand> {
  constructor(@Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository) {}

  async execute(command: UpdatePrizeStatusCommand): Promise<RafflePrizeStatusProjection> {
    const { raffleId, prizeId, status } = command
    return this.raffleRepo.withLock(raffleId, async (tx, raffle) => {
      const prize = raffle.prizes.find((p) => p.id === prizeId)
      if (!prize) throw AppException.notFound('entities.raffle_prize', prizeId)
      const won = await this.raffleRepo.findPrizeIdsWithWinner(raffleId, 'live', tx)
      if (!won.includes(prizeId)) throw AppException.businessRule('raffle.prize_without_winner')

      if (prize.status !== status) {
        await this.raffleRepo.setPrizeStatus(prizeId, status, tx)
        await this.raffleRepo.insertNote(
          { prizeId, text: status, isStatusChange: true, createdById: command.userId },
          tx,
        )
      }
      return { id: prizeId, status }
    })
  }
}
