import type { PrizeStatus } from '../../../domain/raffle-state'

export class UpdatePrizeStatusCommand {
  constructor(
    public readonly raffleId: string,
    public readonly prizeId: string,
    public readonly status: PrizeStatus,
    public readonly userId: string,
  ) {}
}
