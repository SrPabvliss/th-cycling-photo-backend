import { createHmac, randomUUID } from 'node:crypto'
import type { PrismaClient } from '@generated/prisma/client'
import { ValidationPipe } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import request from 'supertest'
import { AppModule } from '../src/app.module'
import { PrismaCampaignLedger } from '../src/modules/whatsapp/infrastructure/campaign-ledger'
import { GlobalExceptionFilter } from '../src/shared/http/filters/global-exception.filter'
import { ResponseInterceptor } from '../src/shared/http/interceptors/response.interceptor'
import { PrismaService } from '../src/shared/infrastructure'
import { ensurePaymentSystemUser } from './fixtures/factories/payment-system-user.factory'

const APP_SECRET = 'e2e-app-secret'
const VERIFY_TOKEN = 'e2e-verify-token'
const PATH = '/api/v1/whatsapp/webhook'

describe('WhatsApp webhook and campaign ledger (e2e)', () => {
  let app: NestExpressApplication
  let prisma: PrismaClient
  const userIds: string[] = []
  const campaign = `e2e-${randomUUID().slice(0, 8)}`
  const phoneOf = (n: number) => `+59398700000${n}`
  const env = { ...process.env }

  const person = (index: number, phone = phoneOf(index)) => ({
    userId: userIds[index],
    firstName: 'Ana',
    phone,
    country: 'EC',
  })
  const value = (content: Record<string, unknown>) =>
    JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: content }] }] })
  const deliver = (body: string, secret = APP_SECRET) =>
    request(app.getHttpServer())
      .post(PATH)
      .set('Content-Type', 'application/json')
      .set(
        'X-Hub-Signature-256',
        `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`,
      )
      .send(body)
  const status = (sendId: string, messageId: string, state: string, errors?: unknown[]) =>
    deliver(
      value({
        statuses: [{ id: messageId, status: state, biz_opaque_callback_data: sendId, errors }],
      }),
    ).expect(200)
  const row = (id: string) => prisma.whatsappSend.findUniqueOrThrow({ where: { id } })

  beforeAll(async () => {
    process.env.WHATSAPP_APP_SECRET = APP_SECRET
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = VERIFY_TOKEN
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleFixture.createNestApplication<NestExpressApplication>({ rawBody: true })
    app.setGlobalPrefix('api/v1')
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    app.useGlobalFilters(new GlobalExceptionFilter())
    app.useGlobalInterceptors(new ResponseInterceptor(app.get(Reflector)))
    await ensurePaymentSystemUser(moduleFixture.get(PrismaService))
    await app.init()
    prisma = moduleFixture.get(PrismaService) as unknown as PrismaClient
    for (let i = 0; i < 5; i++) {
      const user = await prisma.user.create({
        data: {
          email: `wa-${campaign}-${i}@test.com`,
          password_hash: 'x',
          first_name: 'Ana',
          last_name: 'Test',
        },
        select: { id: true },
      })
      userIds.push(user.id)
    }
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await prisma.whatsappOptOut.deleteMany({ where: { phone: phoneOf(9) } })
    process.env = env
    await app.close()
  })

  it('returns the challenge as plain text, and only for the right token', async () => {
    const query = { 'hub.mode': 'subscribe', 'hub.challenge': '12345' }
    const good = await request(app.getHttpServer())
      .get(PATH)
      .query({ ...query, 'hub.verify_token': VERIFY_TOKEN })
      .expect(200)
    expect(good.text).toBe('12345')
    await request(app.getHttpServer())
      .get(PATH)
      .query({ ...query, 'hub.verify_token': 'other' })
      .expect(403)
    await request(app.getHttpServer()).get(PATH).expect(403)
  })

  it('refuses a call Meta did not sign', async () => {
    const body = value({ messages: [{ from: phoneOf(9).slice(1), text: { body: 'BAJA' } }] })
    await deliver(body, 'another-secret').expect(403)
    await request(app.getHttpServer()).post(PATH).send({}).expect(403)
    expect(await prisma.whatsappOptOut.count({ where: { phone: phoneOf(9) } })).toBe(0)
  })

  it('records BAJA once, however many times it comes', async () => {
    const body = value({ messages: [{ from: phoneOf(9).slice(1), text: { body: 'Baja' } }] })
    await deliver(body).expect(200)
    await deliver(body).expect(200)
    const known = await new PrismaCampaignLedger(prisma, campaign, false).known()
    expect(known.optedOut.has(phoneOf(9))).toBe(true)
  })

  it('gives one row per person and per phone, also to two runs at the same time', async () => {
    const ledger = new PrismaCampaignLedger(prisma, campaign, false)
    const claims = await Promise.all(Array.from({ length: 8 }, () => ledger.claim(person(0))))
    expect(claims.filter(Boolean)).toHaveLength(1)
    await expect(ledger.claim(person(1, phoneOf(0)))).resolves.toBeNull()
  })

  it('keeps the furthest status when calls come late or before our own answer', async () => {
    const ledger = new PrismaCampaignLedger(prisma, campaign, false)
    const id = (await ledger.claim(person(2))) as string
    await status(id, 'wamid.e2e-2', 'delivered')
    await ledger.accepted(id, 'wamid.e2e-2')
    await status(id, 'wamid.e2e-2', 'sent')
    expect((await row(id)).status).toBe('delivered')
    await status(id, 'wamid.e2e-2', 'read')
    await status(id, 'wamid.e2e-2', 'failed', [{ code: 1, title: 'late' }])
    expect(await row(id)).toMatchObject({ status: 'read', error_code: null })
  })

  it('tries again only what Meta refused before it was a message', async () => {
    const ledger = new PrismaCampaignLedger(prisma, campaign, true)
    const refused = (await ledger.claim(person(3))) as string
    await ledger.failed(refused, 131026, 'refused')
    const undelivered = (await ledger.claim(person(4))) as string
    await ledger.accepted(undelivered, 'wamid.e2e-4')
    await status(undelivered, 'wamid.e2e-4', 'failed', [{ code: 131049, title: 'limit' }])
    expect(await row(undelivered)).toMatchObject({ status: 'failed', error_code: 131049 })

    await expect(ledger.claim(person(3))).resolves.toBe(refused)
    await expect(ledger.claim(person(4))).resolves.toBeNull()
  })
})
