import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { assertRunnable, stageOf } from '../../../domain/raffle-state'
import { CloseRaffleCommand } from './close-raffle.command'

/** No way back: wipes the rehearsal and blocks the wheel. Prize follow-up stays open. */
@CommandHandler(CloseRaffleCommand)
export class CloseRaffleHandler implements ICommandHandler<CloseRaffleCommand> {
  constructor(@Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository) {}

  async execute({ raffleId }: CloseRaffleCommand): Promise<{ closedAt: Date }> {
    return this.raffleRepo.withLock(raffleId, async (tx, raffle) => {
      assertRunnable(raffle)
      const closedAt = new Date()
      await this.raffleRepo.deleteRounds(raffleId, 'rehearsal', tx)
      await this.raffleRepo.markClosed(raffleId, closedAt, tx)
      await this.raffleRepo.saveStage(raffleId, { ...stageOf(raffle), resultRoundId: null }, tx)
      return { closedAt }
    })
  }
}
