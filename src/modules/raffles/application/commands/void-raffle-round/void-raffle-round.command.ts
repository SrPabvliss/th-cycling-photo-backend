import type { VoidReason } from '../../../domain/raffle-state'

export class VoidRaffleRoundCommand {
  constructor(
    public readonly raffleId: string,
    public readonly roundId: string,
    public readonly reason: VoidReason,
    public readonly note: string | null,
    /** Who voids it: signs the status note when a live prize goes back to `to_contact`. */
    public readonly userId: string,
  ) {}
}
