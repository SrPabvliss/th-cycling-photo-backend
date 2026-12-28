import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { DeleteRaffleCommand } from './delete-raffle.command'

@CommandHandler(DeleteRaffleCommand)
export class DeleteRaffleHandler implements ICommandHandler<DeleteRaffleCommand> {
  constructor(@Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository) {}

  // Only a frozen raffle is kept: it has a live record. A closed one that never froze can go.
  async execute({ raffleId }: DeleteRaffleCommand): Promise<{ id: string }> {
    await this.raffleRepo.withLock(raffleId, async (tx, raffle) => {
      if (raffle.frozenAt) throw AppException.conflict('raffle.frozen')
      await this.raffleRepo.delete(raffleId, tx)
    })
    return { id: raffleId }
  }
}
