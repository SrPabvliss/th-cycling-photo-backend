export class AddPrizeNoteCommand {
  constructor(
    public readonly raffleId: string,
    public readonly prizeId: string,
    public readonly text: string,
    public readonly userId: string,
  ) {}
}
