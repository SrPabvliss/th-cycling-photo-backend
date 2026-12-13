export class PublishEventCommand {
  constructor(
    public readonly id: string,
    public readonly userId: string,
  ) {}
}
