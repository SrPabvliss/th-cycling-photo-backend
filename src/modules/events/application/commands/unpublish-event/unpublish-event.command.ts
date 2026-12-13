export class UnpublishEventCommand {
  constructor(
    public readonly id: string,
    public readonly userId: string,
  ) {}
}
