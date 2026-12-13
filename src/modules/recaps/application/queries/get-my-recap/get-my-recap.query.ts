export class GetMyRecapQuery {
  constructor(
    public readonly userId: string,
    public readonly email: string,
    public readonly year: number,
  ) {}
}
