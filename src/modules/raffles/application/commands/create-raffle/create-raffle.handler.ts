import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import {
  type IRaffleRepository,
  RAFFLE_REPOSITORY,
} from '../../../domain/ports/raffle-repository.port'
import { RaffleInputService } from '../../services/raffle-input.service'
import { CreateRaffleCommand } from './create-raffle.command'

@CommandHandler(CreateRaffleCommand)
export class CreateRaffleHandler implements ICommandHandler<CreateRaffleCommand> {
  constructor(
    @Inject(RAFFLE_REPOSITORY) private readonly raffleRepo: IRaffleRepository,
    private readonly raffleInput: RaffleInputService,
  ) {}

  async execute(command: CreateRaffleCommand): Promise<{ id: string }> {
    const data = await this.raffleInput.toSaveData(command.input)
    // A new raffle has no prizes to keep: ids are only checked (no duplicates), then dropped.
    const prizes = data.prizes.map(({ id: _id, ...prize }) => prize)
    const id = await this.raffleRepo.create({ ...data, prizes }, command.createdById)
    return { id }
  }
}
