export class RespondRaffleRoundCommand {
  constructor(
    public readonly raffleId: string,
    public readonly roundId: string,
    /** Signs the status note when the live prize moves to `contacted`. */
    public readonly userId: string,
  ) {}
}
