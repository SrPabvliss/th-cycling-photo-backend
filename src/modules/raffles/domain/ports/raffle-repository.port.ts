import type { Prisma } from '@generated/prisma/client'
import type {
  LiveStage,
  PrizeStatus,
  ReleaseReason,
  ResponseRules,
  RoundKind,
  RoundMode,
  VoidReason,
} from '../raffle-state'
import type { ComputedTicket, TicketMode } from '../raffle-tickets'

export const RAFFLE_REPOSITORY = Symbol('RAFFLE_REPOSITORY')

export interface RafflePrizeRow {
  id: string
  position: number
  name: string
  /** Private bucket key; sign it on read (see `RafflePrizePhotoUrls`). */
  photoKey: string | null
  status: PrizeStatus
}

export interface RaffleRow {
  id: string
  name: string
  scheduledAt: Date
  /** `YYYY-MM-DD` */
  paidFrom: string
  paidTo: string
  allEvents: boolean
  eventIds: string[]
  includeGifted: boolean
  ticketMode: TicketMode
  response: ResponseRules
  liveStage: LiveStage | null
  remoteSeenAt: Date | null
  frozenAt: Date | null
  closedAt: Date | null
  /** Position ascending. */
  prizes: RafflePrizeRow[]
}

export interface SaveRafflePrize {
  /** Kept prize; absent for a new one. */
  id?: string
  name: string
  /** `undefined` keeps the stored photo of a kept prize, `null` removes it. */
  photoKey?: string | null
}

export interface SaveRaffleData {
  name: string
  scheduledAt: Date
  paidFrom: string
  paidTo: string
  allEvents: boolean
  eventIds: string[]
  includeGifted: boolean
  ticketMode: TicketMode
  response: ResponseRules
  prizes: SaveRafflePrize[]
}

export interface RaffleRoundCounts {
  live: number
  liveVoided: number
  rehearsal: number
}

export interface RoundRow {
  id: string
  mode: RoundMode
  seq: number
  kind: RoundKind
  prizeId: string | null
  ticketNumber: number
  orderId: string
  userId: string
  /** Public (watermarked) address of the photo picked in the spin among those of the ticket. */
  photoUrl: string | null
  /** File name of that photo, as the record cites it. */
  photoFilename: string | null
  firstName: string
  lastName: string
  place: string | null
  eventName: string
  createdAt: Date
  voidedAt: Date | null
  voidReason: VoidReason | null
  voidNote: string | null
  /** Prize round: set when spun. Alternate round: set when it becomes the holder. */
  deadlineAt: Date | null
  respondedAt: Date | null
  releasedAt: Date | null
  releaseReason: ReleaseReason | null
}

export interface NewRound {
  raffleId: string
  mode: RoundMode
  seq: number
  kind: RoundKind
  prizeId: string | null
  ticketNumber: number
  orderId: string
  userId: string
  photoId: string | null
  firstName: string
  lastName: string
  place: string | null
  eventName: string
  createdById: string
  createdAt: Date
  deadlineAt: Date | null
}

/** The live holder of a prize joined to its frozen ticket and its order. */
export interface WinnerRow {
  prizeId: string
  roundId: string
  roundSeq: number
  wonAt: Date
  ticketNumber: number
  firstName: string
  lastName: string
  place: string | null
  eventName: string
  email: string | null
  phone: string | null
  bibNumber: string | null
  /** The photo that won, picked in the spin among those of the ticket. */
  photoUrl: string | null
  photoFilename: string | null
  paidAt: Date
  /** Every number of the winner in the frozen list, ascending. */
  ticketNumbers: number[]
  deadlineAt: Date | null
  respondedAt: Date | null
  isAlternate: boolean
  alternateRank: number | null
}

export interface PrizeNoteRow {
  id: string
  prizeId: string
  text: string
  isStatusChange: boolean
  createdAt: Date
  authorName: string
}

