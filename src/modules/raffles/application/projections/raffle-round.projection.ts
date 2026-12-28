import { ApiProperty } from '@nestjs/swagger'
import type { RoundRow } from '../../domain/ports/raffle-repository.port'
import type {
  LiveStage,
  ReleaseReason,
  RoundKind,
  RoundMode,
  VoidReason,
} from '../../domain/raffle-state'

export const ROUND_KIND_ENUM = ['elimination', 'prize', 'alternate']

export class LiveStageProjection implements LiveStage {
  @ApiProperty({ enum: ['rehearsal', 'live'] }) mode: RoundMode
  @ApiProperty({ nullable: true, type: String }) prizeId: string | null
  @ApiProperty({ enum: ROUND_KIND_ENUM }) kind: RoundKind
  @ApiProperty() showWinners: boolean
  @ApiProperty({ nullable: true, type: String, description: 'Round shown on screen until Seguir' })
  resultRoundId: string | null
}

export class RaffleRoundProjection {
  @ApiProperty() id: string
  @ApiProperty({ enum: ['rehearsal', 'live'] }) mode: RoundMode
  @ApiProperty() seq: number
  @ApiProperty({ enum: ROUND_KIND_ENUM }) kind: RoundKind
  @ApiProperty({ nullable: true, type: String }) prizeId: string | null
  @ApiProperty() ticketNumber: number
  @ApiProperty() firstName: string
  @ApiProperty() lastName: string
  @ApiProperty({ nullable: true, type: String }) place: string | null
  @ApiProperty() eventName: string
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Watermarked photo picked in the spin among those of the ticket',
  })
  photoUrl: string | null
  @ApiProperty() createdAt: Date
  @ApiProperty({ nullable: true, type: Date }) voidedAt: Date | null
  @ApiProperty({ nullable: true, enum: ['accidental', 'not_eligible', 'other'] })
  voidReason: VoidReason | null
  @ApiProperty({ nullable: true, type: String }) voidNote: string | null
  @ApiProperty({
    nullable: true,
    type: Date,
    description: 'Until when the holder may reply (alternates: once promoted)',
  })
  deadlineAt: Date | null
  @ApiProperty({ nullable: true, type: Date }) respondedAt: Date | null
  @ApiProperty({ nullable: true, type: Date, description: 'The holder did not reply' })
  releasedAt: Date | null
  @ApiProperty({ nullable: true, enum: ['no_response'] }) releaseReason: ReleaseReason | null
}

/** Never carries the order or user ids: the live screen is public. */
export function toRoundProjection(row: RoundRow): RaffleRoundProjection {
  return {
    id: row.id,
    mode: row.mode,
    seq: row.seq,
    kind: row.kind,
    prizeId: row.prizeId,
    ticketNumber: row.ticketNumber,
    firstName: row.firstName,
    lastName: row.lastName,
    place: row.place,
    eventName: row.eventName,
    photoUrl: row.photoUrl,
    createdAt: row.createdAt,
    voidedAt: row.voidedAt,
    voidReason: row.voidReason,
    voidNote: row.voidNote,
    deadlineAt: row.deadlineAt,
    respondedAt: row.respondedAt,
    releasedAt: row.releasedAt,
    releaseReason: row.releaseReason,
  }
}

export class SpinResultProjection {
  @ApiProperty({ type: RaffleRoundProjection }) round: RaffleRoundProjection
  @ApiProperty({ type: LiveStageProjection }) stage: LiveStageProjection
  @ApiProperty({ description: 'Tickets left on the wheel after this round' }) poolCount: number
  @ApiProperty({ description: 'Base list size at spin time (after freezing, if this spin froze)' })
  ticketCount: number
}

export class VoidRoundResultProjection {
  @ApiProperty({ type: RaffleRoundProjection }) round: RaffleRoundProjection
  @ApiProperty({ type: LiveStageProjection }) stage: LiveStageProjection
}

export class RespondRoundResultProjection {
  @ApiProperty({ type: RaffleRoundProjection }) round: RaffleRoundProjection
}

export class ReleaseRoundResultProjection {
  @ApiProperty({ type: RaffleRoundProjection }) round: RaffleRoundProjection
  @ApiProperty({ type: LiveStageProjection }) stage: LiveStageProjection
  @ApiProperty({
    nullable: true,
    type: RaffleRoundProjection,
    description: 'The alternate that now holds the prize (after_live)',
  })
  promoted: RaffleRoundProjection | null
}

export class ResetRehearsalResultProjection {
  @ApiProperty() deleted: number
  @ApiProperty({ type: LiveStageProjection }) stage: LiveStageProjection
}
