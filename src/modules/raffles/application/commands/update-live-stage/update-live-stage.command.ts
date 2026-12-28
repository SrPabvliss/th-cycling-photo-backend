import type { RoundKind, RoundMode } from '../../../domain/raffle-state'

export interface LiveStageChange {
  mode?: RoundMode
  prizeId?: string
  kind?: RoundKind
  showWinners?: boolean
  /** «Seguir»: takes the result off the screen. */
  clearResult?: boolean
  /** With `clearResult`: clear only if this is still the result on screen. */
  expectedResultRoundId?: string
}

export class UpdateLiveStageCommand {
  constructor(
    public readonly raffleId: string,
    public readonly change: LiveStageChange,
  ) {}
}
