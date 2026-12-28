export class GetRaffleParticipantsQuery {
  constructor(
    public readonly raffleId: string,
    public readonly page: number,
    public readonly limit: number,
    public readonly search?: string,
    public readonly minTickets?: number,
    public readonly maxTickets?: number,
  ) {}
}
