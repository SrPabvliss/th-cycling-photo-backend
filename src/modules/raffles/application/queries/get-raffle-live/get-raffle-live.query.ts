import type { RoundMode } from '../../../domain/raffle-state'

export class GetRaffleLiveQuery {
  constructor(
    public readonly raffleId: string,
    /** Defaults to the stage mode. */
    public readonly mode?: RoundMode,
  ) {}
}
