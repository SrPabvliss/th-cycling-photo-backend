import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { prizeHolding } from '../../../domain/raffle-holders'
import { addMinutes, assertRunnable, stageOf } from '../../../domain/raffle-state'
import {
  toRoundProjection,
  type VoidRoundResultProjection,
} from '../../projections/raffle-round.projection'
import { VoidRaffleRoundCommand } from './void-raffle-round.command'

/**
 * The ticket goes back on the wheel; the round stays in the history as voided. Voiding the live
 * holder of a prize (winner or promoted alternate) also resets its follow-up to `to_contact`
 * (with a status note). A promoted alternate voided passes the prize to the next waiting
 * alternate, as a release would. A released holder stays as it is: the prize already moved on.
 */
@CommandHandler(VoidRaffleRoundCommand)
export class VoidRaffleRoundHandler implements ICommandHandler<VoidRaffleRoundCommand> {
  constructor(@Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository) {}

  async execute(command: VoidRaffleRoundCommand): Promise<VoidRoundResultProjection> {
    const { raffleId, roundId } = command
    return this.raffleRepo.withLock(raffleId, async (tx, raffle) => {
      assertRunnable(raffle)
      const round = await this.raffleRepo.findRound(raffleId, roundId, tx)
      if (!round) throw AppException.notFound('entities.raffle_round', roundId)
      if (round.voidedAt) throw AppException.conflict('raffle.round_already_voided')
      if (round.releasedAt) throw AppException.conflict('raffle.round_released')
      const holding = round.prizeId
        ? prizeHolding(await this.raffleRepo.listRounds(raffleId, round.mode, tx), round.prizeId)
        : null
      const wasHolder = holding?.holder?.id === round.id

      const now = new Date()
      const voided = await this.raffleRepo.voidRound(
        roundId,
        command.reason,
        command.note || null,
        now,
        tx,
      )
      // The prize had already passed to this alternate: it goes on to the next one waiting.
      const next = holding?.waiting[0]
      if (wasHolder && round.kind === 'alternate' && next) {
        await this.raffleRepo.setRoundDeadline(
          next.round.id,
          addMinutes(now, raffle.response.minutes),
          tx,
        )
      }
      // A live holder voided frees the prize: its follow-up starts over from `to_contact`.
      if (voided.mode === 'live' && wasHolder && voided.prizeId) {
        const prize = raffle.prizes.find((p) => p.id === voided.prizeId)
        if (prize && prize.status !== 'to_contact') {
          await this.raffleRepo.setPrizeStatus(prize.id, 'to_contact', tx)
          await this.raffleRepo.insertNote(
            {
              prizeId: prize.id,
              text: 'to_contact',
              isStatusChange: true,
              createdById: command.userId,
            },
            tx,
          )
        }
      }

      let stage = stageOf(raffle)
      if (stage.resultRoundId === roundId) {
        stage = { ...stage, resultRoundId: null }
        await this.raffleRepo.saveStage(raffleId, stage, tx)
      }
      return { round: toRoundProjection(voided), stage }
    })
  }
}
