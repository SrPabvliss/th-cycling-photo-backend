import { Prisma } from '@generated/prisma/client'
import { Injectable } from '@nestjs/common'
import { CdnUrlBuilder } from '@shared/cloudflare/infrastructure'
import { AppException, toCalendarDateOnly } from '@shared/domain'
import { PrismaService } from '@shared/infrastructure'
import type {
  IRaffleRepository,
  NewRound,
  PrizeNoteRow,
  RaffleRoundCounts,
  RaffleRow,
  RoundRow,
  SaveRaffleData,
  WinnerRow,
} from '../../domain/ports/raffle-repository.port'
import { prizeHolding, prizeIdsWithHolder } from '../../domain/raffle-holders'
import type {
  LiveStage,
  PrizeStatus,
  ReleaseReason,
  RoundMode,
  VoidReason,
} from '../../domain/raffle-state'
import type { ComputedTicket } from '../../domain/raffle-tickets'

const LOCK_TIMEOUT_MS = 10_000

const RAFFLE_INCLUDE = {
  events: { select: { event_id: true } },
  prizes: { orderBy: { position: 'asc' } },
} satisfies Prisma.RaffleInclude

type RaffleWithRelations = Prisma.RaffleGetPayload<{ include: typeof RAFFLE_INCLUDE }>

/** `@db.Date` columns travel as UTC midnight. */
const toDbDate = (dateOnly: string): Date => new Date(`${dateOnly}T00:00:00.000Z`)

function toRow(r: RaffleWithRelations): RaffleRow {
  return {
    id: r.id,
    name: r.name,
    scheduledAt: r.scheduled_at,
    paidFrom: toCalendarDateOnly(r.paid_from),
    paidTo: toCalendarDateOnly(r.paid_to),
    allEvents: r.all_events,
    eventIds: r.events.map((e) => e.event_id),
    includeGifted: r.include_gifted,
    ticketMode: r.ticket_mode,
    response: {
      window: r.response_window,
      minutes: r.response_minutes,
      alternatesPerPrize: r.alternates_per_prize,
    },
    liveStage: (r.live_stage as LiveStage | null) ?? null,
    remoteSeenAt: r.remote_seen_at,
    frozenAt: r.frozen_at,
    closedAt: r.closed_at,
    prizes: r.prizes.map((p) => ({
      id: p.id,
      position: p.position,
      name: p.name,
      photoKey: p.photo_key,
      status: p.status,
    })),
  }
}

/** Every round is read with the public slug of its photo, to build the address the screen shows. */
const ROUND_INCLUDE = { photo: { select: { public_slug: true, filename: true } } } as const

type RoundRecord = Prisma.RaffleRoundGetPayload<{ include: typeof ROUND_INCLUDE }>

function toRoundRow(r: RoundRecord, cdn: CdnUrlBuilder): RoundRow {
  return {
    id: r.id,
    mode: r.mode,
    seq: r.seq,
    kind: r.kind,
    prizeId: r.prize_id,
    ticketNumber: r.ticket_number,
    orderId: r.order_id,
    userId: r.user_id,
    photoUrl: r.photo ? cdn.galleryUrl(r.photo.public_slug) : null,
    photoFilename: r.photo?.filename ?? null,
    firstName: r.first_name,
    lastName: r.last_name,
    place: r.place,
    eventName: r.event_name,
    createdAt: r.created_at,
    voidedAt: r.voided_at,
    voidReason: r.void_reason,
    voidNote: r.void_note,
    deadlineAt: r.deadline_at,
    respondedAt: r.responded_at,
    releasedAt: r.released_at,
    releaseReason: r.release_reason,
  }
}

const raffleFields = (data: SaveRaffleData) => ({
  name: data.name,
  scheduled_at: data.scheduledAt,
  paid_from: toDbDate(data.paidFrom),
  paid_to: toDbDate(data.paidTo),
  all_events: data.allEvents,
  include_gifted: data.includeGifted,
  ticket_mode: data.ticketMode,
  response_window: data.response.window,
  response_minutes: data.response.minutes,
  alternates_per_prize: data.response.alternatesPerPrize,
})

