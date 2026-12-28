export class ReleaseRaffleRoundCommand {
  constructor(
    public readonly raffleId: string,
    public readonly roundId: string,
    /** Signs the follow-up notes of the live prize. */
    public readonly userId: string,
  ) {}
}
