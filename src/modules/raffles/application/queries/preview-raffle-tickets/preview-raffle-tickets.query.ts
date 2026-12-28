import type { TicketCriteria } from '../../../domain/raffle-state'

export class PreviewRaffleTicketsQuery {
  constructor(public readonly criteria: TicketCriteria) {}
}
