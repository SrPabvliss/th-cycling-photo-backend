import { startOfDayInEcuador } from '@shared/domain'

export type TicketMode = 'per_person' | 'per_order' | 'per_photo'

export const TICKET_MODES: readonly TicketMode[] = ['per_person', 'per_order', 'per_photo']

export interface Buyer {
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  place: string | null
}

export interface EligibleOrder {
  orderId: string
  userId: string
  eventId: string
  eventName: string
  effectiveAt: Date
  isGifted: boolean
  /** Ascending. */
  photoIds: string[]
  buyer: Buyer
}

export interface ComputedTicket extends Buyer {
  number: number
  orderId: string
  userId: string
  eventId: string
  photoId: string | null
  eventName: string
  effectiveAt: Date
  isGifted: boolean
}

export interface TicketRange {
  from: number
  to: number
  gifted: boolean
}

export interface ParticipantSummary extends Buyer {
  userId: string
  ticketCount: number
  ranges: TicketRange[]
}

/** Adds one calendar day to a `YYYY-MM-DD` string without going through local time. */
function nextCalendarDay(dateOnly: string): string {
  const [year, month, day] = dateOnly.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}

/** `[paidFrom 00:00 −05:00, paidTo + 1 day 00:00 −05:00)`. */
export function periodBounds(paidFrom: string, paidTo: string): { from: Date; until: Date } {
  return {
    from: startOfDayInEcuador(paidFrom),
    until: startOfDayInEcuador(nextCalendarDay(paidTo)),
  }
}

/**
 * Numbers the tickets 1..N in payment order (ties broken by order id). Every ticket of a person
 * shows the buyer data of that person's most recent order, while the event is the ticket's own.
 */
export function buildRaffleTickets(orders: EligibleOrder[], mode: TicketMode): ComputedTicket[] {
  const sorted = [...orders].sort(
    (a, b) =>
      a.effectiveAt.getTime() - b.effectiveAt.getTime() || a.orderId.localeCompare(b.orderId),
  )
  const latestBuyer = new Map<string, Buyer>()
  for (const o of sorted) latestBuyer.set(o.userId, o.buyer)
  const seenUsers = new Set<string>()
  const out: ComputedTicket[] = []
  for (const o of sorted) {
    const photoSlots: (string | null)[] =
      mode === 'per_photo'
        ? o.photoIds
        : mode === 'per_person' && seenUsers.has(o.userId)
          ? []
          : [null]
    seenUsers.add(o.userId)
    const buyer = latestBuyer.get(o.userId) as Buyer
    for (const photoId of photoSlots)
      out.push({
        number: out.length + 1,
        orderId: o.orderId,
        userId: o.userId,
        eventId: o.eventId,
        photoId,
        eventName: o.eventName,
        effectiveAt: o.effectiveAt,
        isGifted: o.isGifted,
        ...buyer,
      })
  }
  return out
}

export function countTicketModes(
  orders: EligibleOrder[],
): Record<TicketMode, { tickets: number; people: number }> {
  const count = (mode: TicketMode) => {
    const tickets = buildRaffleTickets(orders, mode)
    return { tickets: tickets.length, people: new Set(tickets.map((t) => t.userId)).size }
  }
  return {
    per_person: count('per_person'),
    per_order: count('per_order'),
    per_photo: count('per_photo'),
  }
}

/**
 * Numbers still on the wheel: the base list minus the tickets of non-voided rounds. A released
 * holder (did not reply) also takes every other ticket of that person off the wheel.
 */
export function ticketPool(
  tickets: { number: number; userId: string }[],
  rounds: {
    ticketNumber: number
    userId: string
    voidedAt: Date | null
    releasedAt: Date | null
  }[],
): number[] {
  const standing = rounds.filter((r) => r.voidedAt === null)
  const out = new Set(standing.map((r) => r.ticketNumber))
  const releasedPeople = new Set(standing.filter((r) => r.releasedAt !== null).map((r) => r.userId))
  return tickets
    .filter((t) => !out.has(t.number) && !releasedPeople.has(t.userId))
    .map((t) => t.number)
    .sort((a, b) => a - b)
}

/** One row per person, in the order of their first ticket, with consecutive numbers grouped. */
export function summarizeParticipants(
  tickets: Pick<ComputedTicket, 'number' | 'userId' | 'isGifted' | keyof Buyer>[],
): ParticipantSummary[] {
  const byUser = new Map<string, ParticipantSummary>()
  for (const t of [...tickets].sort((a, b) => a.number - b.number)) {
    let p = byUser.get(t.userId)
    if (!p) {
      p = {
        userId: t.userId,
        firstName: t.firstName,
        lastName: t.lastName,
        email: t.email,
        phone: t.phone,
        place: t.place,
        ticketCount: 0,
        ranges: [],
      }
      byUser.set(t.userId, p)
    }
    p.ticketCount++
    const last = p.ranges.at(-1)
    if (last && last.to === t.number - 1 && last.gifted === t.isGifted) last.to = t.number
    else p.ranges.push({ from: t.number, to: t.number, gifted: t.isGifted })
  }
  return [...byUser.values()]
}

/** How many people hold each ticket count, ascending by tickets. */
export function ticketsPerPerson(
  participants: ParticipantSummary[],
): { tickets: number; people: number }[] {
  const counts = new Map<number, number>()
  for (const p of participants) counts.set(p.ticketCount, (counts.get(p.ticketCount) ?? 0) + 1)
  return [...counts.entries()]
    .sort(([a], [b]) => a - b)
    .map(([tickets, people]) => ({ tickets, people }))
}

const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** A digits-only search looks for a ticket number; anything else, for a piece of the name. */
export function matchesParticipantSearch(p: ParticipantSummary, search: string): boolean {
  const term = search.trim()
  if (term === '') return true
  if (/^\d+$/.test(term)) {
    const n = Number(term)
    return p.ranges.some((r) => r.from <= n && n <= r.to)
  }
  return fold(`${p.firstName} ${p.lastName}`).includes(fold(term))
}
