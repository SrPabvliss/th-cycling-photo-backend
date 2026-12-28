import type { RoundKind, RoundMode } from '../../../domain/raffle-state'

export class SpinRaffleCommand {
  constructor(
    public readonly raffleId: string,
    public readonly mode: RoundMode,
    public readonly kind: RoundKind,
    public readonly prizeId: string | undefined,
    public readonly createdById: string,
  ) {}
}
