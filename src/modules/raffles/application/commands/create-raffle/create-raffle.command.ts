import type { RaffleInput } from '../../services/raffle-input.service'

export class CreateRaffleCommand {
  constructor(
    public readonly input: RaffleInput,
    public readonly createdById: string,
  ) {}
}
