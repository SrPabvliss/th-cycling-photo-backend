export class GetCartRemovalNoticesQuery {
  constructor(
    public readonly userId: string | null,
    public readonly sessionId: string | null,
  ) {}
}
