import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { AppException } from '@shared/domain'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { assertEditable } from '../../../domain/raffle-state'
import { RaffleInputService } from '../../services/raffle-input.service'
import { UpdateRaffleCommand } from './update-raffle.command'

@CommandHandler(UpdateRaffleCommand)
export class UpdateRaffleHandler implements ICommandHandler<UpdateRaffleCommand> {
  constructor(
    @Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository,
    private readonly raffleInput: RaffleInputService,
  ) {}

  // Under the raffle lock so an edit can never interleave with the first live spin freezing it.
  async execute({ raffleId, input }: UpdateRaffleCommand): Promise<{ id: string }> {
    const stored = await this.raffleRepo.findById(raffleId)
    if (!stored) throw AppException.notFound('entities.raffle', raffleId)
    // Response fields left out of the body keep what the raffle has.
    const data = await this.raffleInput.toSaveData(input, stored.response)
    await this.raffleRepo.withLock(raffleId, async (tx, raffle) => {
      assertEditable(raffle)
      const own = new Set(raffle.prizes.map((p) => p.id))
      const foreign = data.prizes.find((p) => p.id && !own.has(p.id))
      if (foreign?.id) throw AppException.notFound('entities.raffle_prize', foreign.id)
      await this.raffleRepo.replace(raffleId, data, tx)
    })
    return { id: raffleId }
  }
}
