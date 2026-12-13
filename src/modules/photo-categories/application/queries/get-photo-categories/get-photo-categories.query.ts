export class GetPhotoCategoriesQuery {
  constructor(
    public readonly eventId: string,
    public readonly userId: string | null,
  ) {}
}
