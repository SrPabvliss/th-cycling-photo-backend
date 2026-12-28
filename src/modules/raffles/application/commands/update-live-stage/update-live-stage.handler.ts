import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { assertRunnable, type LiveStage, stageOf } from '../../../domain/raffle-state'
import { UpdateLiveStageCommand } from './update-live-stage.command'

@CommandHandler(UpdateLiveStageCommand)
export class UpdateLiveStageHandler implements ICommandHandler<UpdateLiveStageCommand> {
  constructor(@Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository) {}

  async execute({ raffleId, change }: UpdateLiveStageCommand): Promise<LiveStage> {
    return this.raffleRepo.withLock(raffleId, async (tx, raffle) => {
      assertRunnable(raffle)
      if (change.prizeId !== undefined && !raffle.prizes.some((p) => p.id === change.prizeId)) {
        throw AppException.notFound('entities.raffle_prize', change.prizeId)
      }

      const current = stageOf(raffle)
      // A late «Seguir» for a round that is no longer on screen must not wipe the newer one.
      if (
        change.clearResult &&
        change.expectedResultRoundId !== undefined &&
        change.expectedResultRoundId !== current.resultRoundId
      ) {
        return current
      }
      const next: LiveStage = {
        mode: change.mode ?? current.mode,
        prizeId: change.prizeId ?? current.prizeId,
        kind: change.kind ?? current.kind,
        showWinners: change.showWinners ?? current.showWinners,
        resultRoundId: current.resultRoundId,
      }
      const modeChanged = next.mode !== current.mode
      // Going live wipes the rehearsal so the screen starts clean; going back to rehearsal
      // never touches live rounds.
      if (modeChanged && next.mode === 'live') {
        await this.raffleRepo.deleteRounds(raffleId, 'rehearsal', tx)
      }
      if (modeChanged || change.clearResult) next.resultRoundId = null

      await this.raffleRepo.saveStage(raffleId, next, tx)
      return next
    })
  }
}
