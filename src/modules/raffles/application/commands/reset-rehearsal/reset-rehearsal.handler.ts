import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { assertRunnable, type LiveStage, stageOf } from '../../../domain/raffle-state'
import { ResetRehearsalCommand } from './reset-rehearsal.command'

@CommandHandler(ResetRehearsalCommand)
export class ResetRehearsalHandler implements ICommandHandler<ResetRehearsalCommand> {
  constructor(@Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository) {}

  async execute({
    raffleId,
  }: ResetRehearsalCommand): Promise<{ deleted: number; stage: LiveStage }> {
    return this.raffleRepo.withLock(raffleId, async (tx, raffle) => {
      assertRunnable(raffle)
      const deleted = await this.raffleRepo.deleteRounds(raffleId, 'rehearsal', tx)
      const current = stageOf(raffle)
      if (current.mode !== 'rehearsal') return { deleted, stage: current }
      // The rehearsal starts over: first prize, elimination, and no result on screen (it pointed
      // at a round that no longer exists).
      const stage: LiveStage = {
        ...current,
        prizeId: raffle.prizes[0]?.id ?? null,
        kind: 'elimination',
        resultRoundId: null,
      }
      await this.raffleRepo.saveStage(raffleId, stage, tx)
      return { deleted, stage }
    })
  }
}
