import type { OrderStatus, PrismaClient } from '@generated/prisma/client'
import type { INestApplication } from '@nestjs/common'
import { ValidationPipe } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { Test, type TestingModule } from '@nestjs/testing'
import request from 'supertest'
import type { App } from 'supertest/types'
import { AppModule } from '../src/app.module'
import { GlobalExceptionFilter } from '../src/shared/http/filters/global-exception.filter'
import { ResponseInterceptor } from '../src/shared/http/interceptors/response.interceptor'
import { PrismaService } from '../src/shared/infrastructure'
import { STORAGE_ADAPTER } from '../src/shared/storage/domain/ports'
import { createAuthenticatedUser, type TestAuthUser } from './fixtures/factories/auth.factory'
import { ensurePaymentSystemUser } from './fixtures/factories/payment-system-user.factory'
import { createPhotoFixture } from './fixtures/factories/photo.factory'
import { createEventFixture, createUserFixture } from './fixtures/factories/user.factory'

// Every fixture order is dated in 2031 so the orders other suites leave behind never fall inside
// a period used here; each test also draws from its own events.
const MARCH = { paidFrom: '2031-03-01', paidTo: '2031-03-31' }
const IN_MARCH = '2031-03-10T15:00:00Z'

describe('Raffles (e2e)', () => {
  let app: INestApplication<App>
  let prisma: PrismaService
  let admin: TestAuthUser
  let operator: TestAuthUser
  let customer: TestAuthUser

  const storage = {
    async getPresignedUrl({ key, expiresIn }: { key: string; expiresIn: number }) {
      return { url: `https://upload.test/${key}`, objectKey: key, expiresIn }
    },
    getPresignedDownloadUrl: async ({ key, signingDate }: { key: string; signingDate?: Date }) =>
      `https://signed.test/${key}?d=${signingDate?.toISOString()}`,
  }

  const created = {
    users: [] as string[],
    events: [] as string[],
    orders: [] as string[],
    provinces: [] as number[],
    countries: [] as number[],
  }
  const db = () => prisma as unknown as PrismaClient
  const http = () => request(app.getHttpServer())
  const as = (user: TestAuthUser) => `Bearer ${user.token}`
  const get = (path: string, user = admin) =>
    http().get(`/api/v1${path}`).set('Authorization', as(user))
  const post = (path: string, body: object, user = admin) =>
    http().post(`/api/v1${path}`).set('Authorization', as(user)).send(body)
  const patch = (path: string, body: object, user = admin) =>
    http().patch(`/api/v1${path}`).set('Authorization', as(user)).send(body)
  const del = (path: string, user = admin) =>
    http().delete(`/api/v1${path}`).set('Authorization', as(user))

  async function event(deleted = false): Promise<string> {
    const id = await createEventFixture(db())
    created.events.push(id)
    if (deleted) await prisma.event.update({ where: { id }, data: { deleted_at: new Date() } })
    return id
  }

  async function buyer(firstName = 'Ana', lastName = 'Mora'): Promise<string> {
    const id = await createUserFixture(db())
    created.users.push(id)
    await prisma.user.update({
      where: { id },
      data: { first_name: firstName, last_name: lastName },
    })
    return id
  }

  interface OrderFixture {
    userId: string
    eventId: string
    status?: OrderStatus
    paidAt?: string | null
    deliveredAt?: string | null
    createdAt?: string
    photos?: number
    snap?: { firstName?: string; lastName?: string; email?: string; phone?: string }
  }

  async function order(o: OrderFixture): Promise<string> {
    const status = o.status ?? 'paid'
    const photoIds: string[] = []
    for (let i = 0; i < (o.photos ?? 1); i++)
      photoIds.push(await createPhotoFixture(db(), o.eventId))
    const row = await prisma.order.create({
      data: {
        event_id: o.eventId,
        user_id: o.userId,
        status,
        paid_at: o.paidAt === null ? null : new Date(o.paidAt ?? IN_MARCH),
        delivered_at: o.deliveredAt ? new Date(o.deliveredAt) : null,
        created_at: new Date(o.createdAt ?? '2031-02-01T12:00:00Z'),
        snap_first_name: o.snap?.firstName ?? null,
        snap_last_name: o.snap?.lastName ?? null,
        snap_email: o.snap?.email ?? null,
        snap_phone: o.snap?.phone ?? null,
        items: { create: photoIds.map((photo_id) => ({ photo_id })) },
      },
      select: { id: true },
    })
    created.orders.push(row.id)
    return row.id
  }

  const criteria = (eventIds: string[], extra: object = {}) => ({
    ...MARCH,
    allEvents: false,
    eventIds,
    includeGifted: false,
    ...extra,
  })

  const preview = async (body: object) =>
    (await post('/raffles/preview', body).expect(200)).body.data

  const raffleBody = (eventIds: string[], extra: object = {}) => ({
    name: 'Sorteo de prueba',
    scheduledAt: '2031-04-05T20:00:00-05:00',
    ...criteria(eventIds),
    ticketMode: 'per_order',
    prizes: [{ name: 'Bicicleta' }, { name: 'Casco' }],
    ...extra,
  })

  const createRaffle = async (body: object): Promise<string> =>
    (await post('/raffles', body).expect(201)).body.data.id

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORAGE_ADAPTER)
      .useValue(storage)
      .compile()

    app = moduleFixture.createNestApplication()
    app.setGlobalPrefix('api/v1')
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    )
    app.useGlobalFilters(new GlobalExceptionFilter())
    app.useGlobalInterceptors(new ResponseInterceptor(app.get(Reflector)))
    prisma = moduleFixture.get(PrismaService)
    await ensurePaymentSystemUser(db())
    await app.init()
    // One listening server for the whole suite: supertest's per-request ephemeral
    // listen/close drops a socket now and then across ~300 requests (socket hang up).
    await app.listen(0, '127.0.0.1')

    const jwt = moduleFixture.get(JwtService)
    admin = await createAuthenticatedUser(db(), jwt, 'admin')
    operator = await createAuthenticatedUser(db(), jwt, 'operator')
    customer = await createAuthenticatedUser(db(), jwt, 'customer')
  })

  afterAll(async () => {
    if (prisma) {
      await prisma.raffle.deleteMany({ where: { created_by_id: admin?.userId } })
      await prisma.orderItem.deleteMany({ where: { order_id: { in: created.orders } } })
      await prisma.order.deleteMany({ where: { id: { in: created.orders } } })
      await prisma.photo.deleteMany({ where: { event_id: { in: created.events } } })
      await prisma.event.deleteMany({ where: { id: { in: created.events } } })
      const users = [...created.users, admin?.userId, operator?.userId, customer?.userId].filter(
        (id): id is string => Boolean(id),
      )
      await prisma.userRole.deleteMany({ where: { user_id: { in: users } } })
      await prisma.user.deleteMany({ where: { id: { in: users } } })
      await prisma.canton.deleteMany({ where: { province_id: { in: created.provinces } } })
      await prisma.province.deleteMany({ where: { id: { in: created.provinces } } })
      await prisma.country.deleteMany({ where: { id: { in: created.countries } } })
    }
    await app?.close()
  })

  // ─── TIT-124 · Task 3: who takes part ────────────────────────────────────

  it('preview: paid and delivered count, cancelled never, gifted only when included', async () => {
    const e = await event()
    await order({ userId: await buyer(), eventId: e, status: 'paid' })
    await order({ userId: await buyer(), eventId: e, status: 'delivered' })
    await order({ userId: await buyer(), eventId: e, status: 'cancelled' })
    await order({
      userId: await buyer(),
      eventId: e,
      status: 'gifted',
      paidAt: null,
      deliveredAt: '2031-03-15T15:00:00Z',
    })

    const without = await preview(criteria([e]))
    expect(without.modes.per_order).toEqual({ tickets: 2, people: 2 })
    const withGifted = await preview(criteria([e], { includeGifted: true }))
    expect(withGifted.modes.per_order).toEqual({ tickets: 3, people: 3 })
  })

  it('period bounds follow Ecuador time', async () => {
    const e = await event()
    const u = await buyer()
    await order({ userId: u, eventId: e, paidAt: '2031-03-01T04:59:59Z' })
    await order({ userId: u, eventId: e, paidAt: '2031-03-01T05:00:00Z' })
    await order({ userId: u, eventId: e, paidAt: '2031-04-01T04:59:59Z' })
    await order({ userId: u, eventId: e, paidAt: '2031-04-01T05:00:00Z' })

    const res = await preview(criteria([e]))
    expect(res.modes.per_order).toEqual({ tickets: 2, people: 1 })
    // The day before and the day after hold exactly the two orders left out.
    const feb = await preview(criteria([e], { paidFrom: '2031-02-28', paidTo: '2031-02-28' }))
    const apr = await preview(criteria([e], { paidFrom: '2031-04-01', paidTo: '2031-04-01' }))
    expect([feb.modes.per_order.tickets, apr.modes.per_order.tickets]).toEqual([1, 1])
  })

  it('gifted order is dated by delivery, not by paid_at', async () => {
    const e = await event()
    await order({
      userId: await buyer(),
      eventId: e,
      status: 'gifted',
      paidAt: '2031-03-10T15:00:00Z',
      deliveredAt: '2031-05-10T15:00:00Z',
    })

    const march = await preview(criteria([e], { includeGifted: true }))
    expect(march.modes.per_order.tickets).toBe(0)
    const may = await preview(
      criteria([e], { includeGifted: true, paidFrom: '2031-05-01', paidTo: '2031-05-31' }),
    )
    expect(may.modes.per_order.tickets).toBe(1)
  })

  it('chosen events restrict, soft-deleted events never count', async () => {
    const a = await event()
    const b = await event()
    const gone = await event(true)
    const u = await buyer()
    await order({ userId: u, eventId: a })
    await order({ userId: u, eventId: a })
    await order({ userId: u, eventId: b })
    await order({ userId: u, eventId: gone })

    const onlyA = await preview(criteria([a]))
    expect(onlyA.modes.per_order.tickets).toBe(2)
    expect(onlyA.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: a, orders: 2 }),
        expect.objectContaining({ id: b, orders: 1 }),
      ]),
    )
    expect(onlyA.events.map((e: { id: string }) => e.id)).not.toContain(gone)
    expect(onlyA.events.find((e: { id: string }) => e.id === a)).toEqual({
      id: a,
      name: expect.any(String),
      startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      endDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      place: null,
      orders: 2,
    })

    const onlyGone = await preview(criteria([gone]))
    expect(onlyGone.modes.per_order.tickets).toBe(0)
  })

  it('counts of the three modes', async () => {
    const e = await event()
    const u1 = await buyer()
    const u2 = await buyer()
    await order({ userId: u1, eventId: e, photos: 3, paidAt: '2031-03-02T15:00:00Z' })
    await order({ userId: u1, eventId: e, photos: 2, paidAt: '2031-03-03T15:00:00Z' })
    await order({ userId: u2, eventId: e, photos: 2, paidAt: '2031-03-04T15:00:00Z' })

    const res = await preview(criteria([e]))
    expect(res.modes).toEqual({
      per_person: { tickets: 2, people: 2 },
      per_order: { tickets: 3, people: 2 },
      per_photo: { tickets: 7, people: 2 },
    })
  })

  it('non-admin gets 403', async () => {
    const body = criteria([], { allEvents: true })
    await post('/raffles/preview', body, operator).expect(403)
    await post('/raffles/preview', body, customer).expect(403)
  })

  // ─── TIT-124 · Task 4: create, edit, delete, list, detail ────────────────

  it('create, read the detail and list it', async () => {
    const e = await event()
    const u1 = await buyer()
    const u2 = await buyer()
    await order({ userId: u1, eventId: e, paidAt: '2031-03-02T15:00:00Z' })
    await order({ userId: u1, eventId: e, paidAt: '2031-03-03T15:00:00Z' })
    await order({ userId: u2, eventId: e, paidAt: '2031-03-04T15:00:00Z' })

    const upload = await post('/raffles/prize-photos/presigned-url', {
      fileName: 'bici.jpg',
      contentType: 'image/jpeg',
    }).expect(200)
    const body = raffleBody([e], {
      prizes: [{ name: 'Bicicleta', photoKey: upload.body.data.key }, { name: 'Casco' }],
    })
    const res = await post('/raffles', body).expect(201)
    expect(res.body.data).toEqual({ id: expect.any(String) })
    const id = res.body.data.id

    const detail = (await get(`/raffles/${id}`).expect(200)).body.data
    const expected = (await preview(criteria([e]))).modes.per_order
    expect(detail).toMatchObject({
      id,
      name: 'Sorteo de prueba',
      scheduledAt: '2031-04-06T01:00:00.000Z',
      ...MARCH,
      allEvents: false,
      eventIds: [e],
      includeGifted: false,
      ticketMode: 'per_order',
      status: 'ready',
      editable: true,
      deletable: true,
      frozenAt: null,
      closedAt: null,
      listState: 'updating',
      counts: { people: expected.people, tickets: expected.tickets, ticketsToday: 0 },
      events: [{ id: e, name: expect.any(String), orders: 3 }],
      rounds: { live: 0, liveVoided: 0, rehearsal: 0 },
    })
    expect(Date.parse(detail.checkedAt)).toBeGreaterThan(Date.now() - 60_000)
    expect(detail.prizes.map((p: { position: number }) => p.position)).toEqual([1, 2])
    expect(detail.prizes[0]).toEqual({
      id: expect.any(String),
      position: 1,
      name: 'Bicicleta',
      photoUrl: expect.stringMatching(/^https:\/\/signed\.test\/raffles\/prizes\//),
      status: 'to_contact',
      hasWinner: false,
    })
    expect(detail.prizes[1].photoUrl).toBeNull()
    // Private bucket: only the key is stored, the URL is signed on every read.
    const stored = await prisma.rafflePrize.findMany({ where: { raffle_id: id } })
    expect(stored.map((p) => p.photo_url)).toEqual([null, null])
    expect(stored.find((p) => p.position === 1)?.photo_key).toBe(upload.body.data.key)

    // The live screens poll every 1–2 s: the same URL keeps the <img> from reloading.
    const live1 = (await get(`/raffles/${id}/live`).expect(200)).body.data
    const live2 = (await get(`/raffles/${id}/live`).expect(200)).body.data
    expect(live1.prizes[0].photoUrl).toMatch(/^https:\/\/signed\.test\/raffles\/prizes\//)
    expect(live2.prizes[0].photoUrl).toBe(live1.prizes[0].photoUrl)
    expect(live1.prizes[1].photoUrl).toBeNull()
    expect(detail.ticketsPerPerson).toEqual([
      { tickets: 1, people: 1 },
      { tickets: 2, people: 1 },
    ])
    const people = detail.ticketsPerPerson.reduce(
      (sum: number, g: { people: number }) => sum + g.people,
      0,
    )
    expect(people).toBe(detail.counts.people)

    const list = (await get('/raffles').expect(200)).body.data
    expect(list).toContainEqual({
      id,
      name: 'Sorteo de prueba',
      scheduledAt: '2031-04-06T01:00:00.000Z',
      ...MARCH,
      status: 'ready',
      tickets: 3,
      people: 2,
      prizes: 2,
    })
  })

  it('create with all events counts every event and stores no chosen ones', async () => {
    const a = await event()
    const b = await event()
    await order({ userId: await buyer(), eventId: a })
    await order({ userId: await buyer(), eventId: b })
    const id = await createRaffle(raffleBody([a], { allEvents: true }))

    const detail = (await get(`/raffles/${id}`).expect(200)).body.data
    expect(detail).toMatchObject({ allEvents: true, eventIds: [] })
    expect(detail.events).toEqual(
      expect.arrayContaining([
        { id: a, name: expect.any(String), orders: 1 },
        { id: b, name: expect.any(String), orders: 1 },
      ]),
    )
    const all = await preview({ ...MARCH, allEvents: true, includeGifted: false })
    expect(detail.counts.tickets).toBe(all.modes.per_order.tickets)
  })

  it('presigned url scopes the key', async () => {
    const res = await post('/raffles/prize-photos/presigned-url', {
      fileName: 'mi foto.jpg',
      contentType: 'image/jpeg',
    }).expect(200)
    expect(res.body.data.key).toMatch(/^raffles\/prizes\/[0-9a-f-]{36}-mi_foto\.jpg$/)
    expect(res.body.data).toEqual({
      url: `https://upload.test/${res.body.data.key}`,
      key: res.body.data.key,
      expiresIn: 300,
    })
    expect(res.body.meta.message).toBeNull()

    await post('/raffles/prize-photos/presigned-url', {
      fileName: 'mi foto.gif',
      contentType: 'image/gif',
    }).expect(400)
  })

  it('foreign photo key is refused', async () => {
    const e = await event()
    const res = await post(
      '/raffles',
      raffleBody([e], { prizes: [{ name: 'Bicicleta', photoKey: 'tenants/x/watermark/a.png' }] }),
    ).expect(422)
    expect(res.body.error.messageKey).toBe('raffle.invalid_photo_key')

    const sneaky = await post(
      '/raffles',
      raffleBody([e], { prizes: [{ name: 'Bicicleta', photoKey: 'raffles/prizes/../../x.png' }] }),
    ).expect(422)
    expect(sneaky.body.error.messageKey).toBe('raffle.invalid_photo_key')
  })

  it('a prize id twice in the body is refused on create and on patch', async () => {
    const e = await event()
    const id = await createRaffle(raffleBody([e]))
    const [p1] = (await get(`/raffles/${id}`).expect(200)).body.data.prizes
    const twice = {
      prizes: [
        { id: p1.id, name: 'Bicicleta' },
        { id: p1.id, name: 'Casco' },
      ],
    }

    const onPatch = await patch(`/raffles/${id}`, raffleBody([e], twice)).expect(422)
    expect(onPatch.body.error.messageKey).toBe('raffle.duplicate_prize')
    const onCreate = await post('/raffles', raffleBody([e], twice)).expect(422)
    expect(onCreate.body.error.messageKey).toBe('raffle.duplicate_prize')
    const after = (await get(`/raffles/${id}`).expect(200)).body.data
    expect(after.prizes.map((p: { name: string }) => p.name)).toEqual(['Bicicleta', 'Casco'])
  })

  it('patch keeps prize ids and replaces the rest', async () => {
    const e = await event()
    const other = await event()
    const id = await createRaffle(
      raffleBody([e], {
        prizes: [
          { name: 'Bicicleta', photoKey: 'raffles/prizes/k1.jpg' },
          { name: 'Casco', photoKey: 'raffles/prizes/k2.jpg' },
        ],
      }),
    )
    const [p1, p2] = (await get(`/raffles/${id}`).expect(200)).body.data.prizes
    await prisma.rafflePrizeNote.create({
      data: { prize_id: p1.id, text: 'nota', created_by_id: admin.userId },
    })

    const saved = await patch(
      `/raffles/${id}`,
      raffleBody([other], {
        name: 'Sorteo editado',
        ticketMode: 'per_photo',
        prizes: [{ id: p2.id, name: 'Casco rojo' }, { name: 'Guantes' }],
      }),
    ).expect(200)
    expect(saved.body.data).toEqual({ id })

    const edited = (await get(`/raffles/${id}`).expect(200)).body.data
    expect(edited).toMatchObject({
      name: 'Sorteo editado',
      ticketMode: 'per_photo',
      eventIds: [other],
    })
    expect(edited.prizes).toEqual([
      {
        id: p2.id,
        position: 1,
        name: 'Casco rojo',
        photoUrl: expect.stringMatching(/^https:\/\/signed\.test\/raffles\/prizes\/k2\.jpg\?d=/),
        status: 'to_contact',
        hasWinner: false,
      },
      expect.objectContaining({ position: 2, name: 'Guantes', photoUrl: null }),
    ])
    expect(edited.prizes[1].id).not.toBe(p1.id)
    expect(await prisma.rafflePrize.count({ where: { id: p1.id } })).toBe(0)
    expect(await prisma.rafflePrizeNote.count({ where: { prize_id: p1.id } })).toBe(0)

    const guantes = edited.prizes[1].id
    await patch(
      `/raffles/${id}`,
      raffleBody([other], {
        prizes: [
          { id: guantes, name: 'Guantes' },
          { id: p2.id, name: 'Casco rojo', photoKey: null },
        ],
      }),
    ).expect(200)
    const again = (await get(`/raffles/${id}`).expect(200)).body.data
    expect(again.prizes.map((p: { id: string }) => p.id)).toEqual([guantes, p2.id])
    expect(again.prizes[1].photoUrl).toBeNull()

    const foreign = await patch(
      `/raffles/${id}`,
      raffleBody([other], { prizes: [{ id: '00000000-0000-4000-8000-000000000000', name: 'X' }] }),
    ).expect(404)
    expect(foreign.body.error.messageKey).toBe('errors.NOT_FOUND')
  })

  it('patch after freeze is refused and data unchanged', async () => {
    const e = await event()
    const id = await createRaffle(raffleBody([e]))
    const before = (await get(`/raffles/${id}`).expect(200)).body.data
    await prisma.raffle.update({ where: { id }, data: { frozen_at: new Date() } })

    const res = await patch(
      `/raffles/${id}`,
      raffleBody([e], { name: 'Otro nombre', prizes: [{ name: 'Otro premio' }] }),
    ).expect(409)
    expect(res.body.error.messageKey).toBe('raffle.frozen')
    const refused = await del(`/raffles/${id}`).expect(409)
    expect(refused.body.error.messageKey).toBe('raffle.frozen')

    const after = (await get(`/raffles/${id}`).expect(200)).body.data
    expect(after.name).toBe(before.name)
    expect(after.prizes).toEqual(before.prizes)
    expect(after).toMatchObject({
      status: 'in_progress',
      listState: 'frozen',
      editable: false,
      deletable: false,
    })
  })

  it('delete before freeze', async () => {
    const e = await event()
    const id = await createRaffle(raffleBody([e]))
    const deleted = await del(`/raffles/${id}`).expect(200)
    expect(deleted.body.data).toEqual({ id })
    const res = await get(`/raffles/${id}`).expect(404)
    expect(res.body.error.messageKey).toBe('errors.NOT_FOUND')
    expect(res.body.error.message).toBe('Raffle not found')
    expect(await prisma.raffle.count({ where: { id } })).toBe(0)
  })

  it('validation', async () => {
    const e = await event()
    const period = await post(
      '/raffles',
      raffleBody([e], { paidFrom: '2031-03-31', paidTo: '2031-03-01' }),
    ).expect(422)
    expect(period.body.error.messageKey).toBe('raffle.invalid_period')

    const events = await post('/raffles', raffleBody([])).expect(422)
    expect(events.body.error.messageKey).toBe('raffle.events_required')

    const unknown = await post(
      '/raffles',
      raffleBody(['00000000-0000-4000-8000-000000000000']),
    ).expect(422)
    expect(unknown.body.error.messageKey).toBe('raffle.unknown_event')

    await post('/raffles', raffleBody([e], { prizes: [] })).expect(400)
    await post('/raffles', raffleBody([e], { paidFrom: '2031-03-01T00:00:00Z' })).expect(400)

    const previewPeriod = await post(
      '/raffles/preview',
      criteria([e], { paidFrom: '2031-04-01' }),
    ).expect(422)
    expect(previewPeriod.body.error.messageKey).toBe('raffle.invalid_period')
    const previewEvents = await post('/raffles/preview', criteria([])).expect(422)
    expect(previewEvents.body.error.messageKey).toBe('raffle.events_required')
  })

  it('non-admin gets 403 on list, detail, create, patch and delete', async () => {
    const e = await event()
    const id = await createRaffle(raffleBody([e]))
    for (const user of [operator, customer]) {
      await get('/raffles', user).expect(403)
      await get(`/raffles/${id}`, user).expect(403)
      await get(`/raffles/${id}/participants`, user).expect(403)
      await post('/raffles', raffleBody([e]), user).expect(403)
      await patch(`/raffles/${id}`, raffleBody([e]), user).expect(403)
      await del(`/raffles/${id}`, user).expect(403)
      await post(
        '/raffles/prize-photos/presigned-url',
        { fileName: 'a.jpg', contentType: 'image/jpeg' },
        user,
      ).expect(403)
    }
    await get(`/raffles/${id}`).expect(200)
  })

  // ─── TIT-124 · Task 5: participants ──────────────────────────────────────

  describe('participants', () => {
    let raffleId: string
    let josue: string
    let beto: string

    beforeAll(async () => {
      const e = await event()
      josue = await buyer('Josue', 'Mora')
      beto = await buyer('Beto', 'Paz')
      const snap = {
        firstName: 'Josué',
        lastName: 'Mora',
        email: 'josue@x.ec',
        phone: '0991234567',
      }
      await order({ userId: josue, eventId: e, photos: 3, paidAt: '2031-03-02T15:00:00Z', snap })
      await order({ userId: beto, eventId: e, photos: 2, paidAt: '2031-03-03T15:00:00Z' })
      await order({ userId: josue, eventId: e, photos: 1, paidAt: '2031-03-04T15:00:00Z', snap })
      raffleId = await createRaffle(raffleBody([e], { ticketMode: 'per_photo' }))
    })

    const list = async (query = '') =>
      (await get(`/raffles/${raffleId}/participants${query}`).expect(200)).body

    it('participants are one row per person in ticket order with ranges', async () => {
      const body = await list()
      expect(body.data).toEqual([
        {
          userId: josue,
          firstName: 'Josué',
          lastName: 'Mora',
          place: null,
          email: 'josue@x.ec',
          phone: '0991234567',
          ticketCount: 4,
          ranges: [
            { from: 1, to: 3, gifted: false },
            { from: 6, to: 6, gifted: false },
          ],
        },
        expect.objectContaining({
          userId: beto,
          firstName: 'Beto',
          lastName: 'Paz',
          email: expect.stringMatching(/@example\.com$/),
          phone: null,
          ticketCount: 2,
          ranges: [{ from: 4, to: 5, gifted: false }],
        }),
      ])
    })

    it('search by accent-free name and by ticket number', async () => {
      expect((await list('?search=josue')).data.map((p: { userId: string }) => p.userId)).toEqual([
        josue,
      ])
      expect((await list('?search=6')).data.map((p: { userId: string }) => p.userId)).toEqual([
        josue,
      ])
      expect((await list('?search=4')).data.map((p: { userId: string }) => p.userId)).toEqual([
        beto,
      ])
      expect((await list('?search=nadie')).data).toEqual([])
    })

    it('minTickets/maxTickets filter', async () => {
      expect((await list('?minTickets=3')).data.map((p: { userId: string }) => p.userId)).toEqual([
        josue,
      ])
      expect((await list('?maxTickets=2')).data.map((p: { userId: string }) => p.userId)).toEqual([
        beto,
      ])
      await get(`/raffles/${raffleId}/participants?minTickets=0`).expect(400)
    })

    it('pagination meta', async () => {
      const first = await list('?limit=1')
      expect(first.data).toHaveLength(1)
      expect(first.meta.pagination).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 })
      const second = await list('?limit=1&page=2')
      expect(second.data[0].userId).toBe(beto)
    })

    it('place comes whole from the order snapshot or whole from the profile, never mixed', async () => {
      let country = await prisma.country.findFirst({ select: { id: true } })
      if (!country) {
        country = await prisma.country.create({ data: { name: 'Pruebalandia', iso_code: 'ZZ' } })
        created.countries.push(country.id)
      }
      const tag = Math.random().toString(36).slice(2, 8)
      const province = (name: string, code: string) =>
        prisma.province.create({ data: { name, code: `${code}${tag}`, country_id: country.id } })
      const snapProvince = await province(`Snap ${tag}`, 'S')
      const profileProvince = await province(`Perfil ${tag}`, 'P')
      created.provinces.push(snapProvince.id, profileProvince.id)
      const profileCanton = await prisma.canton.create({
        data: { name: `Canton ${tag}`, province_id: profileProvince.id },
      })

      const e = await event()
      const u = await buyer('Lugar', 'Mixto')
      await prisma.customerProfile.create({
        data: {
          user_id: u,
          country_id: country.id,
          province_id: profileProvince.id,
          canton_id: profileCanton.id,
        },
      })
      const orderId = await order({ userId: u, eventId: e })
      await prisma.order.update({
        where: { id: orderId },
        data: { snap_province_id: snapProvince.id, snap_canton_id: null },
      })
      const id = await createRaffle(raffleBody([e]))
      const [row] = (await get(`/raffles/${id}/participants`).expect(200)).body.data
      expect(row.place).toBe(snapProvince.name)

      // Without a snapshot province the profile gives both parts.
      await prisma.order.update({ where: { id: orderId }, data: { snap_province_id: null } })
      const [fromProfile] = (await get(`/raffles/${id}/participants`).expect(200)).body.data
      expect(fromProfile.place).toBe(`${profileCanton.name}, ${profileProvince.name}`)
    })
  })

  // ─── TIT-125 · live screen, spin, freeze, void ───────────────────────────

  interface LivePrize {
    id: string
    winner: { roundId: string; ticketNumber: number } | null
  }

  /** A raffle over `tickets` orders of different people (one ticket each in per_order). */
  async function liveRaffle(tickets = 3, extra: object = {}) {
    const e = await event()
    for (let i = 0; i < tickets; i++) {
      const day = String(i + 2).padStart(2, '0')
      await order({
        userId: await buyer(`Persona${i + 1}`, 'Prueba'),
        eventId: e,
        paidAt: `2031-03-${day}T15:00:00Z`,
        snap: { email: `p${i + 1}@x.ec`, phone: `09900000${i + 1}` },
      })
    }
    const id = await createRaffle(raffleBody([e], extra))
    const prizes = (await get(`/raffles/${id}`).expect(200)).body.data.prizes as { id: string }[]
    return { id, eventId: e, p1: prizes[0].id, p2: prizes[1]?.id }
  }

  const live = async (id: string, mode?: string) =>
    (await get(`/raffles/${id}/live${mode ? `?mode=${mode}` : ''}`).expect(200)).body.data
  const stage = (id: string, body: object) => patch(`/raffles/${id}/stage`, body)
  const spinReq = (id: string, body: object) => post(`/raffles/${id}/rounds`, body)
  const spin = async (id: string, body: object) => (await spinReq(id, body).expect(201)).body.data
  const next = (id: string) => stage(id, { clearResult: true }).expect(200)
  const goLive = (id: string) => stage(id, { mode: 'live' }).expect(200)

  const fakeRound = (raffleId: string, mode: 'rehearsal' | 'live', seq: number, ticket = 1) =>
    prisma.raffleRound.create({
      data: {
        raffle_id: raffleId,
        mode,
        seq,
        kind: 'elimination',
        ticket_number: ticket,
        order_id: '00000000-0000-4000-8000-000000000001',
        user_id: '00000000-0000-4000-8000-000000000002',
        first_name: 'X',
        last_name: 'Y',
        event_name: 'E',
        created_by_id: admin.userId,
      },
    })

  const noContact = (body: unknown) => {
    const json = JSON.stringify(body)
    expect(json).not.toMatch(/"email"/)
    expect(json).not.toMatch(/"phone"/)
  }

  describe('live screen', () => {
    it('live starts in rehearsal on the first prize', async () => {
      const r = await liveRaffle(3)
      const res = await get(`/raffles/${r.id}/live`).expect(200)
      expect(res.body.meta.message).toBeNull()
      const body = res.body.data
      expect(body).toMatchObject({
        id: r.id,
        name: 'Sorteo de prueba',
        status: 'ready',
        frozen: false,
        closed: false,
        mode: 'rehearsal',
        stage: {
          mode: 'rehearsal',
          prizeId: r.p1,
          kind: 'elimination',
          showWinners: false,
          resultRoundId: null,
        },
        ticketCount: 3,
        pool: [1, 2, 3],
        poolPeople: 3,
        rounds: [],
        remoteConnected: false,
      })
      const empty = { winner: null, alternates: [], released: [] }
      expect(body.prizes).toEqual([
        { id: r.p1, position: 1, name: 'Bicicleta', photoUrl: null, ...empty },
        { id: r.p2, position: 2, name: 'Casco', photoUrl: null, ...empty },
      ])
      expect(body.response).toEqual({ window: 'during_live', minutes: 10, alternatesPerPrize: 0 })
      expect(Date.parse(body.serverTime)).toBeGreaterThan(Date.now() - 60_000)
      const detail = (await get(`/raffles/${r.id}`).expect(200)).body.data
      expect(body.ticketCount).toBe(detail.counts.tickets)
    })

    it('live payload has no contact fields', async () => {
      const r = await liveRaffle(3)
      noContact(await live(r.id))
      await spin(r.id, { mode: 'rehearsal', kind: 'prize', prizeId: r.p1 })
      const withWinner = await live(r.id)
      expect(withWinner.prizes[0].winner).not.toBeNull()
      noContact(withWinner)
      await next(r.id)
      await goLive(r.id)
      await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      noContact(await live(r.id))
    })

    it('stage patch persists across reads', async () => {
      const r = await liveRaffle(2)
      const res = await stage(r.id, { prizeId: r.p2, kind: 'prize', showWinners: true }).expect(200)
      expect(res.body.meta.message).toBeNull()
      const expected = {
        mode: 'rehearsal',
        prizeId: r.p2,
        kind: 'prize',
        showWinners: true,
        resultRoundId: null,
      }
      expect(res.body.data).toEqual(expected)
      expect((await live(r.id)).stage).toEqual(expected)
    })

    it('switching to live clears rehearsal rounds', async () => {
      const r = await liveRaffle(3)
      await fakeRound(r.id, 'rehearsal', 1, 1)
      await fakeRound(r.id, 'rehearsal', 2, 2)
      expect((await live(r.id, 'rehearsal')).rounds).toHaveLength(2)

      const switched = await goLive(r.id)
      expect(switched.body.data).toMatchObject({ mode: 'live', resultRoundId: null })
      expect((await live(r.id, 'rehearsal')).rounds).toEqual([])
      expect((await live(r.id)).mode).toBe('live')

      await fakeRound(r.id, 'live', 1, 3)
      await stage(r.id, { mode: 'rehearsal' }).expect(200)
      expect((await live(r.id, 'live')).rounds).toHaveLength(1)
    })

    it('reset rehearsal', async () => {
      const r = await liveRaffle(3)
      await spin(r.id, { mode: 'rehearsal', kind: 'elimination' })
      await fakeRound(r.id, 'rehearsal', 2, 3)
      await stage(r.id, { prizeId: r.p2, kind: 'prize' }).expect(200)

      const res = await del(`/raffles/${r.id}/rounds?mode=rehearsal`).expect(200)
      // The rehearsal starts over on the first prize, eliminating.
      expect(res.body.data).toEqual({
        deleted: 2,
        stage: expect.objectContaining({
          mode: 'rehearsal',
          prizeId: r.p1,
          kind: 'elimination',
          resultRoundId: null,
        }),
      })
      expect((await live(r.id)).stage).toMatchObject({ prizeId: r.p1, kind: 'elimination' })
      expect((await live(r.id, 'rehearsal')).rounds).toEqual([])
      // The result that was on screen went with its round: the next spin is allowed.
      await spin(r.id, { mode: 'rehearsal', kind: 'elimination' })

      await del(`/raffles/${r.id}/rounds?mode=live`).expect(400)
      await del(`/raffles/${r.id}/rounds`).expect(400)
    })

    it('unknown prize id in stage', async () => {
      const r = await liveRaffle(1)
      const res = await stage(r.id, { prizeId: '00000000-0000-4000-8000-000000000000' }).expect(404)
      expect(res.body.error.messageKey).toBe('errors.NOT_FOUND')
      expect(res.body.error.message).toBe('Prize not found')
    })
  })

  describe('spin, freeze, void', () => {
    it('rehearsal spins never freeze', async () => {
      const r = await liveRaffle(3)
      const first = await spin(r.id, { mode: 'rehearsal', kind: 'elimination' })
      expect(first.round).toMatchObject({ mode: 'rehearsal', seq: 1, kind: 'elimination' })
      expect(first.poolCount).toBe(2)
      expect(first.ticketCount).toBe((await live(r.id)).ticketCount)
      expect(first.stage.resultRoundId).toBe(first.round.id)
      await next(r.id)
      await spin(r.id, { mode: 'rehearsal', kind: 'elimination' })

      const detail = (await get(`/raffles/${r.id}`).expect(200)).body.data
      expect(detail).toMatchObject({ frozenAt: null, listState: 'updating', status: 'ready' })
      expect(await prisma.raffleTicket.count({ where: { raffle_id: r.id } })).toBe(0)
    })

    it('first live spin freezes and a later order does not enter', async () => {
      const r = await liveRaffle(3)
      await goLive(r.id)
      const res = await spinReq(r.id, { mode: 'live', kind: 'elimination' }).expect(201)
      expect(res.body.meta.message).toBeNull()
      expect(res.body.data.ticketCount).toBe(3)
      expect(res.body.data.ticketCount).toBe((await live(r.id)).ticketCount)

      const detail = (await get(`/raffles/${r.id}`).expect(200)).body.data
      expect(detail).toMatchObject({
        status: 'in_progress',
        listState: 'frozen',
        editable: false,
      })
      expect(detail.frozenAt).not.toBeNull()
      expect(await prisma.raffleTicket.count({ where: { raffle_id: r.id } })).toBe(3)

      await order({ userId: await buyer(), eventId: r.eventId, paidAt: '2031-03-20T15:00:00Z' })
      const after = (await get(`/raffles/${r.id}`).expect(200)).body.data
      expect(after.counts.tickets).toBe(3)
      expect((await live(r.id)).ticketCount).toBe(3)
    })

    it('a prize cannot have two winners', async () => {
      const r = await liveRaffle(3)
      await goLive(r.id)
      const win = await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      expect(win.round).toMatchObject({ kind: 'prize', prizeId: r.p1 })
      const shown = await live(r.id)
      expect(shown.prizes.find((p: LivePrize) => p.id === r.p1).winner).toMatchObject({
        roundId: win.round.id,
        ticketNumber: win.round.ticketNumber,
      })
      await next(r.id)

      const again = await spinReq(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 }).expect(409)
      expect(again.body.error.messageKey).toBe('raffle.prize_has_winner')
      await spinReq(r.id, { mode: 'live', kind: 'prize' }).expect(400)
    })

    it('the database holds one live winner per prize, voided and rehearsal rounds aside', async () => {
      const r = await liveRaffle(3)
      await goLive(r.id)
      await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      const prizeRound = (mode: 'live' | 'rehearsal', seq: number, voided = false) =>
        prisma.raffleRound.create({
          data: {
            raffle_id: r.id,
            mode,
            seq,
            kind: 'prize',
            prize_id: r.p1,
            ticket_number: 2,
            order_id: '00000000-0000-4000-8000-000000000001',
            user_id: '00000000-0000-4000-8000-000000000002',
            first_name: 'X',
            last_name: 'Y',
            event_name: 'E',
            created_by_id: admin.userId,
            voided_at: voided ? new Date() : null,
          },
        })
      await expect(prizeRound('live', 50)).rejects.toMatchObject({ code: 'P2002' })
      await prizeRound('live', 51, true)
      await prizeRound('rehearsal', 52)
      await prizeRound('rehearsal', 53)
    })

    it('spin is refused while a result is on screen', async () => {
      const r = await liveRaffle(3)
      await spin(r.id, { mode: 'rehearsal', kind: 'elimination' })
      const res = await spinReq(r.id, { mode: 'rehearsal', kind: 'elimination' }).expect(409)
      expect(res.body.error.messageKey).toBe('raffle.result_pending')
    })

    it('two concurrent spins create one round', async () => {
      const r = await liveRaffle(5)
      await goLive(r.id)
      const body = { mode: 'live', kind: 'elimination' }
      const results = await Promise.all([spinReq(r.id, body), spinReq(r.id, body)])
      expect(results.map((x) => x.status).sort()).toEqual([201, 409])
      expect((await live(r.id)).rounds).toHaveLength(1)
      expect(await prisma.raffleTicket.count({ where: { raffle_id: r.id } })).toBe(5)
    })

    it('spin with a mode other than the stage mode is refused', async () => {
      const r = await liveRaffle(3)
      await goLive(r.id)
      const res = await spinReq(r.id, { mode: 'rehearsal', kind: 'elimination' }).expect(409)
      expect(res.body.error.messageKey).toBe('raffle.mode_mismatch')
      expect((await live(r.id, 'rehearsal')).rounds).toEqual([])
      expect((await live(r.id, 'live')).rounds).toEqual([])
    })

    it('clearResult with expectedResultRoundId clears only that round', async () => {
      const r = await liveRaffle(3)
      await goLive(r.id)
      const a = (await spin(r.id, { mode: 'live', kind: 'elimination' })).round

      const stale = await stage(r.id, {
        clearResult: true,
        expectedResultRoundId: '00000000-0000-4000-8000-0000000000aa',
      }).expect(200)
      expect(stale.body.data.resultRoundId).toBe(a.id)
      expect((await live(r.id)).stage.resultRoundId).toBe(a.id)

      const cleared = await stage(r.id, { clearResult: true, expectedResultRoundId: a.id }).expect(
        200,
      )
      expect(cleared.body.data.resultRoundId).toBeNull()
      expect((await live(r.id)).stage.resultRoundId).toBeNull()
      await stage(r.id, { clearResult: true, expectedResultRoundId: 'nope' }).expect(400)
    })

    it('voiding returns the ticket to the wheel', async () => {
      const r = await liveRaffle(3)
      await goLive(r.id)
      const { round } = await spin(r.id, { mode: 'live', kind: 'elimination' })
      expect((await live(r.id)).pool).not.toContain(round.ticketNumber)

      const res = await post(`/raffles/${r.id}/rounds/${round.id}/void`, {
        reason: 'accidental',
      }).expect(200)
      expect(res.body.meta.message).toBeNull()
      expect(res.body.data.round).toMatchObject({
        id: round.id,
        voidReason: 'accidental',
        voidNote: null,
      })
      expect(res.body.data.round.voidedAt).not.toBeNull()
      expect(res.body.data.stage.resultRoundId).toBeNull()
      const after = await live(r.id)
      expect(after.pool).toContain(round.ticketNumber)
      expect(after.rounds).toHaveLength(1)
      expect(after.rounds[0].voidReason).toBe('accidental')

      const twice = await post(`/raffles/${r.id}/rounds/${round.id}/void`, {
        reason: 'other',
      }).expect(409)
      expect(twice.body.error.messageKey).toBe('raffle.round_already_voided')

      const win = await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      await post(`/raffles/${r.id}/rounds/${win.round.id}/void`, {
        reason: 'not_eligible',
        note: '  No es mayor de edad  ',
      })
        .expect(200)
        .expect((x) => expect(x.body.data.round.voidNote).toBe('No es mayor de edad'))
      const freed = await live(r.id)
      expect(freed.prizes.find((p: LivePrize) => p.id === r.p1).winner).toBeNull()
      await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })

      const unknown = await post(
        `/raffles/${r.id}/rounds/00000000-0000-4000-8000-000000000000/void`,
        { reason: 'other' },
      ).expect(404)
      expect(unknown.body.error.message).toBe('Round not found')
      await post(`/raffles/${r.id}/rounds/${round.id}/void`, { reason: 'nope' }).expect(400)
    })

    it('empty wheel answers businessRule', async () => {
      const r = await liveRaffle(2)
      await goLive(r.id)
      await spin(r.id, { mode: 'live', kind: 'elimination' })
      await next(r.id)
      const last = await spin(r.id, { mode: 'live', kind: 'elimination' })
      expect(last.poolCount).toBe(0)
      await next(r.id)
      const empty = await spinReq(r.id, { mode: 'live', kind: 'elimination' }).expect(422)
      expect(empty.body.error.messageKey).toBe('raffle.pool_empty')

      const none = await createRaffle(raffleBody([await event()]))
      await goLive(none)
      const first = await spinReq(none, { mode: 'live', kind: 'elimination' }).expect(422)
      expect(first.body.error.messageKey).toBe('raffle.pool_empty')
      const detail = (await get(`/raffles/${none}`).expect(200)).body.data
      expect(detail.frozenAt).toBeNull()
    })

    it('rehearsal and live pools are independent', async () => {
      const r = await liveRaffle(3)
      const { round } = await spin(r.id, { mode: 'rehearsal', kind: 'elimination' })
      expect((await live(r.id, 'rehearsal')).pool).not.toContain(round.ticketNumber)
      expect((await live(r.id, 'live')).pool).toContain(round.ticketNumber)
      expect((await live(r.id, 'live')).pool).toHaveLength(3)
    })

    it('non-admin gets 403 on the live routes', async () => {
      const r = await liveRaffle(1)
      for (const user of [operator, customer]) {
        await get(`/raffles/${r.id}/live`, user).expect(403)
        await patch(`/raffles/${r.id}/stage`, { showWinners: true }, user).expect(403)
        await post(
          `/raffles/${r.id}/rounds`,
          { mode: 'rehearsal', kind: 'elimination' },
          user,
        ).expect(403)
        await del(`/raffles/${r.id}/rounds?mode=rehearsal`, user).expect(403)
        await post(`/raffles/${r.id}/remote/heartbeat`, {}, user).expect(403)
        await get(`/raffles/${r.id}/winners`, user).expect(403)
        await get(`/raffles/${r.id}/record`, user).expect(403)
        await post(`/raffles/${r.id}/close`, {}, user).expect(403)
      }
    })
  })

  // ─── TIT-126 · winners, follow-up, close, record ─────────────────────────

  describe('winners and follow-up', () => {
    /** A raffle already frozen with a live win on the first prize. */
    async function wonRaffle() {
      const r = await liveRaffle(3)
      await goLive(r.id)
      const { round } = await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      await next(r.id)
      return { ...r, round }
    }

    const winners = async (id: string) =>
      (await get(`/raffles/${id}/winners`).expect(200)).body.data

    it('winners list one row per prize with contact', async () => {
      const r = await wonRaffle()
      const ticket = await prisma.raffleTicket.findFirstOrThrow({
        where: { raffle_id: r.id, number: r.round.ticketNumber },
      })
      await prisma.order.update({ where: { id: ticket.order_id }, data: { bib_number: '123' } })

      const rows = await winners(r.id)
      expect(rows).toHaveLength(2)
      expect(rows[0]).toEqual({
        prize: { id: r.p1, position: 1, name: 'Bicicleta', photoUrl: null, status: 'to_contact' },
        winner: {
          roundId: r.round.id,
          roundSeq: 1,
          wonAt: expect.any(String),
          ticketNumber: r.round.ticketNumber,
          firstName: ticket.first_name,
          lastName: ticket.last_name,
          place: null,
          eventName: ticket.event_name,
          email: ticket.email,
          phone: ticket.phone,
          bibNumber: '123',
          photoUrl: r.round.photoUrl,
          photoFilename: expect.any(String),
          paidAt: ticket.effective_at.toISOString(),
          ticketNumbers: [r.round.ticketNumber],
          deadlineAt: r.round.deadlineAt,
          respondedAt: null,
          isAlternate: false,
          alternateRank: null,
        },
        alternates: [],
        released: [],
        response: { window: 'during_live', minutes: 10, alternatesPerPrize: 0 },
        notes: [],
      })
      expect(Date.parse(r.round.deadlineAt) - Date.parse(r.round.createdAt)).toBe(10 * 60_000)
      expect(ticket.email).toMatch(/@x\.ec$/)
      expect(rows[1]).toMatchObject({ prize: { id: r.p2, position: 2 }, winner: null })
    })

    it('winner ticket numbers are every number of that person, sorted', async () => {
      const e = await event()
      const u = await buyer()
      await order({ userId: u, eventId: e, photos: 3, paidAt: '2031-03-02T15:00:00Z' })
      const id = await createRaffle(raffleBody([e], { ticketMode: 'per_photo' }))
      const p1 = (await get(`/raffles/${id}`).expect(200)).body.data.prizes[0].id
      await goLive(id)
      const { round } = await spin(id, { mode: 'live', kind: 'prize', prizeId: p1 })
      const [row] = await winners(id)
      expect(row.winner.ticketNumbers).toEqual([1, 2, 3])
      expect(row.winner.ticketNumbers).toContain(round.ticketNumber)
    })

    it('every round points at one photo of its ticket, whatever the ticket mode', async () => {
      const e = await event()
      const u = await buyer()
      const slugsOf = async (orderId: string) =>
        (
          await prisma.orderItem.findMany({
            where: { order_id: orderId },
            select: { photo: { select: { public_slug: true } } },
          })
        ).map((item) => item.photo.public_slug)
      const slugOf = (url: string) => /\/gallery\/(.+)\.jpg$/.exec(url)?.[1]
      const first = await order({
        userId: u,
        eventId: e,
        photos: 3,
        paidAt: '2031-03-02T15:00:00Z',
      })
      const second = await order({
        userId: u,
        eventId: e,
        photos: 2,
        paidAt: '2031-03-03T15:00:00Z',
      })
      const firstSlugs = await slugsOf(first)
      const allSlugs = [...firstSlugs, ...(await slugsOf(second))]
      const spinOnce = async (ticketMode: string) => {
        const id = await createRaffle(raffleBody([e], { ticketMode }))
        const { round } = await spin(id, { mode: 'rehearsal', kind: 'elimination' })
        return { id, round }
      }

      // By photo: the photo is the ticket.
      const byPhoto = await spinOnce('per_photo')
      expect(allSlugs).toContain(slugOf(byPhoto.round.photoUrl))
      const live = (await get(`/raffles/${byPhoto.id}/live`).expect(200)).body.data
      expect(live.rounds[0].photoUrl).toBe(byPhoto.round.photoUrl)

      // By order: one photo of the winning order, never of another order of the same person.
      const byOrder = await createRaffle(raffleBody([e], { ticketMode: 'per_order' }))
      const orderLive = (await get(`/raffles/${byOrder}/live`).expect(200)).body.data
      expect(orderLive.ticketCount).toBe(2)
      const orderRound = (await spin(byOrder, { mode: 'rehearsal', kind: 'elimination' })).round
      const ownSlugs = orderRound.ticketNumber === 1 ? firstSlugs : await slugsOf(second)
      expect(ownSlugs).toContain(slugOf(orderRound.photoUrl))

      // By person: one photo among every order of that person.
      const byPerson = await spinOnce('per_person')
      expect(allSlugs).toContain(slugOf(byPerson.round.photoUrl))
    })

    it('status change adds a status note', async () => {
      const r = await wonRaffle()
      const res = await patch(`/raffles/${r.id}/prizes/${r.p1}/status`, {
        status: 'contacted',
      }).expect(200)
      expect(res.body.data).toEqual({ id: r.p1, status: 'contacted' })
      expect(res.body.meta.message).toBe('Prize updated successfully')

      const [row] = await winners(r.id)
      expect(row.prize.status).toBe('contacted')
      expect(row.notes).toEqual([
        {
          id: expect.any(String),
          text: 'contacted',
          isStatusChange: true,
          createdAt: expect.any(String),
          authorName: expect.any(String),
        },
      ])
      expect(row.notes[0].authorName).not.toBe('')

      await patch(`/raffles/${r.id}/prizes/${r.p1}/status`, { status: 'contacted' }).expect(200)
      expect((await winners(r.id))[0].notes).toHaveLength(1)
      await patch(`/raffles/${r.id}/prizes/${r.p1}/status`, { status: 'lost' }).expect(400)
    })

    it('voiding a live winner resets the prize follow-up to to_contact', async () => {
      const r = await wonRaffle()
      await patch(`/raffles/${r.id}/prizes/${r.p1}/status`, { status: 'contacted' }).expect(200)
      await post(`/raffles/${r.id}/rounds/${r.round.id}/void`, { reason: 'not_eligible' }).expect(
        200,
      )

      const row = (await winners(r.id)).find((w: { prize: { id: string } }) => w.prize.id === r.p1)
      expect(row.prize.status).toBe('to_contact')
      expect(row.winner).toBeNull()
      expect(row.notes.at(-1)).toMatchObject({ text: 'to_contact', isStatusChange: true })
      const note = await prisma.rafflePrizeNote.findFirstOrThrow({
        where: { prize_id: r.p1, text: 'to_contact' },
      })
      expect(note.created_by_id).toBe(admin.userId)

      // Already to_contact: voiding the next winner adds no second note.
      const again = await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      await post(`/raffles/${r.id}/rounds/${again.round.id}/void`, { reason: 'other' }).expect(200)
      expect(
        await prisma.rafflePrizeNote.count({ where: { prize_id: r.p1, is_status_change: true } }),
      ).toBe(2)
    })

    it('status on a prize without winner', async () => {
      const r = await wonRaffle()
      const res = await patch(`/raffles/${r.id}/prizes/${r.p2}/status`, {
        status: 'contacted',
      }).expect(422)
      expect(res.body.error.messageKey).toBe('raffle.prize_without_winner')
      const foreign = await patch(
        `/raffles/${r.id}/prizes/00000000-0000-4000-8000-000000000000/status`,
        { status: 'contacted' },
      ).expect(404)
      expect(foreign.body.error.message).toBe('Prize not found')
    })

    it('free note', async () => {
      const r = await wonRaffle()
      await patch(`/raffles/${r.id}/prizes/${r.p1}/status`, { status: 'contacted' }).expect(200)
      const res = await post(`/raffles/${r.id}/prizes/${r.p1}/notes`, {
        text: '  Le escribí por WhatsApp  ',
      }).expect(201)
      expect(res.body.data).toEqual({
        id: expect.any(String),
        text: 'Le escribí por WhatsApp',
        isStatusChange: false,
        createdAt: expect.any(String),
        authorName: expect.any(String),
      })
      const notes = (await winners(r.id))[0].notes
      expect(notes.map((n: { text: string }) => n.text)).toEqual([
        'contacted',
        'Le escribí por WhatsApp',
      ])
      await post(`/raffles/${r.id}/prizes/${r.p1}/notes`, { text: '   ' }).expect(400)
    })

    it('follow-up stays open after close', async () => {
      const r = await wonRaffle()
      await post(`/raffles/${r.id}/close`, {}).expect(200)
      await patch(`/raffles/${r.id}/prizes/${r.p1}/status`, { status: 'delivered' }).expect(200)
      await post(`/raffles/${r.id}/prizes/${r.p1}/notes`, { text: 'Entregado' }).expect(201)
      const [row] = await winners(r.id)
      expect(row.prize.status).toBe('delivered')
      expect(row.notes).toHaveLength(2)
    })
  })

  describe('close and record', () => {
    const record = async (id: string) => (await get(`/raffles/${id}/record`).expect(200)).body.data

    it('closing deletes rehearsal and blocks the wheel', async () => {
      const r = await liveRaffle(3)
      const { round } = await spin(r.id, { mode: 'rehearsal', kind: 'elimination' })
      await fakeRound(r.id, 'rehearsal', 2, 3)

      const res = await post(`/raffles/${r.id}/close`, {}).expect(200)
      expect(Date.parse(res.body.data.closedAt)).toBeGreaterThan(Date.now() - 60_000)
      expect((await live(r.id, 'rehearsal')).rounds).toEqual([])
      expect((await live(r.id)).stage.resultRoundId).toBeNull()

      const refused = [
        await spinReq(r.id, { mode: 'rehearsal', kind: 'elimination' }),
        await post(`/raffles/${r.id}/rounds/${round.id}/void`, { reason: 'other' }),
        await stage(r.id, { showWinners: true }),
        await del(`/raffles/${r.id}/rounds?mode=rehearsal`),
        await post(`/raffles/${r.id}/close`, {}),
      ]
      for (const x of refused) {
        expect(x.status).toBe(409)
        expect(x.body.error.messageKey).toBe('raffle.closed')
      }

      const detail = (await get(`/raffles/${r.id}`).expect(200)).body.data
      expect(detail).toMatchObject({ status: 'closed', editable: false })
      expect((await live(r.id)).closed).toBe(true)
    })

    it('close without live spins and with prizes lacking winners', async () => {
      const r = await liveRaffle(2)
      await post(`/raffles/${r.id}/close`, {}).expect(200)
      const body = await record(r.id)
      expect(body).toMatchObject({ rounds: [], tickets: [], winners: [] })
      expect(body.raffle).toMatchObject({ id: r.id, frozenAt: null, ticketMode: 'per_order' })
      expect(body.raffle.closedAt).not.toBeNull()
    })

    it('record lists frozen tickets, live rounds with void reasons, winners', async () => {
      const r = await liveRaffle(3)
      await goLive(r.id)
      const voided = await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      await post(`/raffles/${r.id}/rounds/${voided.round.id}/void`, {
        reason: 'other',
        note: 'Se cortó la transmisión',
      }).expect(200)
      const valid = await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      await next(r.id)
      await post(`/raffles/${r.id}/close`, {}).expect(200)

      const body = await record(r.id)
      const detail = (await get(`/raffles/${r.id}`).expect(200)).body.data
      expect(body.raffle).toEqual({
        id: r.id,
        name: 'Sorteo de prueba',
        scheduledAt: '2031-04-06T01:00:00.000Z',
        frozenAt: detail.frozenAt,
        closedAt: detail.closedAt,
        ...MARCH,
        allEvents: false,
        eventNames: [expect.any(String)],
        includeGifted: false,
        ticketMode: 'per_order',
        response: { window: 'during_live', minutes: 10, alternatesPerPrize: 0 },
      })
      expect(body.tickets.map((t: { number: number }) => t.number)).toEqual([1, 2, 3])
      expect(body.tickets[0]).toEqual({
        number: 1,
        firstName: 'Persona1',
        lastName: 'Prueba',
        place: null,
        eventName: expect.any(String),
        effectiveAt: '2031-03-02T15:00:00.000Z',
        gifted: false,
      })
      expect(body.rounds).toHaveLength(2)
      expect(body.rounds[0]).toMatchObject({
        seq: 1,
        kind: 'prize',
        prizePosition: 1,
        prizeName: 'Bicicleta',
        ticketNumber: voided.round.ticketNumber,
        voidReason: 'other',
        voidNote: 'Se cortó la transmisión',
      })
      expect(body.rounds[0].voidedAt).not.toBeNull()
      expect(body.rounds[1]).toMatchObject({ seq: 2, voidedAt: null, voidReason: null })
      expect(body.winners).toEqual([
        {
          prizePosition: 1,
          prizeName: 'Bicicleta',
          ticketNumber: valid.round.ticketNumber,
          firstName: valid.round.firstName,
          lastName: valid.round.lastName,
          place: null,
          photoFilename: expect.any(String),
          isAlternate: false,
        },
      ])
    })

    it('record payload has no contact fields', async () => {
      const r = await liveRaffle(3)
      await goLive(r.id)
      await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      const body = await record(r.id)
      expect(body.tickets).toHaveLength(3)
      expect(body.winners).toHaveLength(1)
      noContact(body)
    })
  })

  // ─── Addendum 23-dic · if the winner does not reply ──────────────────────

  describe('if the winner does not reply', () => {
    const AFTER = { responseWindow: 'after_live', responseMinutes: 120, alternatesPerPrize: 2 }

    /** `people` buyers with `each` paid orders apiece (one ticket per order). */
    async function peopleRaffle(people: number, each: number, extra: object = {}) {
      const e = await event()
      let day = 2
      for (let i = 0; i < people; i++) {
        const u = await buyer(`Persona${i + 1}`, 'Prueba')
        for (let k = 0; k < each; k++) {
          await order({
            userId: u,
            eventId: e,
            paidAt: `2031-03-${String(day++).padStart(2, '0')}T15:00:00Z`,
            snap: { email: `p${i + 1}@x.ec`, phone: `09900000${i + 1}` },
          })
        }
      }
      const id = await createRaffle(raffleBody([e], extra))
      const prizes = (await get(`/raffles/${id}`).expect(200)).body.data.prizes as { id: string }[]
      return { id, p1: prizes[0].id, p2: prizes[1].id }
    }

    const respond = (id: string, roundId: string) =>
      post(`/raffles/${id}/rounds/${roundId}/respond`, {})
    const release = (id: string, roundId: string) =>
      post(`/raffles/${id}/rounds/${roundId}/release`, {})
    /** The holder's time runs out. */
    const expire = (roundId: string) =>
      prisma.raffleRound.update({
        where: { id: roundId },
        data: { deadline_at: new Date(Date.now() - 1000) },
      })
    const winners = async (id: string) =>
      (await get(`/raffles/${id}/winners`).expect(200)).body.data
    const expectKey = (res: { body: { error: { messageKey: string } } }, key: string) =>
      expect(res.body.error.messageKey).toBe(key)

    it('create with each window; invalid combinations are refused', async () => {
      const e = await event()
      const detail = async (id: string) => (await get(`/raffles/${id}`).expect(200)).body.data

      const byDefault = await createRaffle(raffleBody([e]))
      expect((await detail(byDefault)).response).toEqual({
        window: 'during_live',
        minutes: 10,
        alternatesPerPrize: 0,
      })
      const during = await createRaffle(
        raffleBody([e], {
          responseWindow: 'during_live',
          responseMinutes: 30,
          alternatesPerPrize: 0,
        }),
      )
      expect((await detail(during)).response).toEqual({
        window: 'during_live',
        minutes: 30,
        alternatesPerPrize: 0,
      })
      const after = await createRaffle(
        raffleBody([e], {
          responseWindow: 'after_live',
          responseMinutes: 43_200,
          alternatesPerPrize: 1,
        }),
      )
      expect((await detail(after)).response).toEqual({
        window: 'after_live',
        minutes: 43_200,
        alternatesPerPrize: 1,
      })

      const invalid = [
        { responseWindow: 'during_live', responseMinutes: 10, alternatesPerPrize: 1 },
        { responseWindow: 'during_live', responseMinutes: 181, alternatesPerPrize: 0 },
        { responseWindow: 'after_live', responseMinutes: 59, alternatesPerPrize: 1 },
        { responseWindow: 'after_live', responseMinutes: 120, alternatesPerPrize: 0 },
        // Switching window alone keeps 10 minutes and no alternates: not a valid after_live.
        { responseWindow: 'after_live' },
      ]
      for (const rules of invalid) {
        expectKey(
          await post('/raffles', raffleBody([e], rules)).expect(400),
          'raffle.invalid_response_rules',
        )
      }
      // Malformed fields fail the DTO itself.
      await post('/raffles', raffleBody([e], { ...AFTER, alternatesPerPrize: 3 })).expect(400)
      await post('/raffles', raffleBody([e], { responseMinutes: 1.5 })).expect(400)
      await post('/raffles', raffleBody([e], { responseWindow: 'never' })).expect(400)

      // Edit: fields left out keep the stored rules; a bad combination is refused.
      expectKey(
        await patch(`/raffles/${during}`, raffleBody([e], { responseWindow: 'after_live' })).expect(
          400,
        ),
        'raffle.invalid_response_rules',
      )
      await patch(`/raffles/${during}`, raffleBody([e], { responseMinutes: 15 })).expect(200)
      expect((await detail(during)).response).toEqual({
        window: 'during_live',
        minutes: 15,
        alternatesPerPrize: 0,
      })
      await patch(`/raffles/${during}`, raffleBody([e], AFTER)).expect(200)
      expect((await detail(during)).response).toEqual({
        window: 'after_live',
        minutes: 120,
        alternatesPerPrize: 2,
      })
    })

    it('during_live: release only after the deadline, then the prize is spun again', async () => {
      const r = await peopleRaffle(3, 2, { responseMinutes: 5 })
      await goLive(r.id)
      const { round } = await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      expect(Date.parse(round.deadlineAt) - Date.parse(round.createdAt)).toBe(5 * 60_000)
      expect(round).toMatchObject({ respondedAt: null, releasedAt: null, releaseReason: null })
      expect((await live(r.id)).prizes[0].winner).toEqual({
        roundId: round.id,
        ticketNumber: round.ticketNumber,
        firstName: round.firstName,
        lastName: round.lastName,
        place: null,
        deadlineAt: round.deadlineAt,
        respondedAt: null,
        isAlternate: false,
        alternateRank: null,
      })
      await next(r.id)
      await patch(`/raffles/${r.id}/prizes/${r.p1}/status`, { status: 'contacted' }).expect(200)

      expectKey(await release(r.id, round.id).expect(409), 'raffle.response_time_running')

      await expire(round.id)
      const res = await release(r.id, round.id).expect(200)
      expect(res.body.meta.message).toBeNull()
      expect(res.body.data.round).toMatchObject({ id: round.id, releaseReason: 'no_response' })
      expect(res.body.data.round.releasedAt).not.toBeNull()
      expect(res.body.data.promoted).toBeNull()
      expect(res.body.data.stage).toEqual({
        mode: 'live',
        prizeId: r.p1,
        kind: 'prize',
        showWinners: false,
        resultRoundId: null,
      })

      // The prize has nobody; every ticket of the released person left the wheel.
      const after = await live(r.id)
      expect(after.prizes[0].winner).toBeNull()
      expect(after.prizes[0].released).toEqual([
        {
          roundId: round.id,
          ticketNumber: round.ticketNumber,
          firstName: round.firstName,
          lastName: round.lastName,
          releasedAt: res.body.data.round.releasedAt,
        },
      ])
      const released = await prisma.raffleRound.findUniqueOrThrow({ where: { id: round.id } })
      const theirTickets = await prisma.raffleTicket.findMany({
        where: { raffle_id: r.id, user_id: released.user_id },
      })
      expect(theirTickets).toHaveLength(2)
      for (const t of theirTickets) expect(after.pool).not.toContain(t.number)
      expect(after.pool).toHaveLength(4)
      const detail = (await get(`/raffles/${r.id}`).expect(200)).body.data
      expect(detail.prizes[0]).toMatchObject({ hasWinner: false, status: 'to_contact' })

      // Spun again on air: the unique index lets a new winner in, never the released person.
      const again = await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      expect(theirTickets.map((t) => t.number)).not.toContain(again.round.ticketNumber)
      const [row] = await winners(r.id)
      expect(row.winner).toMatchObject({ roundId: again.round.id, isAlternate: false })
      expect(row.released.map((x: { roundId: string }) => x.roundId)).toEqual([round.id])

      expectKey(await release(r.id, round.id).expect(409), 'raffle.not_holder')
      expectKey(
        await post(`/raffles/${r.id}/rounds/${round.id}/void`, { reason: 'other' }).expect(409),
        'raffle.round_released',
      )
      // On air only: a closed raffle cannot re-spin, so it cannot release either.
      await next(r.id)
      await expire(again.round.id)
      await post(`/raffles/${r.id}/close`, {}).expect(200)
      expectKey(await release(r.id, again.round.id).expect(409), 'raffle.closed')
    })

    it('respond after the deadline works and sets the status contacted', async () => {
      const r = await peopleRaffle(3, 1)
      await goLive(r.id)
      const elimination = await spin(r.id, { mode: 'live', kind: 'elimination' })
      await next(r.id)
      const { round } = await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      await next(r.id)
      await expire(round.id)

      const res = await respond(r.id, round.id).expect(200)
      expect(res.body.meta.message).toBeNull()
      expect(res.body.data.round.id).toBe(round.id)
      expect(res.body.data.round.respondedAt).not.toBeNull()
      const [row] = await winners(r.id)
      expect(row.prize.status).toBe('contacted')
      expect(row.winner.respondedAt).toBe(res.body.data.round.respondedAt)
      expect(row.notes.at(-1)).toMatchObject({ text: 'contacted', isStatusChange: true })

      expectKey(await respond(r.id, round.id).expect(409), 'raffle.already_responded')
      expectKey(await release(r.id, round.id).expect(409), 'raffle.already_responded')
      expectKey(await respond(r.id, elimination.round.id).expect(409), 'raffle.not_holder')
      await respond(r.id, '00000000-0000-4000-8000-000000000000').expect(404)

      // Follow-up stays open after closing; a status already past to_contact is kept.
      const other = await peopleRaffle(2, 1)
      await goLive(other.id)
      const won = await spin(other.id, { mode: 'live', kind: 'prize', prizeId: other.p1 })
      await next(other.id)
      await patch(`/raffles/${other.id}/prizes/${other.p1}/status`, { status: 'confirmed' }).expect(
        200,
      )
      await post(`/raffles/${other.id}/close`, {}).expect(200)
      await respond(other.id, won.round.id).expect(200)
      expect((await winners(other.id))[0].prize.status).toBe('confirmed')
    })

    it('alternates are only for after_live, after a winner', async () => {
      const during = await peopleRaffle(3, 1)
      await goLive(during.id)
      expectKey(
        await spinReq(during.id, { mode: 'live', kind: 'alternate', prizeId: during.p1 }).expect(
          409,
        ),
        'raffle.no_alternates',
      )

      const after = await peopleRaffle(3, 1, AFTER)
      await goLive(after.id)
      expectKey(
        await spinReq(after.id, { mode: 'live', kind: 'alternate', prizeId: after.p1 }).expect(422),
        'raffle.prize_without_winner',
      )
      await spinReq(after.id, { mode: 'live', kind: 'alternate' }).expect(400)
    })

    it('manual: no deadline, no alternates, the prize is never released', async () => {
      const MANUAL = { responseWindow: 'manual', alternatesPerPrize: 0 }
      const r = await peopleRaffle(3, 1, MANUAL)
      const detail = (await get(`/raffles/${r.id}`).expect(200)).body.data
      expect(detail.response).toMatchObject({ window: 'manual', alternatesPerPrize: 0 })

      await goLive(r.id)
      const { round } = await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      expect(round.deadlineAt).toBeNull()
      expectKey(await release(r.id, round.id).expect(409), 'raffle.no_response_deadline')
      await next(r.id)
      expectKey(
        await spinReq(r.id, { mode: 'live', kind: 'alternate', prizeId: r.p1 }).expect(409),
        'raffle.no_alternates',
      )
      expect((await live(r.id)).prizes[0].winner).toMatchObject({
        roundId: round.id,
        deadlineAt: null,
      })

      // Alternates make no sense without a deadline.
      const e = await event()
      await post('/raffles', raffleBody([e], { ...MANUAL, alternatesPerPrize: 1 })).expect(400)
    })

    it('after_live: alternates up to the limit, release passes the prize on, also after close', async () => {
      const r = await peopleRaffle(5, 1, AFTER)
      await goLive(r.id)
      const won = (await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })).round
      expect(Date.parse(won.deadlineAt) - Date.parse(won.createdAt)).toBe(120 * 60_000)
      await next(r.id)
      await stage(r.id, { kind: 'alternate' }).expect(200)
      const alt1 = (await spin(r.id, { mode: 'live', kind: 'alternate', prizeId: r.p1 })).round
      expect(alt1).toMatchObject({ kind: 'alternate', prizeId: r.p1, deadlineAt: null })
      await next(r.id)
      const alt2 = (await spin(r.id, { mode: 'live', kind: 'alternate', prizeId: r.p1 })).round
      await next(r.id)
      expectKey(
        await spinReq(r.id, { mode: 'live', kind: 'alternate', prizeId: r.p1 }).expect(409),
        'raffle.alternates_full',
      )
      // An alternate's ticket leaves the wheel; the winner holds until the prize passes on.
      expectKey(
        await spinReq(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 }).expect(409),
        'raffle.prize_has_winner',
      )

      const onAir = await live(r.id)
      expect(onAir.response).toEqual({ window: 'after_live', minutes: 120, alternatesPerPrize: 2 })
      expect(onAir.pool).toHaveLength(2)
      expect(onAir.prizes[0].winner).toMatchObject({ roundId: won.id, isAlternate: false })
      expect(onAir.prizes[0].alternates).toEqual([
        {
          roundId: alt1.id,
          rank: 1,
          ticketNumber: alt1.ticketNumber,
          firstName: alt1.firstName,
          lastName: alt1.lastName,
          place: null,
        },
        expect.objectContaining({ roundId: alt2.id, rank: 2 }),
      ])
      noContact(onAir)
      const [before] = await winners(r.id)
      expect(before.winner.email).toMatch(/@x\.ec$/)
      noContact(before.alternates)
      expect(before.response).toEqual(onAir.response)

      // Before the deadline only an undeliverable prize may pass on.
      expectKey(await release(r.id, won.id).expect(409), 'raffle.response_time_running')
      await patch(`/raffles/${r.id}/prizes/${r.p1}/status`, { status: 'undeliverable' }).expect(200)
      const passed = (await release(r.id, won.id).expect(200)).body.data
      expect(passed.promoted).toMatchObject({ id: alt1.id, kind: 'alternate' })
      const promotedDeadline = Date.parse(passed.promoted.deadlineAt)
      expect(promotedDeadline).toBeGreaterThan(Date.now() + 119 * 60_000)
      expect(promotedDeadline).toBeLessThanOrEqual(Date.now() + 120 * 60_000)
      expect(passed.stage).toMatchObject({ prizeId: r.p1, kind: 'alternate' })

      const [row] = await winners(r.id)
      expect(row.prize.status).toBe('to_contact')
      expect(row.winner).toMatchObject({
        roundId: alt1.id,
        isAlternate: true,
        alternateRank: 1,
        deadlineAt: passed.promoted.deadlineAt,
        respondedAt: null,
      })
      expect(row.winner.email).toMatch(/@x\.ec$/)
      expect(
        row.alternates.map((a: { roundId: string; rank: number }) => [a.roundId, a.rank]),
      ).toEqual([[alt2.id, 2]])
      noContact(row.alternates)
      noContact(row.released)
      expect(row.released.map((x: { roundId: string }) => x.roundId)).toEqual([won.id])
      expect(row.notes.slice(-2)).toEqual([
        expect.objectContaining({ text: 'to_contact', isStatusChange: true }),
        expect.objectContaining({
          text: `${won.firstName} ${won.lastName} no respondió · pasa al suplente 1`,
          isStatusChange: false,
        }),
      ])
      expect((await live(r.id)).prizes[0].winner).toMatchObject({
        roundId: alt1.id,
        isAlternate: true,
        alternateRank: 1,
      })

      // After closing, the follow-up goes on: alternate 1 does not reply either.
      await post(`/raffles/${r.id}/close`, {}).expect(200)
      expectKey(await release(r.id, alt1.id).expect(409), 'raffle.response_time_running')
      await expire(alt1.id)
      const second = (await release(r.id, alt1.id).expect(200)).body.data
      expect(second.promoted).toMatchObject({ id: alt2.id })

      const rec = (await get(`/raffles/${r.id}/record`).expect(200)).body.data
      expect(rec.raffle.response).toEqual(onAir.response)
      expect(rec.winners).toEqual([
        {
          prizePosition: 1,
          prizeName: 'Bicicleta',
          ticketNumber: alt2.ticketNumber,
          firstName: alt2.firstName,
          lastName: alt2.lastName,
          place: null,
          photoFilename: expect.any(String),
          isAlternate: true,
        },
      ])
      expect(
        rec.rounds.map((x: { kind: string; alternateRank: number | null }) => [
          x.kind,
          x.alternateRank,
        ]),
      ).toEqual([
        ['prize', null],
        ['alternate', 1],
        ['alternate', 2],
      ])
      expect(rec.rounds[0]).toMatchObject({ releaseReason: 'no_response', respondedAt: null })
      expect(rec.rounds[1].releasedAt).not.toBeNull()
      expect(rec.rounds[2].releasedAt).toBeNull()
      noContact(rec)

      // Nobody left: the prize ends without a holder.
      await expire(alt2.id)
      const last = (await release(r.id, alt2.id).expect(200)).body.data
      expect(last.promoted).toBeNull()
      const [end] = await winners(r.id)
      expect(end.winner).toBeNull()
      expect(end.released).toHaveLength(3)
      expect(end.notes.at(-1).text).toBe(
        `${alt2.firstName} ${alt2.lastName} no respondió · no quedan suplentes`,
      )
    })

    it('void of an alternate round returns its ticket and frees the slot', async () => {
      const r = await peopleRaffle(4, 1, { ...AFTER, alternatesPerPrize: 1 })
      await goLive(r.id)
      await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })
      await next(r.id)
      const alt = (await spin(r.id, { mode: 'live', kind: 'alternate', prizeId: r.p1 })).round
      expect((await live(r.id)).pool).not.toContain(alt.ticketNumber)

      const voided = (
        await post(`/raffles/${r.id}/rounds/${alt.id}/void`, { reason: 'accidental' }).expect(200)
      ).body.data
      expect(voided.round).toMatchObject({
        id: alt.id,
        kind: 'alternate',
        voidReason: 'accidental',
      })
      expect(voided.stage.resultRoundId).toBeNull()
      const after = await live(r.id)
      expect(after.pool).toContain(alt.ticketNumber)
      expect(after.prizes[0].alternates).toEqual([])
      expect(after.prizes[0].winner).not.toBeNull()

      const again = (await spin(r.id, { mode: 'live', kind: 'alternate', prizeId: r.p1 })).round
      expect((await live(r.id)).prizes[0].alternates).toEqual([
        expect.objectContaining({ roundId: again.id, rank: 1 }),
      ])
    })

    it('voiding a promoted alternate passes the prize to the next one waiting', async () => {
      const r = await peopleRaffle(5, 1, AFTER)
      await goLive(r.id)
      const won = (await spin(r.id, { mode: 'live', kind: 'prize', prizeId: r.p1 })).round
      await next(r.id)
      const alt1 = (await spin(r.id, { mode: 'live', kind: 'alternate', prizeId: r.p1 })).round
      await next(r.id)
      const alt2 = (await spin(r.id, { mode: 'live', kind: 'alternate', prizeId: r.p1 })).round
      await next(r.id)
      await expire(won.id)
      await release(r.id, won.id).expect(200)
      await patch(`/raffles/${r.id}/prizes/${r.p1}/status`, { status: 'contacted' }).expect(200)

      await post(`/raffles/${r.id}/rounds/${alt1.id}/void`, { reason: 'not_eligible' }).expect(200)
      const [row] = await winners(r.id)
      expect(row.winner).toMatchObject({ roundId: alt2.id, isAlternate: true, alternateRank: 1 })
      const deadline = Date.parse(row.winner.deadlineAt)
      expect(deadline).toBeGreaterThan(Date.now() + 119 * 60_000)
      expect(deadline).toBeLessThanOrEqual(Date.now() + 120 * 60_000)
      expect(row.alternates).toEqual([])
      expect(row.prize.status).toBe('to_contact')
      expect(row.notes.at(-1)).toMatchObject({ text: 'to_contact', isStatusChange: true })
      expect(row.notes.some((n: { isStatusChange: boolean }) => !n.isStatusChange)).toBe(true)
      const freeNotes = row.notes.filter((n: { isStatusChange: boolean }) => !n.isStatusChange)
      expect(freeNotes).toHaveLength(1)

      // Voiding the last holder leaves the prize without one.
      await post(`/raffles/${r.id}/rounds/${alt2.id}/void`, { reason: 'other' }).expect(200)
      expect((await winners(r.id))[0].winner).toBeNull()
    })

    it('rehearsal runs the same rules and its reset deletes alternates too', async () => {
      const r = await peopleRaffle(4, 1, { ...AFTER, alternatesPerPrize: 1 })
      const won = (await spin(r.id, { mode: 'rehearsal', kind: 'prize', prizeId: r.p1 })).round
      await next(r.id)
      await spin(r.id, { mode: 'rehearsal', kind: 'alternate', prizeId: r.p1 })
      await next(r.id)
      await expire(won.id)
      const passed = (await release(r.id, won.id).expect(200)).body.data
      expect(passed.promoted).not.toBeNull()
      expect((await live(r.id, 'rehearsal')).prizes[0].winner).toMatchObject({ isAlternate: true })
      // Rehearsal never touches the live follow-up.
      expect((await winners(r.id))[0].notes).toEqual([])

      const reset = await del(`/raffles/${r.id}/rounds?mode=rehearsal`).expect(200)
      expect(reset.body.data.deleted).toBe(2)
      expect((await live(r.id, 'rehearsal')).prizes[0]).toMatchObject({
        winner: null,
        alternates: [],
        released: [],
      })
    })
  })

  // ─── TIT-130 · remote control heartbeat ──────────────────────────────────

  describe('remote heartbeat', () => {
    it('heartbeat marks the remote connected', async () => {
      const r = await liveRaffle(1)
      const res = await post(`/raffles/${r.id}/remote/heartbeat`, {}).expect(200)
      expect(Date.parse(res.body.data.seenAt)).toBeGreaterThan(Date.now() - 60_000)
      expect(res.body.meta.message).toBeNull()
      expect((await live(r.id)).remoteConnected).toBe(true)
    })

    it('remote counts as gone after 12 s', async () => {
      const r = await liveRaffle(1)
      await post(`/raffles/${r.id}/remote/heartbeat`, {}).expect(200)
      await prisma.raffle.update({
        where: { id: r.id },
        data: { remote_seen_at: new Date(Date.now() - 13_000) },
      })
      expect((await live(r.id)).remoteConnected).toBe(false)
    })

    it('heartbeat on a closed raffle', async () => {
      const r = await liveRaffle(1)
      await post(`/raffles/${r.id}/close`, {}).expect(200)
      const res = await post(`/raffles/${r.id}/remote/heartbeat`, {}).expect(409)
      expect(res.body.error.messageKey).toBe('raffle.closed')
    })
  })
})
