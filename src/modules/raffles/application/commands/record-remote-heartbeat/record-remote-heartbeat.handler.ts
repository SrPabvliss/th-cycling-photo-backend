import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { assertRunnable } from '../../../domain/raffle-state'
import { RecordRemoteHeartbeatCommand } from './record-remote-heartbeat.command'

/** Called by the remote control every 5 s. A plain update: it never needs the raffle lock. */
@CommandHandler(RecordRemoteHeartbeatCommand)
export class RecordRemoteHeartbeatHandler implements ICommandHandler<RecordRemoteHeartbeatCommand> {
  constructor(@Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository) {}

  async execute({ raffleId }: RecordRemoteHeartbeatCommand): Promise<{ seenAt: Date }> {
    const raffle = await this.raffleRepo.findById(raffleId)
    if (!raffle) throw AppException.notFound('entities.raffle', raffleId)
    assertRunnable(raffle)
    const seenAt = new Date()
    await this.raffleRepo.touchRemote(raffleId, seenAt)
    return { seenAt }
  }
}