@Injectable()
export class RaffleRepository implements IRaffleRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cdn: CdnUrlBuilder,
  ) {}

  async findById(id: string, tx?: Prisma.TransactionClient): Promise<RaffleRow | null> {
    const row = await (tx ?? this.prisma).raffle.findUnique({
      where: { id },
      include: RAFFLE_INCLUDE,
    })
    return row ? toRow(row) : null
  }

  async listAll(): Promise<RaffleRow[]> {
    const rows = await this.prisma.raffle.findMany({
      include: RAFFLE_INCLUDE,
      orderBy: { scheduled_at: 'desc' },
    })
    return rows.map(toRow)
  }

  async create(data: SaveRaffleData, createdById: string): Promise<string> {
    const raffle = await this.prisma.raffle.create({
      data: {
        ...raffleFields(data),
        created_by_id: createdById,
        ...(data.eventIds.length > 0 && {
          events: { createMany: { data: data.eventIds.map((event_id) => ({ event_id })) } },
        }),
        prizes: {
          createMany: {
            data: data.prizes.map((p, index) => ({
              position: index + 1,
              name: p.name,
              photo_key: p.photoKey ?? null,
              // Legacy column: the URL is signed from the key on every read.
              photo_url: null,
            })),
          },
        },
      },
      select: { id: true },
    })
    return raffle.id
  }

  async replace(id: string, data: SaveRaffleData, tx?: Prisma.TransactionClient): Promise<void> {
    if (!tx) return this.prisma.$transaction((inner) => this.replace(id, data, inner))

    await tx.raffle.update({
      where: { id },
      data: { ...raffleFields(data), live_stage: Prisma.DbNull },
    })

    await tx.raffleEvent.deleteMany({ where: { raffle_id: id } })
    if (data.eventIds.length > 0) {
      await tx.raffleEvent.createMany({
        data: data.eventIds.map((event_id) => ({ raffle_id: id, event_id })),
      })
    }

    // Deleted prizes take their notes with them (cascade). Kept prizes move to negative positions
    // first so re-numbering never collides with `@@unique([raffle_id, position])` halfway through.
    const keptIds = data.prizes.flatMap((p) => (p.id ? [p.id] : []))
    await tx.rafflePrize.deleteMany({ where: { raffle_id: id, id: { notIn: keptIds } } })
    await tx.$executeRaw`UPDATE raffle_prizes SET position = -position WHERE raffle_id = ${id}::uuid`
    for (const [index, prize] of data.prizes.entries()) {
      const photo =
        prize.photoKey === undefined ? {} : { photo_key: prize.photoKey, photo_url: null }
      if (prize.id) {
        await tx.rafflePrize.update({
          where: { id: prize.id },
          data: { position: index + 1, name: prize.name, ...photo },
        })
      } else {
        await tx.rafflePrize.create({
          data: { raffle_id: id, position: index + 1, name: prize.name, ...photo },
        })
      }
    }

    await tx.raffleRound.deleteMany({ where: { raffle_id: id, mode: 'rehearsal' } })
  }

  async delete(id: string, tx?: Prisma.TransactionClient): Promise<void> {
    await (tx ?? this.prisma).raffle.delete({ where: { id } })
  }

  // Every live mutation goes through here: the row lock serialises two devices (or a double tap)
  // acting on the same raffle, so each one reads the state the previous one committed.
  async withLock<T>(
    id: string,
    work: (tx: Prisma.TransactionClient, raffle: RaffleRow) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM raffles WHERE id = ${id}::uuid FOR UPDATE
        `
        const raffle = locked.length > 0 ? await this.findById(id, tx) : null
        if (!raffle) throw AppException.notFound('entities.raffle', id)
        return work(tx, raffle)
      },
      { timeout: LOCK_TIMEOUT_MS },
    )
  }

  async listFrozenTickets(
    raffleId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<ComputedTicket[]> {
    const rows = await (tx ?? this.prisma).raffleTicket.findMany({
      where: { raffle_id: raffleId },
      orderBy: { number: 'asc' },
    })
    return rows.map((t) => ({
      number: t.number,
      orderId: t.order_id,
      userId: t.user_id,
      eventId: t.event_id,
      photoId: t.photo_id,
      eventName: t.event_name,
      effectiveAt: t.effective_at,
      isGifted: t.is_gifted,
      firstName: t.first_name,
      lastName: t.last_name,
      email: t.email,
      phone: t.phone,
      place: t.place,
    }))
  }

  async countRounds(raffleId: string): Promise<RaffleRoundCounts> {
    const groups = await this.prisma.raffleRound.groupBy({
      by: ['mode'],
      where: { raffle_id: raffleId },
      _count: { _all: true, voided_at: true },
    })
    const live = groups.find((g) => g.mode === 'live')
    const rehearsal = groups.find((g) => g.mode === 'rehearsal')
    // `live` counts every live round, voided ones included; `liveVoided` says how many of them.
    return {
      live: live?._count._all ?? 0,
      liveVoided: live?._count.voided_at ?? 0,
      rehearsal: rehearsal?._count._all ?? 0,
    }
  }

  async findPrizeIdsWithWinner(
    raffleId: string,
    mode: RoundMode,
    tx?: Prisma.TransactionClient,
  ): Promise<string[]> {
    return prizeIdsWithHolder(await this.listRounds(raffleId, mode, tx))
  }

  async listRounds(
    raffleId: string,
    mode: RoundMode,
    tx?: Prisma.TransactionClient,
  ): Promise<RoundRow[]> {
    const rows = await (tx ?? this.prisma).raffleRound.findMany({
      where: { raffle_id: raffleId, mode },
      orderBy: { seq: 'asc' },
      include: ROUND_INCLUDE,
    })
    return rows.map((row) => toRoundRow(row, this.cdn))
  }

  async deleteRounds(
    raffleId: string,
    mode: 'rehearsal',
    tx: Prisma.TransactionClient,
  ): Promise<number> {
    const { count } = await tx.raffleRound.deleteMany({ where: { raffle_id: raffleId, mode } })
    return count
  }

  async saveStage(raffleId: string, stage: LiveStage, tx: Prisma.TransactionClient): Promise<void> {
    await tx.raffle.update({
      where: { id: raffleId },
      data: { live_stage: { ...stage } satisfies Prisma.InputJsonObject },
    })
  }

  async insertTickets(
    raffleId: string,
    tickets: ComputedTicket[],
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.raffleTicket.createMany({
      data: tickets.map((t) => ({
        raffle_id: raffleId,
        number: t.number,
        order_id: t.orderId,
        user_id: t.userId,
        event_id: t.eventId,
        photo_id: t.photoId,
        first_name: t.firstName,
        last_name: t.lastName,
        place: t.place,
        event_name: t.eventName,
        email: t.email,
        phone: t.phone,
        effective_at: t.effectiveAt,
        is_gifted: t.isGifted,
      })),
    })
  }

  async markFrozen(raffleId: string, at: Date, tx: Prisma.TransactionClient): Promise<void> {
    await tx.raffle.update({ where: { id: raffleId }, data: { frozen_at: at } })
  }

  async nextRoundSeq(
    raffleId: string,
    mode: RoundMode,
    tx: Prisma.TransactionClient,
  ): Promise<number> {
    const { _max } = await tx.raffleRound.aggregate({
      where: { raffle_id: raffleId, mode },
      _max: { seq: true },
    })
    return (_max.seq ?? 0) + 1
  }

  async insertRound(data: NewRound, tx: Prisma.TransactionClient): Promise<RoundRow> {
    const row = await tx.raffleRound.create({
      data: {
        raffle_id: data.raffleId,
        mode: data.mode,
        seq: data.seq,
        kind: data.kind,
        prize_id: data.prizeId,
        ticket_number: data.ticketNumber,
        order_id: data.orderId,
        user_id: data.userId,
        photo_id: data.photoId,
        first_name: data.firstName,
        last_name: data.lastName,
        place: data.place,
        event_name: data.eventName,
        created_by_id: data.createdById,
        created_at: data.createdAt,
        deadline_at: data.deadlineAt,
      },
      include: ROUND_INCLUDE,
    })
    return toRoundRow(row, this.cdn)
  }

  async findRound(
    raffleId: string,
    roundId: string,
    tx: Prisma.TransactionClient,
  ): Promise<RoundRow | null> {
    const row = await tx.raffleRound.findFirst({
      where: { id: roundId, raffle_id: raffleId },
      include: ROUND_INCLUDE,
    })
    return row ? toRoundRow(row, this.cdn) : null
  }

  async voidRound(
    roundId: string,
    reason: VoidReason,
    note: string | null,
    at: Date,
    tx: Prisma.TransactionClient,
  ): Promise<RoundRow> {
    const row = await tx.raffleRound.update({
      where: { id: roundId },
      data: { voided_at: at, void_reason: reason, void_note: note },
      include: ROUND_INCLUDE,
    })
    return toRoundRow(row, this.cdn)
  }

  async respondRound(roundId: string, at: Date, tx: Prisma.TransactionClient): Promise<RoundRow> {
    const row = await tx.raffleRound.update({
      where: { id: roundId },
      data: { responded_at: at },
      include: ROUND_INCLUDE,
    })
    return toRoundRow(row, this.cdn)
  }

  async releaseRound(
    roundId: string,
    reason: ReleaseReason,
    at: Date,
    tx: Prisma.TransactionClient,
  ): Promise<RoundRow> {
    const row = await tx.raffleRound.update({
      where: { id: roundId },
      data: { released_at: at, release_reason: reason },
      include: ROUND_INCLUDE,
    })
    return toRoundRow(row, this.cdn)
  }

  async setRoundDeadline(
    roundId: string,
    at: Date,
    tx: Prisma.TransactionClient,
  ): Promise<RoundRow> {
    const row = await tx.raffleRound.update({
      where: { id: roundId },
      data: { deadline_at: at },
      include: ROUND_INCLUDE,
    })
    return toRoundRow(row, this.cdn)
  }

  async findWinnerRows(raffleId: string, liveRounds: RoundRow[]): Promise<WinnerRow[]> {
    const prizeIds = [...new Set(liveRounds.flatMap((r) => (r.prizeId ? [r.prizeId] : [])))]
    const holders = prizeIds.flatMap((prizeId) => {
      const { holder, holderRank } = prizeHolding(liveRounds, prizeId)
      return holder ? [{ prizeId, round: holder, rank: holderRank }] : []
    })
    if (holders.length === 0) return []
    const rounds = holders.map((h) => h.round)

    const winnerIds = [...new Set(rounds.map((r) => r.userId))]
    const [tickets, orders] = await Promise.all([
      this.prisma.raffleTicket.findMany({
        where: { raffle_id: raffleId, user_id: { in: winnerIds } },
        orderBy: { number: 'asc' },
      }),
      this.prisma.order.findMany({
        where: { id: { in: [...new Set(rounds.map((r) => r.orderId))] } },
        select: { id: true, bib_number: true },
      }),
    ])
    const ticketByNumber = new Map(tickets.map((t) => [t.number, t]))
    const bibByOrder = new Map(orders.map((o) => [o.id, o.bib_number]))

    return holders.map(({ prizeId, round: r, rank }) => {
      const ticket = ticketByNumber.get(r.ticketNumber)
      return {
        prizeId,
        roundId: r.id,
        roundSeq: r.seq,
        wonAt: r.createdAt,
        ticketNumber: r.ticketNumber,
        firstName: r.firstName,
        lastName: r.lastName,
        place: r.place,
        eventName: r.eventName,
        email: ticket?.email ?? null,
        phone: ticket?.phone ?? null,
        bibNumber: bibByOrder.get(r.orderId) ?? null,
        photoUrl: r.photoUrl,
        photoFilename: r.photoFilename,
        paidAt: ticket?.effective_at ?? r.createdAt,
        ticketNumbers: tickets.filter((t) => t.user_id === r.userId).map((t) => t.number),
        deadlineAt: r.deadlineAt,
        respondedAt: r.respondedAt,
        isAlternate: r.kind === 'alternate',
        alternateRank: rank,
      }
    })
  }

  async listNotes(prizeIds: string[]): Promise<PrizeNoteRow[]> {
    if (prizeIds.length === 0) return []
    const notes = await this.prisma.rafflePrizeNote.findMany({
      where: { prize_id: { in: prizeIds } },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    })
    const authors = await this.authorNames(notes.map((n) => n.created_by_id))
    return notes.map((n) => ({
      id: n.id,
      prizeId: n.prize_id,
      text: n.text,
      isStatusChange: n.is_status_change,
      createdAt: n.created_at,
      authorName: authors.get(n.created_by_id) ?? '',
    }))
  }

  async setPrizeStatus(
    prizeId: string,
    status: PrizeStatus,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.rafflePrize.update({ where: { id: prizeId }, data: { status } })
  }

  async insertNote(
    data: {
      prizeId: string
      text: string
      isStatusChange: boolean
      createdById: string
      createdAt?: Date
    },
    tx?: Prisma.TransactionClient,
  ): Promise<PrizeNoteRow> {
    const client = tx ?? this.prisma
    const note = await client.rafflePrizeNote.create({
      data: {
        prize_id: data.prizeId,
        text: data.text,
        is_status_change: data.isStatusChange,
        created_by_id: data.createdById,
        ...(data.createdAt && { created_at: data.createdAt }),
      },
    })
    const authors = await this.authorNames([note.created_by_id], client)
    return {
      id: note.id,
      prizeId: note.prize_id,
      text: note.text,
      isStatusChange: note.is_status_change,
      createdAt: note.created_at,
      authorName: authors.get(note.created_by_id) ?? '',
    }
  }

  async markClosed(raffleId: string, at: Date, tx: Prisma.TransactionClient): Promise<void> {
    await tx.raffle.update({ where: { id: raffleId }, data: { closed_at: at } })
  }

  async touchRemote(raffleId: string, at: Date): Promise<void> {
    await this.prisma.raffle.update({ where: { id: raffleId }, data: { remote_seen_at: at } })
  }

  /** `first_name last_name`, or the email when the user has no name. */
  private async authorNames(
    userIds: string[],
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<Map<string, string>> {
    const users = await client.user.findMany({
      where: { id: { in: [...new Set(userIds)] } },
      select: { id: true, first_name: true, last_name: true, email: true },
    })
    return new Map(
      users.map((u) => [
        u.id,
        [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.email,
      ]),
    )
  }
}
