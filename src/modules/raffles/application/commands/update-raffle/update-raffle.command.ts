import type { RaffleInput } from '../../services/raffle-input.service'

export class UpdateRaffleCommand {
  constructor(
    public readonly raffleId: string,
    public readonly input: RaffleInput,
  ) {}
}
