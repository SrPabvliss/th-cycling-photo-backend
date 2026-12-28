import type { NewRound, RaffleRow, RoundRow } from '../../../domain/ports/raffle-repository.port'
import type { ResponseRules } from '../../../domain/raffle-state'
import type { ComputedTicket } from '../../../domain/raffle-tickets'
import { SpinRaffleCommand } from './spin-raffle.command'
import { SpinRaffleHandler } from './spin-raffle.handler'

const ticket = (number: number): ComputedTicket => ({
  number,
  orderId: `order-${number}`,
  userId: `user-${number}`,
  eventId: 'event-1',
  photoId: null,
  eventName: 'Vuelta Ambato',
  effectiveAt: new Date('2031-03-10T15:00:00Z'),
  isGifted: false,
  firstName: `Nombre${number}`,
  lastName: `Apellido${number}`,
  email: `p${number}@x.ec`,
  phone: null,
  place: 'Ambato, Tungurahua',
})

/** In-memory raffle with the repository surface the spin uses. */
function setup(opts: {
  tickets: number[]
  rounds?: Partial<RoundRow>[]
  mode?: 'rehearsal' | 'live'
  response?: ResponseRules
}) {
  const raffle: RaffleRow = {
    id: 'raffle-1',
    name: 'Sorteo',
    scheduledAt: new Date(),
    paidFrom: '2031-03-01',
    paidTo: '2031-03-31',
    allEvents: true,
    eventIds: [],
    includeGifted: false,
    ticketMode: 'per_order',
    response: opts.response ?? { window: 'during_live', minutes: 10, alternatesPerPrize: 0 },
    liveStage: {
      mode: opts.mode ?? 'rehearsal',
      prizeId: 'prize-1',
      kind: 'elimination',
      showWinners: false,
      resultRoundId: null,
    },
    remoteSeenAt: null,
    frozenAt: null,
    closedAt: null,
    prizes: [
      {
        id: 'prize-1',
        position: 1,
        name: 'Bici',
        photoKey: null,
        status: 'to_contact',
      },
    ],
  }
  const tickets = opts.tickets.map(ticket)
  const rounds: RoundRow[] = (opts.rounds ?? []).map((r, i) => ({
    id: `old-${i}`,
    mode: raffle.liveStage?.mode ?? 'rehearsal',
    seq: i + 1,
    kind: 'elimination',
    photoUrl: null,
    photoFilename: null,
    prizeId: null,
    ticketNumber: 0,
    orderId: 'o',
    userId: 'u',
    firstName: 'A',
    lastName: 'B',
    place: null,
    eventName: 'E',
    createdAt: new Date(),
    voidedAt: null,
    voidReason: null,
    voidNote: null,
    deadlineAt: null,
    respondedAt: null,
    releasedAt: null,
    releaseReason: null,
    ...r,
  }))

  const repo = {
    withLock: jest.fn((_id: string, work: (tx: unknown, r: RaffleRow) => Promise<unknown>) =>
      work({}, { ...raffle }),
    ),
    listRounds: jest.fn(async (_id: string, mode: string) => rounds.filter((r) => r.mode === mode)),
    insertTickets: jest.fn(async () => undefined),
    markFrozen: jest.fn(async (_id: string, at: Date) => {
      raffle.frozenAt = at
    }),
    nextRoundSeq: jest.fn(
      async (_id: string, mode: string) => rounds.filter((r) => r.mode === mode).length + 1,
    ),
    insertRound: jest.fn(async (data: NewRound): Promise<RoundRow> => {
      const row: RoundRow = {
        id: `round-${rounds.length + 1}`,
        mode: data.mode,
        seq: data.seq,
        kind: data.kind,
        prizeId: data.prizeId,
        ticketNumber: data.ticketNumber,
        orderId: data.orderId,
        userId: data.userId,
        photoUrl: data.photoId ? `https://cdn.test/gallery/${data.photoId}.jpg` : null,
        photoFilename: data.photoId ? `${data.photoId}.jpg` : null,
        firstName: data.firstName,
        lastName: data.lastName,
        place: data.place,
        eventName: data.eventName,
        createdAt: data.createdAt,
        voidedAt: null,
        voidReason: null,
        voidNote: null,
        deadlineAt: data.deadlineAt,
        respondedAt: null,
        releasedAt: null,
        releaseReason: null,
      }
      rounds.push(row)
      return row
    }),
    saveStage: jest.fn(async (_id: string, stage: RaffleRow['liveStage']) => {
      raffle.liveStage = stage
    }),
  }
  const ticketsService = {
    baseTickets: jest.fn(async () => tickets),
    ticketPhotoIds: jest.fn(async (): Promise<string[]> => []),
  }
  const randomInt = jest.fn((_max: number) => 0)
  const handler = new SpinRaffleHandler(repo as never, ticketsService as never, randomInt)
  /** «Seguir» between spins, as the client does. */
  const clearResult = () => {
    if (raffle.liveStage) raffle.liveStage = { ...raffle.liveStage, resultRoundId: null }
  }
  return { raffle, repo, randomInt, handler, clearResult, rounds }
}

