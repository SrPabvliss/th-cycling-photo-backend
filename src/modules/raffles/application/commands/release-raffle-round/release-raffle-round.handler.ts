import type { Prisma } from '@generated/prisma/client'
import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
  type RafflePrizeRow,
  type RoundRow,
} from '../../../domain/ports/raffle-repository.port'
import { prizeHolding } from '../../../domain/raffle-holders'
import {
  addMinutes,
  assertRunnable,
  hasResponseDeadline,
  type LiveStage,
  stageOf,
} from '../../../domain/raffle-state'
import {
  type ReleaseRoundResultProjection,
  toRoundProjection,
} from '../../projections/raffle-round.projection'
import { ReleaseRaffleRoundCommand } from './release-raffle-round.command'

/**
 * The holder did not reply and the operator lets the prize go on (addendum 23-dic). The released
 * person leaves the wheel with all their tickets.
 * - `during_live`: only once the deadline passed and while the raffle is open; the stage moves to
 *   that prize so the next spin draws it again.
 * - `after_live`: once the deadline passed or the prize is `undeliverable`, also after closing; the
 *   prize passes to the next waiting alternate, whose clock starts now.
 */
@CommandHandler(ReleaseRaffleRoundCommand)
export class ReleaseRaffleRoundHandler implements ICommandHandler<ReleaseRaffleRoundCommand> {
  constructor(@Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository) {}

  async execute(command: ReleaseRaffleRoundCommand): Promise<ReleaseRoundResultProjection> {
    const { raffleId, roundId } = command
    return this.raffleRepo.withLock(raffleId, async (tx, raffle) => {
      const round = await this.raffleRepo.findRound(raffleId, roundId, tx)
      if (!round) throw AppException.notFound('entities.raffle_round', roundId)
      const rounds = await this.raffleRepo.listRounds(raffleId, round.mode, tx)
      const prizeId = round.prizeId
      const holding = prizeId ? prizeHolding(rounds, prizeId) : null
      if (!prizeId || holding?.holder?.id !== round.id) {
        throw AppException.conflict('raffle.not_holder')
      }
      if (round.respondedAt) throw AppException.conflict('raffle.already_responded')
      // «No hacer nada»: the prize stays with its winner; the organiser decides outside the raffle.
      if (!hasResponseDeadline(raffle.response)) {
        throw AppException.conflict('raffle.no_response_deadline')
      }

      const now = new Date()
      const timeIsUp = round.deadlineAt === null || round.deadlineAt.getTime() <= now.getTime()
      const prize = raffle.prizes.find((p) => p.id === prizeId)
      const duringLive = raffle.response.window === 'during_live'
      if (duringLive) assertRunnable(raffle)
      const undeliverable = round.mode === 'live' && prize?.status === 'undeliverable'
      if (!timeIsUp && (duringLive || !undeliverable)) {
        throw AppException.conflict('raffle.response_time_running')
      }

      const released = await this.raffleRepo.releaseRound(roundId, 'no_response', now, tx)
      const next = duringLive ? undefined : holding?.waiting[0]
      const promoted = next
        ? await this.raffleRepo.setRoundDeadline(
            next.round.id,
            addMinutes(now, raffle.response.minutes),
            tx,
          )
        : null

      if (round.mode === 'live' && prize) {
        await this.followUp(tx, {
          userId: command.userId,
          prize,
          released,
          nextRank: next?.rank ?? null,
          withNote: !duringLive,
          now,
        })
      }

      const current = stageOf(raffle)
      let stage: LiveStage = current
      if (duringLive && current.mode === round.mode) {
        // On air the prize is drawn again right away.
        stage = { ...current, prizeId, kind: 'prize', resultRoundId: null }
      } else if (current.resultRoundId === roundId) {
        stage = { ...current, resultRoundId: null }
      }
      if (stage !== current) await this.raffleRepo.saveStage(raffleId, stage, tx)

      return {
        round: toRoundProjection(released),
        stage,
        promoted: promoted ? toRoundProjection(promoted) : null,
      }
    })
  }

  /** The prize starts over from `to_contact`; after the live a note tells who it passed to. */
  private async followUp(
    tx: Prisma.TransactionClient,
    f: {
      userId: string
      prize: RafflePrizeRow
      released: RoundRow
      nextRank: number | null
      withNote: boolean
      now: Date
    },
  ): Promise<void> {
    if (f.prize.status !== 'to_contact') {
      await this.raffleRepo.setPrizeStatus(f.prize.id, 'to_contact', tx)
      await this.raffleRepo.insertNote(
        {
          prizeId: f.prize.id,
          text: 'to_contact',
          isStatusChange: true,
          createdById: f.userId,
          createdAt: f.now,
        },
        tx,
      )
    }
    if (!f.withNote) return
    const who = `${f.released.firstName} ${f.released.lastName}`
    const text =
      f.nextRank === null
        ? `${who} no respondió · no quedan suplentes`
        : `${who} no respondió · pasa al suplente ${f.nextRank}`
    // One millisecond later so it reads after the status note of the same change.
    await this.raffleRepo.insertNote(
      {
        prizeId: f.prize.id,
        text,
        isStatusChange: false,
        createdById: f.userId,
        createdAt: new Date(f.now.getTime() + 1),
      },
      tx,
    )
  }
}
