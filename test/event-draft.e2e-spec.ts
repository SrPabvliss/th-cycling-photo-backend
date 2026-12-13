import { randomBytes } from 'node:crypto'
import { CONSENT_TYPE, POLICY_VERSIONS } from '@auth/domain/constants/consent.constants'
import type { PrismaClient } from '@generated/prisma/client'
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
import { createAuthenticatedUser, type TestAuthUser } from './fixtures/factories/auth.factory'
import { ensurePaymentSystemUser } from './fixtures/factories/payment-system-user.factory'
import { createPhotoFixture } from './fixtures/factories/photo.factory'
import { createEventFixture } from './fixtures/factories/user.factory'

type EventSetup = {
  cover?: boolean
  published?: boolean
  status?: 'active' | 'completed' | 'archived'
  frozen?: boolean
}

/**
 * Events are born as drafts and go on public sale only once published. Events here are made with
 * the fixture plus direct writes, not `POST /events`, to avoid the heavy wizard payload.
 */
describe('Event draft and published state (e2e)', () => {
  let app: INestApplication<App>
  let prisma: PrismaService
  let buyer: TestAuthUser
  let staff: TestAuthUser
  let billingAccountId: string
  const eventIds: string[] = []
  const previewLinkIds: string[] = []
  const photoCategoryIds: number[] = []
  const sessionIds: string[] = []

  const db = () => prisma as unknown as PrismaClient
  const http = () => request(app.getHttpServer())
  const asBuyer = () => ({ Authorization: `Bearer ${buyer.token}` })
  const asStaff = () => ({ Authorization: `Bearer ${staff.token}` })

  /** An event with or without cover, draft or published, in the given status. */
  async function event(setup: EventSetup = {}): Promise<string> {
    const id = await createEventFixture(db())
    eventIds.push(id)
    await prisma.event.update({
      where: { id },
      data: {
        status: setup.status ?? 'active',
        deleted_at: setup.status === 'archived' ? new Date() : null,
        is_frozen: setup.frozen ?? false,
        frozen_at: setup.frozen ? new Date() : null,
        published_at: setup.published ? new Date() : null,
      },
    })
    if (setup.cover !== false) {
      await prisma.eventAsset.create({
        data: {
          event_id: id,
          asset_type: 'cover_image',
          storage_key: `cover/${id}`,
          public_slug: `c${randomBytes(10).toString('hex')}`,
        },
      })
    }
    return id
  }

  async function publishedAt(eventId: string): Promise<Date | null> {
    return (await prisma.event.findUniqueOrThrow({ where: { id: eventId } })).published_at
  }

  const publish = (id: string, headers = asStaff()) =>
    http().patch(`/api/v1/events/${id}/publish`).set(headers)
  const unpublish = (id: string, headers = asStaff()) =>
    http().patch(`/api/v1/events/${id}/unpublish`).set(headers)

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile()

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

    const jwt = moduleFixture.get(JwtService)
    buyer = await createAuthenticatedUser(db(), jwt, 'customer')
    staff = await createAuthenticatedUser(db(), jwt, 'admin')

    // What checkout asks of a buyer before it places any order: a profile with a country, a
    // billing account to invoice and consent to electronic invoicing.
    const ecuador = await prisma.country.findFirstOrThrow({ where: { iso_code: 'EC' } })
    await prisma.customerProfile.create({ data: { user_id: buyer.userId, country_id: ecuador.id } })
    const billingAccount = await prisma.billingAccount.create({
      data: {
        user_id: buyer.userId,
        id_type: 'national_id',
        id_number: '1710034065',
        legal_name: 'E2E Customer',
        email: 'e2e-billing@test.local',
        is_default: true,
      },
    })
    billingAccountId = billingAccount.id
    await prisma.userConsent.create({
      data: {
        user_id: buyer.userId,
        type: CONSENT_TYPE.ELECTRONIC_INVOICE,
        policy_version: POLICY_VERSIONS[CONSENT_TYPE.ELECTRONIC_INVOICE],
      },
    })
  })

  afterAll(async () => {
    const orders = await prisma.order.findMany({
      where: { user_id: buyer?.userId },
      select: { id: true },
    })
    const orderIds = orders.map((order) => order.id)
    await prisma.rikuchiyOutboxItem.deleteMany({ where: { order_id: { in: orderIds } } })
    await prisma.paymentTransactionOrder.deleteMany({ where: { order_id: { in: orderIds } } })
    await prisma.orderItem.deleteMany({ where: { order_id: { in: orderIds } } })
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } })

    const carts = await prisma.cart.findMany({
      where: { OR: [{ user_id: buyer?.userId }, { session_id: { in: sessionIds } }] },
    })
    await prisma.cartItem.deleteMany({ where: { cart_id: { in: carts.map((cart) => cart.id) } } })
    await prisma.cart.deleteMany({ where: { id: { in: carts.map((cart) => cart.id) } } })

    await prisma.previewLinkPhoto.deleteMany({ where: { preview_link_id: { in: previewLinkIds } } })
    await prisma.previewLink.deleteMany({ where: { id: { in: previewLinkIds } } })
    await prisma.eventPayoutMethod.deleteMany({ where: { event_id: { in: eventIds } } })
    await prisma.eventPhotoCategory.deleteMany({ where: { event_id: { in: eventIds } } })
    await prisma.photoCategory.deleteMany({ where: { id: { in: photoCategoryIds } } })
    await prisma.photo.deleteMany({ where: { event_id: { in: eventIds } } })
    await prisma.eventAsset.deleteMany({ where: { event_id: { in: eventIds } } })
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } })

    for (const user of [buyer, staff].filter(Boolean)) {
      await prisma.billingAccount.deleteMany({ where: { user_id: user.userId } })
      await prisma.customerProfile.deleteMany({ where: { user_id: user.userId } })
      await prisma.userConsent.deleteMany({ where: { user_id: user.userId } })
      await prisma.userRole.deleteMany({ where: { user_id: user.userId } })
      await prisma.user.deleteMany({ where: { id: user.userId } })
    }
    await app.close()
  })

  describe('publish and unpublish', () => {
    it('refuses to publish without a cover', async () => {
      const id = await event({ cover: false })

      const res = await publish(id).expect(422)

      expect(res.body.error.messageKey).toBe('event.cover_required_to_publish')
      expect(await publishedAt(id)).toBeNull()
    })

    it('publishes an event with a cover', async () => {
      const id = await event()

      const res = await publish(id).expect(200)

      expect(res.body.data).toEqual({ id })
      expect(await publishedAt(id)).toBeInstanceOf(Date)
    })

    it('refuses to publish twice', async () => {
      const id = await event({ published: true })

      const res = await publish(id).expect(422)

      expect(res.body.error.messageKey).toBe('event.already_published')
    })

    it('refuses to delete the cover while published', async () => {
      const id = await event({ published: true })

      const res = await http().delete(`/api/v1/events/${id}/assets/cover_image`).set(asStaff())

      expect(res.status).toBe(422)
      expect(res.body.error.messageKey).toBe('event.cover_required_while_published')
      expect(await prisma.eventAsset.count({ where: { event_id: id } })).toBe(1)
    })

    it('unpublishes a published event', async () => {
      const id = await event({ published: true })

      await unpublish(id).expect(200)

      expect(await publishedAt(id)).toBeNull()
    })

    it('refuses to unpublish a draft', async () => {
      const id = await event()

      const res = await unpublish(id).expect(422)

      expect(res.body.error.messageKey).toBe('event.not_published')
    })

    it('lets a frozen event be published and unpublished', async () => {
      const id = await event({ frozen: true })

      await publish(id).expect(200)
      expect(await publishedAt(id)).toBeInstanceOf(Date)

      await unpublish(id).expect(200)
      expect(await publishedAt(id)).toBeNull()
    })

    it('answers 404 when publishing an archived draft', async () => {
      const id = await event({ status: 'archived' })

      await publish(id).expect(404)

      expect(await publishedAt(id)).toBeNull()
    })

    it('keeps the draft or published state through archive and restore', async () => {
      const draft = await event()
      const published = await event({ published: true })

      for (const id of [draft, published]) {
        await http().patch(`/api/v1/events/${id}/archive`).set(asStaff()).expect(200)
        await http().patch(`/api/v1/events/${id}/restore`).set(asStaff()).expect(200)
      }

      expect(await publishedAt(draft)).toBeNull()
      expect(await publishedAt(published)).toBeInstanceOf(Date)
    })

    it.each(['publish', 'unpublish'])('answers 403 to a customer on %s', async (action) => {
      const id = await event({ published: action === 'unpublish' })

      await http().patch(`/api/v1/events/${id}/${action}`).set(asBuyer()).expect(403)

      expect(Boolean(await publishedAt(id))).toBe(action === 'unpublish')
    })
  })

  describe('unpublish on an archived event', () => {
    it('answers 404 and leaves published_at unchanged', async () => {
      const id = await event({ published: true, status: 'archived' })
      const before = await publishedAt(id)
      expect(before).toBeInstanceOf(Date)

      await unpublish(id).expect(404)

      expect(await publishedAt(id)).toEqual(before)
    })
  })

  describe('the admin list, detail and stats', () => {
    const runId = randomBytes(5).toString('hex')

    async function named(label: string, setup: EventSetup = {}): Promise<string> {
      const id = await event(setup)
      await prisma.event.update({ where: { id }, data: { name: `Draft ${runId} ${label}` } })
      return id
    }

    const listTab = (tab: string) =>
      http()
        .get('/api/v1/events')
        .set(asStaff())
        .query({ tab, search: runId, limit: 50 })
        .expect(200)
    const namesOf = (body: { data: { name: string }[] }) =>
      body.data.map((item) => item.name).sort()

    it('creates a draft through POST /events and moves it between tabs when published', async () => {
      const eventType = await prisma.eventType.findFirstOrThrow()
      const name = `Draft ${runId} created`

      const created = await http()
        .post('/api/v1/events')
        .set(asStaff())
        .send({
          name,
          startDate: '2026-09-01T00:00:00.000Z',
          endDate: '2026-09-02T00:00:00.000Z',
          eventTypeId: eventType.id,
          configuration: {
            publicName: 'Foto Draft E2E',
            whatsappNumber: '0991234567',
            payoutMethods: [
              {
                source: 'new',
                provider: 'bank_transfer',
                bankName: 'Banco Pichincha',
                accountNumber: '2100458899',
                accountType: 'ahorros',
                accountHolder: 'Andres Cepeda Mora',
                holderIdentification: '1712345678',
              },
            ],
          },
        })
        .expect(201)
      const { id, slug } = created.body.data as { id: string; slug: string }
      eventIds.push(id)

      expect(await publishedAt(id)).toBeNull()
      const draftDetail = await http().get(`/api/v1/events/${slug}`).set(asStaff()).expect(200)
      expect(draftDetail.body.data.publishedAt).toBeNull()
      expect(namesOf((await listTab('draft')).body)).toEqual([name])
      expect(namesOf((await listTab('published')).body)).toEqual([])
      expect((await listTab('draft')).body.data[0].alert).toBe('draft')

      await prisma.eventAsset.create({
        data: {
          event_id: id,
          asset_type: 'cover_image',
          storage_key: `cover/${id}`,
          public_slug: `c${randomBytes(10).toString('hex')}`,
        },
      })
      await publish(id).expect(200)

      const publishedDetail = await http().get(`/api/v1/events/${slug}`).set(asStaff()).expect(200)
      expect(typeof publishedDetail.body.data.publishedAt).toBe('string')
      expect(Number.isNaN(Date.parse(publishedDetail.body.data.publishedAt))).toBe(false)
      expect(namesOf((await listTab('draft')).body)).toEqual([])
      const published = await listTab('published')
      expect(namesOf(published.body)).toEqual([name])
      expect(typeof published.body.data[0].publishedAt).toBe('string')
      expect(published.body.data[0].alert).not.toBe('draft')
    })

    it('rejects the retired tab values', async () => {
      for (const tab of ['active', 'no_cover']) {
        await http().get('/api/v1/events').set(asStaff()).query({ tab }).expect(400)
      }
    })

    it('reports publishedEvents and the five tab counts consistently with the list', async () => {
      await named('published')
      await named('draft', { published: false })
      await named('frozen', { published: true, frozen: true })
      await named('archived', { published: true, status: 'archived' })
      // The three cases above rely on `event` leaving drafts unpublished unless told otherwise.
      const published = await prisma.event.findFirstOrThrow({
        where: { name: `Draft ${runId} published` },
      })
      await prisma.event.update({ where: { id: published.id }, data: { published_at: new Date() } })

      const res = await http()
        .get('/api/v1/events/stats')
        .set(asStaff())
        .query({ search: runId })
        .expect(200)

      expect(res.body.data).not.toHaveProperty('visibleEvents')
      expect(Object.keys(res.body.data.tabs).sort()).toEqual(
        ['all', 'archived', 'draft', 'frozen', 'published'].sort(),
      )
      // The "created" event of the first test shares the run id and is published by then.
      expect(res.body.data.tabs).toEqual({ all: 5, published: 3, draft: 1, frozen: 1, archived: 1 })
      expect(res.body.data.publishedEvents).toBe(3)
    })
  })

  describe('a draft is closed to the outside', () => {
    let draftId: string
    let draftSlug: string
    let draftName: string
    let draftPhotoId: string

    const previewLinkOf = async (eventId: string, photoId: string) => {
      const link = await prisma.previewLink.create({
        data: {
          token: randomBytes(32).toString('hex'),
          event_id: eventId,
          expires_at: new Date(Date.now() + 86_400_000),
          created_by_id: staff.userId,
          photos: { create: [{ photo_id: photoId }] },
        },
      })
      previewLinkIds.push(link.id)
      return link
    }

    /** An event on public sale that takes card, with one photo. */
    async function cardEvent(): Promise<{ eventId: string; photoId: string }> {
      const eventId = await event({ published: true })
      await prisma.eventPayoutMethod.create({
        data: {
          event_id: eventId,
          provider: 'payphone',
          mode: 'split_receiver',
          receiver_identifier: '0991234567',
        },
      })
      return { eventId, photoId: await createPhotoFixture(db(), eventId) }
    }

    const checkout = (eventId: string, method: 'card' | 'transfer') =>
      http()
        .post('/api/v1/cart/checkout')
        .set(asBuyer())
        .send({ items: [{ eventId }], method, billingAccountId })

    beforeAll(async () => {
      draftId = await event()
      const row = await prisma.event.findUniqueOrThrow({ where: { id: draftId } })
      draftSlug = row.slug
      draftName = row.name
      draftPhotoId = await createPhotoFixture(db(), draftId)
      const category = await prisma.photoCategory.create({
        data: { name: `Draft category ${randomBytes(4).toString('hex')}` },
      })
      photoCategoryIds.push(category.id)
      await prisma.eventPhotoCategory.create({
        data: { event_id: draftId, photo_category_id: category.id },
      })
    })

    it('is absent from the public list and its filters', async () => {
      const list = await http()
        .get('/api/v1/public/events')
        .query({ search: draftName })
        .expect(200)
      expect(list.body.data).toEqual([])

      const filters = await http()
        .get('/api/v1/public/events/filters')
        .query({ search: draftName })
        .expect(200)
      expect(JSON.stringify(filters.body.data)).not.toContain(draftName)
      for (const type of filters.body.data.eventTypes) expect(type.count).toBe(0)
    })

    it('is listed once published, as a control', async () => {
      const id = await event({ published: true })
      const { name } = await prisma.event.findUniqueOrThrow({ where: { id } })

      const list = await http().get('/api/v1/public/events').query({ search: name }).expect(200)

      expect(list.body.data).toHaveLength(1)

      const filters = await http()
        .get('/api/v1/public/events/filters')
        .query({ search: name })
        .expect(200)
      const counts = filters.body.data.eventTypes.map((type: { count: number }) => type.count)
      expect(counts).toContain(1)
    })

    it('answers 404 to its detail and its photos', async () => {
      await http().get(`/api/v1/public/events/${draftSlug}`).expect(404)
      await http().get(`/api/v1/public/events/${draftSlug}/photos`).expect(404)
    })

    it('refuses its photos in the cart with cart.event_not_available', async () => {
      const res = await http()
        .post('/api/v1/cart/items')
        .set(asBuyer())
        .send({ photoId: draftPhotoId })
        .expect(422)

      expect(res.body.error.messageKey).toBe('cart.event_not_available')
    })

    it('does not open its preview link nor sell from it', async () => {
      const link = await previewLinkOf(draftId, draftPhotoId)

      const opened = await http().get(`/api/v1/preview/${link.token}`).expect(422)
      expect(opened.body.error.messageKey).toBe('order.preview_not_available')

      const ordered = await http()
        .post(`/api/v1/preview/${link.token}/orders`)
        .set(asBuyer())
        .send({ photoIds: [draftPhotoId], method: 'transfer', billingAccountId })
        .expect(422)
      expect(ordered.body.error.messageKey).toBe('order.preview_not_available')
      expect(await prisma.order.count({ where: { event_id: draftId } })).toBe(0)
    })

    it('opens its preview link once the event is published', async () => {
      const id = await event({ published: true })
      const link = await previewLinkOf(id, await createPhotoFixture(db(), id))

      await http().get(`/api/v1/preview/${link.token}`).expect(200)
    })

    it('shows no assets nor photo categories to an anonymous caller or a customer', async () => {
      for (const headers of [{}, asBuyer()]) {
        const assets = await http().get(`/api/v1/events/${draftId}/assets`).set(headers).expect(200)
        expect(assets.body.data).toEqual([])

        const categories = await http()
          .get(`/api/v1/events/${draftId}/photo-categories`)
          .set(headers)
          .expect(200)
        expect(categories.body.data).toEqual([])
      }
    })

    it('shows its real assets and photo categories to staff', async () => {
      const assets = await http().get(`/api/v1/events/${draftId}/assets`).set(asStaff()).expect(200)
      expect(assets.body.data.map((asset: { assetType: string }) => asset.assetType)).toEqual([
        'cover_image',
      ])

      const categories = await http()
        .get(`/api/v1/events/${draftId}/photo-categories`)
        .set(asStaff())
        .expect(200)
      expect(categories.body.data).toHaveLength(1)
    })

    it('shows an archived event its real assets and photo categories to staff only', async () => {
      const id = await event({ status: 'archived' })
      const category = await prisma.photoCategory.create({
        data: { name: `Archived category ${randomBytes(4).toString('hex')}` },
      })
      photoCategoryIds.push(category.id)
      await prisma.eventPhotoCategory.create({
        data: { event_id: id, photo_category_id: category.id },
      })

      const assets = await http().get(`/api/v1/events/${id}/assets`).set(asStaff()).expect(200)
      expect(assets.body.data.map((asset: { assetType: string }) => asset.assetType)).toEqual([
        'cover_image',
      ])
      const categories = await http()
        .get(`/api/v1/events/${id}/photo-categories`)
        .set(asStaff())
        .expect(200)
      expect(categories.body.data).toHaveLength(1)

      for (const headers of [{}, asBuyer()]) {
        const hiddenAssets = await http()
          .get(`/api/v1/events/${id}/assets`)
          .set(headers)
          .expect(200)
        expect(hiddenAssets.body.data).toEqual([])
        const hiddenCategories = await http()
          .get(`/api/v1/events/${id}/photo-categories`)
          .set(headers)
          .expect(200)
        expect(hiddenCategories.body.data).toEqual([])
      }
    })

    it('shows assets and photo categories of a published event to anyone', async () => {
      const id = await event({ published: true })

      const assets = await http().get(`/api/v1/events/${id}/assets`).expect(200)

      expect(assets.body.data).toHaveLength(1)
    })

    it('stops an unpaid card order from being paid once its event is unpublished', async () => {
      const { eventId, photoId } = await cardEvent()
      await http().post('/api/v1/cart/items').set(asBuyer()).send({ photoId }).expect(201)
      const placed = await checkout(eventId, 'card').expect(201)
      const orderId: string = placed.body.data.orders[0].orderId

      await unpublish(eventId).expect(200)

      const intent = await http()
        .post('/api/v1/payments/intent')
        .set(asBuyer())
        .send({ orderIds: [orderId] })
        .expect(422)
      expect(intent.body.error.messageKey).toBe('payment.event_not_available')

      for (const method of ['card', 'transfer']) {
        const switched = await http()
          .patch('/api/v1/orders/payment-method')
          .set(asBuyer())
          .send({ orderIds: [orderId], method })
          .expect(422)
        expect(switched.body.error.messageKey).toBe('payment.event_not_available')
      }
      const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
      expect(order.status).toBe('draft')
    })

    it('lets staff confirm an order with a submitted transfer after its event is unpublished', async () => {
      const eventId = await event({ published: true })
      const photoId = await createPhotoFixture(db(), eventId)
      await http().post('/api/v1/cart/items').set(asBuyer()).send({ photoId }).expect(201)
      const placed = await checkout(eventId, 'transfer').expect(201)
      const orderId: string = placed.body.data.orders[0].orderId

      await unpublish(eventId).expect(200)

      await http().patch(`/api/v1/orders/${orderId}/confirm-payment`).set(asStaff()).expect(200)
      expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('paid')
    })
  })

  describe('cart', () => {
    type Who = { headers: Record<string, string>; sessionId?: string }

    const signedIn = (): Who => ({ headers: asBuyer() })
    const anonymous = (): Who => {
      const sessionId = `e2e-${randomBytes(8).toString('hex')}`
      sessionIds.push(sessionId)
      return { headers: {}, sessionId }
    }

    const addTo = (who: Who, photoId: string) =>
      http().post('/api/v1/cart/items').set(who.headers).send({ photoId, sessionId: who.sessionId })
    const readCart = async (who: Who): Promise<string[]> => {
      const res = await http()
        .get('/api/v1/cart')
        .set(who.headers)
        .query({ sessionId: who.sessionId })
        .expect(200)
      return res.body.data.map((group: { eventId: string }) => group.eventId)
    }
    /** Photos the cart holds right now, read from the table. */
    const liveItems = (who: Who) =>
      prisma.cartItem.count({
        where: {
          removed_at: null,
          cart: who.sessionId ? { session_id: who.sessionId } : { user_id: buyer.userId },
        },
      })
    const readNotices = async (who: Who) =>
      (
        await http()
          .get('/api/v1/cart/removal-notices')
          .set(who.headers)
          .query({ sessionId: who.sessionId })
          .expect(200)
      ).body.data
    const markSeen = (who: Who, eventId: string) =>
      http()
        .post('/api/v1/cart/removal-notices/seen')
        .set(who.headers)
        .send({ eventId, sessionId: who.sessionId })
    const checkout = (eventId: string) =>
      http()
        .post('/api/v1/cart/checkout')
        .set(asBuyer())
        .send({ items: [{ eventId }], method: 'transfer', billingAccountId })

    /** A published event with `count` photos, and its name. */
    async function publishedEvent(count: number) {
      const eventId = await event({ published: true })
      const photoIds: string[] = []
      for (let i = 0; i < count; i++) photoIds.push(await createPhotoFixture(db(), eventId))
      const { name } = await prisma.event.findUniqueOrThrow({ where: { id: eventId } })
      return { eventId, photoIds, name }
    }

    beforeEach(async () => {
      const carts = await prisma.cart.findMany({ where: { user_id: buyer.userId } })
      const ids = carts.map((cart) => cart.id)
      await prisma.cartItem.deleteMany({ where: { cart_id: { in: ids } } })
      await prisma.cart.deleteMany({ where: { id: { in: ids } } })
    })

    it('drops the photos of an unpublished event on the next read and keeps one notice until seen', async () => {
      const a = await publishedEvent(2)
      const b = await publishedEvent(1)
      const who = signedIn()
      for (const photoId of [...a.photoIds, ...b.photoIds]) await addTo(who, photoId).expect(201)

      await unpublish(a.eventId).expect(200)

      expect(await readCart(who)).toEqual([b.eventId])
      const expected = [{ eventId: a.eventId, eventName: a.name, photoCount: 2 }]
      expect(await readNotices(who)).toEqual(expected)
      expect(await readCart(who)).toEqual([b.eventId])
      expect(await readNotices(who)).toEqual(expected)

      await markSeen(who, a.eventId).expect(204)

      expect(await readNotices(who)).toEqual([])
      expect(await readCart(who)).toEqual([b.eventId])
      expect(await readNotices(who)).toEqual([])
    })

    it('answers 204 to the seen route when there is nothing to mark', async () => {
      const a = await publishedEvent(1)
      const who = signedIn()

      // No cart yet, unknown event, nothing retired, and the same call twice.
      await markSeen(anonymous(), a.eventId).expect(204)
      await addTo(who, a.photoIds[0]).expect(201)
      await markSeen(who, a.eventId).expect(204)
      await markSeen(who, '00000000-0000-4000-8000-000000000000').expect(204)
      await unpublish(a.eventId).expect(200)
      // Nothing is retired until the cart is read, so there is still nothing to mark.
      await markSeen(who, a.eventId).expect(204)
      expect(await readNotices(who)).toHaveLength(1)
      await markSeen(who, a.eventId).expect(204)
      await markSeen(who, a.eventId).expect(204)
      await markSeen(anonymous(), 'not-a-uuid').expect(400)

      expect(await readNotices(who)).toEqual([])
    })

    it('leaves the cart whole when an event is republished before the buyer comes back', async () => {
      const a = await publishedEvent(2)
      const who = signedIn()
      for (const photoId of a.photoIds) await addTo(who, photoId).expect(201)

      await unpublish(a.eventId).expect(200)
      await publish(a.eventId).expect(200)

      expect(await readCart(who)).toEqual([a.eventId])
      expect(await readNotices(who)).toEqual([])
    })

    it('brings back only the photo added again once the notice was closed, and notices only the new retirement', async () => {
      const a = await publishedEvent(2)
      const who = signedIn()
      for (const photoId of a.photoIds) await addTo(who, photoId).expect(201)
      await unpublish(a.eventId).expect(200)
      expect(await readNotices(who)).toEqual([
        { eventId: a.eventId, eventName: a.name, photoCount: 2 },
      ])
      await markSeen(who, a.eventId).expect(204)

      await publish(a.eventId).expect(200)
      // The buyer was told the photos left: they do not come back on their own.
      expect(await readCart(who)).toEqual([])
      await addTo(who, a.photoIds[0]).expect(201)

      expect(await readCart(who)).toEqual([a.eventId])
      expect(await liveItems(who)).toBe(1)
      expect(await readNotices(who)).toEqual([])

      await unpublish(a.eventId).expect(200)

      expect(await readCart(who)).toEqual([])
      expect(await readNotices(who)).toEqual([
        { eventId: a.eventId, eventName: a.name, photoCount: 1 },
      ])
    })

    it('never notices a photo the buyer removed by hand', async () => {
      const a = await publishedEvent(2)
      const who = signedIn()
      for (const photoId of a.photoIds) await addTo(who, photoId).expect(201)
      await http().delete(`/api/v1/cart/items/${a.photoIds[0]}`).set(who.headers).expect(200)

      await unpublish(a.eventId).expect(200)

      expect(await readNotices(who)).toEqual([
        { eventId: a.eventId, eventName: a.name, photoCount: 1 },
      ])
    })

    it('does the same for an anonymous cart held by its session', async () => {
      const a = await publishedEvent(2)
      const b = await publishedEvent(1)
      const who = anonymous()
      for (const photoId of [...a.photoIds, ...b.photoIds]) await addTo(who, photoId).expect(201)

      await unpublish(a.eventId).expect(200)

      expect(await readCart(who)).toEqual([b.eventId])
      expect(await readNotices(who)).toEqual([
        { eventId: a.eventId, eventName: a.name, photoCount: 2 },
      ])
      // Another visitor's session sees nothing of it.
      expect(await readNotices(anonymous())).toEqual([])

      await markSeen(who, a.eventId).expect(204)

      expect(await readNotices(who)).toEqual([])
      expect(await readCart(who)).toEqual([b.eventId])
    })

    it('puts the photos back when the event is published again before the buyer closed the notice', async () => {
      for (const who of [signedIn(), anonymous()]) {
        const a = await publishedEvent(2)
        for (const photoId of a.photoIds) await addTo(who, photoId).expect(201)
        await unpublish(a.eventId).expect(200)
        expect(await readCart(who)).toEqual([])
        expect(await readNotices(who)).toHaveLength(1)

        await publish(a.eventId).expect(200)

        // The notices are read first, as the storefront does: that read alone restores the cart.
        expect(await readNotices(who)).toEqual([])
        expect(await readCart(who)).toEqual([a.eventId])
        expect(await liveItems(who)).toBe(2)

        await unpublish(a.eventId).expect(200)
        expect(await readNotices(who)).toEqual([
          { eventId: a.eventId, eventName: a.name, photoCount: 2 },
        ])
        await markSeen(who, a.eventId).expect(204)
      }
    })

    it('does not put back a photo the buyer removed by hand before the event closed', async () => {
      const a = await publishedEvent(2)
      const who = signedIn()
      for (const photoId of a.photoIds) await addTo(who, photoId).expect(201)
      await http().delete(`/api/v1/cart/items/${a.photoIds[0]}`).set(who.headers).expect(200)
      await unpublish(a.eventId).expect(200)
      expect(await readCart(who)).toEqual([])

      await publish(a.eventId).expect(200)

      expect(await readCart(who)).toEqual([a.eventId])
      expect(await liveItems(who)).toBe(1)
    })

    it('keeps the photos out after a refused checkout, even if the event is published again', async () => {
      const a = await publishedEvent(1)
      const who = signedIn()
      await addTo(who, a.photoIds[0]).expect(201)
      await unpublish(a.eventId).expect(200)
      await checkout(a.eventId).expect(422)

      await publish(a.eventId).expect(200)

      expect(await readCart(who)).toEqual([])
      expect(await readNotices(who)).toEqual([])
    })

    it('restores one event and keeps the other retired when only one is published again', async () => {
      const a = await publishedEvent(1)
      const b = await publishedEvent(1)
      const who = signedIn()
      await addTo(who, a.photoIds[0]).expect(201)
      await addTo(who, b.photoIds[0]).expect(201)
      await unpublish(a.eventId).expect(200)
      await unpublish(b.eventId).expect(200)
      expect(await readNotices(who)).toHaveLength(2)

      await publish(a.eventId).expect(200)

      expect(await readCart(who)).toEqual([a.eventId])
      expect(await readNotices(who)).toEqual([
        { eventId: b.eventId, eventName: b.name, photoCount: 1 },
      ])
    })

    it('answers an empty list when there is no cart', async () => {
      expect(await readNotices(anonymous())).toEqual([])
      await http().get('/api/v1/cart/removal-notices').expect(200)
    })

    it('refuses the checkout of an unpublished event, removes its photos and leaves no notice', async () => {
      const a = await publishedEvent(2)
      const who = signedIn()
      for (const photoId of a.photoIds) await addTo(who, photoId).expect(201)
      await unpublish(a.eventId).expect(200)

      const res = await checkout(a.eventId).expect(422)

      expect(res.body.error.messageKey).toBe('cart.event_not_available')
      expect(await prisma.order.count({ where: { event_id: a.eventId } })).toBe(0)
      expect(await readCart(who)).toEqual([])
      expect(await readNotices(who)).toEqual([])
    })

    it('retires the photos of an archived event the same way', async () => {
      const a = await publishedEvent(1)
      const who = signedIn()
      await addTo(who, a.photoIds[0]).expect(201)

      await prisma.event.update({ where: { id: a.eventId }, data: { status: 'archived' } })

      expect(await readCart(who)).toEqual([])
      expect(await readNotices(who)).toEqual([
        { eventId: a.eventId, eventName: a.name, photoCount: 1 },
      ])
    })
  })
})