export interface IRaffleRepository {
  findById(id: string, tx?: Prisma.TransactionClient): Promise<RaffleRow | null>
  /** `scheduledAt` descending. */
  listAll(): Promise<RaffleRow[]>
  create(data: SaveRaffleData, createdById: string): Promise<string>
  /** Full replace of data, events and prizes (kept prizes keep their id); also deletes rehearsal rounds and resets the stage. */
  replace(id: string, data: SaveRaffleData, tx?: Prisma.TransactionClient): Promise<void>
  delete(id: string, tx?: Prisma.TransactionClient): Promise<void>
  /** Runs `work` in one transaction holding `SELECT … FOR UPDATE` on the raffle row. */
  withLock<T>(
    id: string,
    work: (tx: Prisma.TransactionClient, raffle: RaffleRow) => Promise<T>,
  ): Promise<T>
  /** The frozen ticket list, number ascending (empty when never frozen). */
  listFrozenTickets(raffleId: string, tx?: Prisma.TransactionClient): Promise<ComputedTicket[]>
  countRounds(raffleId: string): Promise<RaffleRoundCounts>
  /** Prizes with a holder in `mode` (see `prizeHolding`). */
  findPrizeIdsWithWinner(
    raffleId: string,
    mode: RoundMode,
    tx?: Prisma.TransactionClient,
  ): Promise<string[]>

  /** Rounds of `mode`, `seq` ascending, voided included. */
  listRounds(raffleId: string, mode: RoundMode, tx?: Prisma.TransactionClient): Promise<RoundRow[]>
  deleteRounds(raffleId: string, mode: 'rehearsal', tx: Prisma.TransactionClient): Promise<number>
  saveStage(raffleId: string, stage: LiveStage, tx: Prisma.TransactionClient): Promise<void>
  insertTickets(
    raffleId: string,
    tickets: ComputedTicket[],
    tx: Prisma.TransactionClient,
  ): Promise<void>
  markFrozen(raffleId: string, at: Date, tx: Prisma.TransactionClient): Promise<void>
  nextRoundSeq(raffleId: string, mode: RoundMode, tx: Prisma.TransactionClient): Promise<number>
  insertRound(data: NewRound, tx: Prisma.TransactionClient): Promise<RoundRow>
  findRound(
    raffleId: string,
    roundId: string,
    tx: Prisma.TransactionClient,
  ): Promise<RoundRow | null>
  voidRound(
    roundId: string,
    reason: VoidReason,
    note: string | null,
    at: Date,
    tx: Prisma.TransactionClient,
  ): Promise<RoundRow>
  respondRound(roundId: string, at: Date, tx: Prisma.TransactionClient): Promise<RoundRow>
  releaseRound(
    roundId: string,
    reason: ReleaseReason,
    at: Date,
    tx: Prisma.TransactionClient,
  ): Promise<RoundRow>
  /** Gives a promoted alternate its deadline. */
  setRoundDeadline(roundId: string, at: Date, tx: Prisma.TransactionClient): Promise<RoundRow>
  /** One row per prize with a live holder, given the live rounds. */
  findWinnerRows(raffleId: string, liveRounds: RoundRow[]): Promise<WinnerRow[]>
  /** Oldest first. */
  listNotes(prizeIds: string[]): Promise<PrizeNoteRow[]>
  setPrizeStatus(prizeId: string, status: PrizeStatus, tx: Prisma.TransactionClient): Promise<void>
  insertNote(
    data: {
      prizeId: string
      text: string
      isStatusChange: boolean
      createdById: string
      /** Defaults to the database clock (transaction start: pass it to order notes of one change). */
      createdAt?: Date
    },
    tx?: Prisma.TransactionClient,
  ): Promise<PrizeNoteRow>
  markClosed(raffleId: string, at: Date, tx: Prisma.TransactionClient): Promise<void>
  touchRemote(raffleId: string, at: Date): Promise<void>
}
