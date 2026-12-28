import {
  buildRaffleTickets,
  countTicketModes,
  type EligibleOrder,
  matchesParticipantSearch,
  type ParticipantSummary,
  periodBounds,
  summarizeParticipants,
  ticketPool,
  ticketsPerPerson,
} from './raffle-tickets'

const order = (
  orderId: string,
  userId: string,
  paidAt: string,
  extra: Partial<EligibleOrder> = {},
): EligibleOrder => ({
  orderId,
  userId,
  eventId: 'event-1',
  eventName: 'Descenso Baños',
  effectiveAt: new Date(paidAt),
  isGifted: false,
  photoIds: ['photo-1'],
  buyer: { firstName: 'Ana', lastName: 'Mora', email: null, phone: null, place: null },
  ...extra,
})

describe('periodBounds', () => {
  it('runs from the first day 00:00 to the day after the last 00:00, Ecuador time', () => {
    const { from, until } = periodBounds('2031-03-01', '2031-03-31')
    expect(from.toISOString()).toBe('2031-03-01T05:00:00.000Z')
    expect(until.toISOString()).toBe('2031-04-01T05:00:00.000Z')
  })

  it('crosses the year end', () => {
    expect(periodBounds('2026-01-01', '2026-12-31').until.toISOString()).toBe(
      '2027-01-01T05:00:00.000Z',
    )
  })
})

describe('buildRaffleTickets', () => {
  it('numbers follow payment time, ties broken by order id', () => {
    const tickets = buildRaffleTickets(
      [
        order('b-order', 'u1', '2031-03-02T10:00:00-05:00'),
        order('a-order', 'u2', '2031-03-02T10:00:00-05:00'),
        order('c-order', 'u3', '2031-03-02T09:00:00-05:00'),
      ],
      'per_order',
    )
    expect(tickets.map((t) => [t.number, t.orderId])).toEqual([
      [1, 'c-order'],
      [2, 'a-order'],
      [3, 'b-order'],
    ])
  })

  it('per_order gives one ticket per order', () => {
    const tickets = buildRaffleTickets(
      [
        order('o1', 'u1', '2031-03-01T10:00:00-05:00', { photoIds: ['p1', 'p2'] }),
        order('o2', 'u1', '2031-03-02T10:00:00-05:00'),
      ],
      'per_order',
    )
    expect(tickets.map((t) => [t.number, t.orderId, t.photoId])).toEqual([
      [1, 'o1', null],
      [2, 'o2', null],
    ])
  })

  it('per_photo gives one per photo in photo_id order inside each order', () => {
    const photoIds = ['p2', 'p1'].sort()
    const tickets = buildRaffleTickets(
      [order('o1', 'u1', '2031-03-01T10:00:00-05:00', { photoIds })],
      'per_photo',
    )
    expect(tickets.map((t) => [t.number, t.photoId])).toEqual([
      [1, 'p1'],
      [2, 'p2'],
    ])
  })

  it('per_person gives one ticket per user dated by the first order', () => {
    const tickets = buildRaffleTickets(
      [
        order('o2', 'u1', '2031-03-05T10:00:00-05:00'),
        order('o1', 'u1', '2031-03-01T10:00:00-05:00'),
        order('o3', 'u2', '2031-03-03T10:00:00-05:00'),
      ],
      'per_person',
    )
    expect(tickets.map((t) => [t.number, t.userId, t.orderId])).toEqual([
      [1, 'u1', 'o1'],
      [2, 'u2', 'o3'],
    ])
    expect(tickets[0].effectiveAt.toISOString()).toBe('2031-03-01T15:00:00.000Z')
  })

  it("buyer data comes from the person's most recent order in every mode", () => {
    const older = { firstName: 'Ana', lastName: 'Mora', email: 'a@x.ec', phone: null, place: null }
    const newer = {
      firstName: 'Ana María',
      lastName: 'Mora',
      email: 'am@x.ec',
      phone: '0991234567',
      place: 'Ambato, Tungurahua',
    }
    const orders = [
      order('o1', 'u1', '2031-03-01T10:00:00-05:00', { buyer: older }),
      order('o2', 'u1', '2031-03-09T10:00:00-05:00', { buyer: newer }),
    ]
    for (const mode of ['per_person', 'per_order', 'per_photo'] as const) {
      for (const t of buildRaffleTickets(orders, mode)) {
        expect(t).toMatchObject(newer)
      }
    }
  })

  it("event name is the ticket's own order event", () => {
    const tickets = buildRaffleTickets(
      [
        order('o1', 'u1', '2031-03-01T10:00:00-05:00', { eventId: 'e1', eventName: 'Uno' }),
        order('o2', 'u1', '2031-03-02T10:00:00-05:00', { eventId: 'e2', eventName: 'Dos' }),
      ],
      'per_order',
    )
    expect(tickets.map((t) => [t.eventId, t.eventName])).toEqual([
      ['e1', 'Uno'],
      ['e2', 'Dos'],
    ])
  })
})

