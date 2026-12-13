export class GetEventAssetsQuery {
  constructor(
    public readonly eventId: string,
    public readonly userId: string | null,
  ) {}
}