const spin = (
  mode: 'rehearsal' | 'live',
  kind: 'elimination' | 'prize' | 'alternate' = 'elimination',
) =>
  new SpinRaffleCommand(
    'raffle-1',
    mode,
    kind,
    kind === 'elimination' ? undefined : 'prize-1',
    'admin-1',
  )

describe('SpinRaffleHandler', () => {
  it('picks pool[randomInt(pool.length)]', async () => {
    // Base list 1..9; rounds already took every number except 2, 5 and 9.
    const taken = [1, 3, 4, 6, 7, 8].map((ticketNumber) => ({ ticketNumber }))
    const { handler, randomInt, repo } = setup({
      tickets: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      rounds: taken,
    })
    randomInt.mockReturnValue(1)

    const result = await handler.execute(spin('rehearsal'))

    expect(randomInt).toHaveBeenCalledWith(3)
    expect(result.round).toMatchObject({
      ticketNumber: 5,
      seq: 7,
      kind: 'elimination',
      prizeId: 'prize-1',
      firstName: 'Nombre5',
      lastName: 'Apellido5',
      place: 'Ambato, Tungurahua',
      eventName: 'Vuelta Ambato',
    })
    expect(repo.insertRound).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'order-5', userId: 'user-5', createdById: 'admin-1' }),
      expect.anything(),
    )
    expect(result.poolCount).toBe(2)
    expect(result.ticketCount).toBe(9)
    expect(result.stage.resultRoundId).toBe(result.round.id)
    expect(result.round).not.toHaveProperty('email')
  })

  it('rehearsal spin does not freeze', async () => {
    const { handler, repo, raffle } = setup({ tickets: [1, 2, 3] })

    await handler.execute(spin('rehearsal'))

    expect(repo.insertTickets).not.toHaveBeenCalled()
    expect(repo.markFrozen).not.toHaveBeenCalled()
    expect(raffle.frozenAt).toBeNull()
  })

  it('first live spin freezes once', async () => {
    const { handler, repo, clearResult } = setup({ tickets: [1, 2, 3], mode: 'live' })

    await handler.execute(spin('live'))
    clearResult()
    await handler.execute(spin('live'))

    expect(repo.insertTickets).toHaveBeenCalledTimes(1)
    expect(repo.insertTickets).toHaveBeenCalledWith(
      'raffle-1',
      expect.arrayContaining([expect.objectContaining({ number: 1 })]),
      expect.anything(),
    )
    expect(repo.markFrozen).toHaveBeenCalledTimes(1)
  })

  it('refuses a spin while a result is on screen', async () => {
    const { handler } = setup({ tickets: [1, 2, 3] })
    await handler.execute(spin('rehearsal'))

    await expect(handler.execute(spin('rehearsal'))).rejects.toMatchObject({
      messageKey: 'raffle.result_pending',
    })
  })

  it('refuses a spin in a mode other than the stage mode', async () => {
    const { handler, repo } = setup({ tickets: [1, 2, 3], mode: 'live' })

    await expect(handler.execute(spin('rehearsal'))).rejects.toMatchObject({
      messageKey: 'raffle.mode_mismatch',
    })
    expect(repo.insertRound).not.toHaveBeenCalled()
  })

  it('refuses a first live spin on an empty list without freezing', async () => {
    const { handler, repo } = setup({ tickets: [], mode: 'live' })

    await expect(handler.execute(spin('live'))).rejects.toMatchObject({
      messageKey: 'raffle.pool_empty',
    })
    expect(repo.markFrozen).not.toHaveBeenCalled()
  })

  it('a prize round gets its deadline from the spin; elimination and alternate get none', async () => {
    const after: ResponseRules = { window: 'after_live', minutes: 120, alternatesPerPrize: 1 }
    const { handler, clearResult } = setup({ tickets: [1, 2, 3], response: after })

    const won = await handler.execute(spin('rehearsal', 'prize'))
    expect(won.round.deadlineAt?.getTime()).toBe(won.round.createdAt.getTime() + 120 * 60_000)
    clearResult()
    const alternate = await handler.execute(spin('rehearsal', 'alternate'))
    expect(alternate.round).toMatchObject({ kind: 'alternate', deadlineAt: null })
    clearResult()
    expect((await handler.execute(spin('rehearsal'))).round.deadlineAt).toBeNull()
  })

  it('alternates: only after_live, after a winner, up to the limit', async () => {
    const during = setup({ tickets: [1, 2, 3] })
    await expect(during.handler.execute(spin('rehearsal', 'alternate'))).rejects.toMatchObject({
      messageKey: 'raffle.no_alternates',
    })

    const after = setup({
      tickets: [1, 2, 3, 4],
      response: { window: 'after_live', minutes: 60, alternatesPerPrize: 1 },
    })
    await expect(after.handler.execute(spin('rehearsal', 'alternate'))).rejects.toMatchObject({
      messageKey: 'raffle.prize_without_winner',
    })
    await after.handler.execute(spin('rehearsal', 'prize'))
    after.clearResult()
    await after.handler.execute(spin('rehearsal', 'alternate'))
    after.clearResult()
    await expect(after.handler.execute(spin('rehearsal', 'alternate'))).rejects.toMatchObject({
      messageKey: 'raffle.alternates_full',
    })
  })
})