describe('countTicketModes', () => {
  it('counts tickets and people of the three modes', () => {
    const orders = [
      order('o1', 'u1', '2031-03-01T10:00:00-05:00', { photoIds: ['a', 'b', 'c'] }),
      order('o2', 'u1', '2031-03-02T10:00:00-05:00', { photoIds: ['d', 'e'] }),
      order('o3', 'u2', '2031-03-03T10:00:00-05:00', { photoIds: ['f', 'g', 'h'] }),
      order('o4', 'u3', '2031-03-04T10:00:00-05:00', { photoIds: ['i'] }),
      order('o5', 'u3', '2031-03-05T10:00:00-05:00', { photoIds: ['j', 'k', 'l'] }),
    ]
    expect(countTicketModes(orders)).toEqual({
      per_person: { tickets: 3, people: 3 },
      per_order: { tickets: 5, people: 3 },
      per_photo: { tickets: 12, people: 3 },
    })
  })
})

describe('ticketPool', () => {
  const tickets = [1, 2, 3, 4, 5].map((number) => ({
    number,
    userId: number <= 2 ? 'u1' : `u${number}`,
  }))
  const round = (ticketNumber: number, userId: string, extra: object = {}) => ({
    ticketNumber,
    userId,
    voidedAt: null,
    releasedAt: null,
    ...extra,
  })

  it('removes tickets of standing rounds; a voided round returns its ticket', () => {
    expect(ticketPool(tickets, [round(3, 'u3'), round(1, 'u1', { voidedAt: new Date() })])).toEqual(
      [1, 2, 4, 5],
    )
  })

  it('a released holder takes all their tickets off the wheel', () => {
    expect(ticketPool(tickets, [round(1, 'u1', { releasedAt: new Date() })])).toEqual([3, 4, 5])
  })
})

describe('summarizeParticipants', () => {
  const ticket = (number: number, userId: string, isGifted = false) => ({
    number,
    userId,
    isGifted,
    firstName: userId,
    lastName: 'X',
    email: null,
    phone: null,
    place: null,
  })

  it('groups consecutive numbers with the same gifted flag', () => {
    const [p] = summarizeParticipants([
      ticket(9, 'u1'),
      ticket(4, 'u1'),
      ticket(5, 'u1'),
      ticket(6, 'u1', true),
    ])
    expect(p.ticketCount).toBe(4)
    expect(p.ranges).toEqual([
      { from: 4, to: 5, gifted: false },
      { from: 6, to: 6, gifted: true },
      { from: 9, to: 9, gifted: false },
    ])
  })

  it('orders people by their first ticket and counts them per ticket count', () => {
    const people = summarizeParticipants([
      ticket(3, 'u2'),
      ticket(1, 'u1'),
      ticket(2, 'u1'),
      ticket(4, 'u3'),
    ])
    expect(people.map((p) => p.userId)).toEqual(['u1', 'u2', 'u3'])
    expect(ticketsPerPerson(people)).toEqual([
      { tickets: 1, people: 2 },
      { tickets: 2, people: 1 },
    ])
  })
})

describe('matchesParticipantSearch', () => {
  const josue = (ranges: ParticipantSummary['ranges']): ParticipantSummary => ({
    userId: 'u1',
    firstName: 'Josué',
    lastName: 'Mora',
    email: null,
    phone: null,
    place: null,
    ticketCount: 1,
    ranges,
  })

  it('is an accent and case insensitive substring of the full name', () => {
    const p = josue([{ from: 1, to: 1, gifted: false }])
    expect(matchesParticipantSearch(p, 'josue')).toBe(true)
    expect(matchesParticipantSearch(p, 'JOSU')).toBe(true)
    expect(matchesParticipantSearch(p, 'josué mo')).toBe(true)
    expect(matchesParticipantSearch(p, 'mora j')).toBe(false)
  })

  it('a digits-only search matches a ticket number inside one of the ranges', () => {
    expect(matchesParticipantSearch(josue([{ from: 4, to: 7, gifted: false }]), '6')).toBe(true)
    expect(matchesParticipantSearch(josue([{ from: 16, to: 16, gifted: false }]), '6')).toBe(false)
  })
})
