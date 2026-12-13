export class GetMyRecapAvailabilityQuery {
  constructor(
    public readonly userId: string,
    public readonly email: string,
    public readonly year: number,
  ) {}
}
