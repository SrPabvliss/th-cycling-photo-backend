import type { PrismaClient } from '@generated/prisma/client'
import type { INestApplication } from '@nestjs/common'
import { ValidationPipe } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { Test, type TestingModule } from '@nestjs/testing'
import request from 'supertest'
import type { App } from 'supertest/types'
import { AppModule } from '../src/app.module'
import { AppException } from '../src/shared/domain'
import { ALL_FLAGS_OFF, FEATURE_FLAGS } from '../src/shared/feature-flags'
import { GlobalExceptionFilter } from '../src/shared/http/filters/global-exception.filter'
import { ResponseInterceptor } from '../src/shared/http/interceptors/response.interceptor'
import { PrismaService } from '../src/shared/infrastructure'
import { STORAGE_ADAPTER } from '../src/shared/storage/domain/ports'
import { createAuthenticatedUser, type TestAuthUser } from './fixtures/factories/auth.factory'
import { ensurePaymentSystemUser } from './fixtures/factories/payment-system-user.factory'

describe('My recap: only its owner gets signed links (e2e)', () => {
  let app: INestApplication<App>
  let prisma: PrismaService
  let ana: TestAuthUser
  let beto: TestAuthUser

  // Storage and flags are doubles: what is under test is who gets which link, not Backblaze.
  const objects = new Map<string, Buffer>()
  const storage = {
    down: false,
    async downloadIfExists(key: string): Promise<Buffer | null> {
      if (storage.down) throw AppException.externalService('BackblazeB2', new Error('down'))
      return objects.get(key) ?? null
    },
    async getPresignedDownloadUrl({ key, expiresIn }: { key: string; expiresIn?: number }) {
      return `https://signed.test/${key}?exp=${expiresIn}`
    },
  }
  const flags = { on: true }
  const featureFlags = {
    isOn: (key: string) => flags.on && key === 'recap-2026',
    snapshot: () => ALL_FLAGS_OFF(),
  }

  const db = () => prisma as unknown as PrismaClient
  const get = (path: string, user?: TestAuthUser) => {
    const call = request(app.getHttpServer()).get(`/api/v1${path}`)
    return user ? call.set('Authorization', `Bearer ${user.token}`) : call
  }
  const post = (path: string, user: TestAuthUser, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post(`/api/v1${path}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send(body)
  const accept = (user: TestAuthUser) =>
    post('/auth/consents', user, { types: ['community_experience'] }).expect(204)
  const own = (user: TestAuthUser, file: string) => `recaps/2026/u/${user.userId}/${file}`
  const store = (user: TestAuthUser, manifest: Record<string, unknown>) =>
    objects.set(own(user, 'manifest.json'), Buffer.from(JSON.stringify(manifest)))
  const purchaseManifest = (user: TestAuthUser) => ({
    version: 1,
    year: 2026,
    userId: user.userId,
    kind: 'con',
    name: 'Ana',
    video: { play: own(user, 'recap-bajada.mp4'), share: own(user, 'recap.mp4') },
    cards: [
      { file: own(user, 'revista.jpg'), alt: 'Portada de revista', kind: 'revista' },
      { file: own(user, 'pasaporte.jpg'), alt: 'Pasaporte con los sellos', kind: 'pasaporte' },
      { file: own(user, 'afiche-1.jpg'), alt: 'Afiche de COPA', kind: 'afiche' },
    ],
    fan: [own(user, 'revista.jpg'), own(user, 'pasaporte.jpg')],
  })

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORAGE_ADAPTER)
      .useValue(storage)
      .overrideProvider(FEATURE_FLAGS)
      .useValue(featureFlags)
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
    await ensurePaymentSystemUser(prisma as unknown as PrismaClient)
    await app.init()

    ana = await createAuthenticatedUser(db(), moduleFixture.get(JwtService), 'customer')
    beto = await createAuthenticatedUser(db(), moduleFixture.get(JwtService), 'customer')
    await accept(ana)
    await accept(beto)
  })

  afterAll(async () => {
    for (const user of [ana, beto]) {
      if (!user) continue
      await prisma.userRole.deleteMany({ where: { user_id: user.userId } })
      await prisma.user.deleteMany({ where: { id: user.userId } })
    }
    await app.close()
  })

  beforeEach(() => {
    objects.clear()
    storage.down = false
    flags.on = true
  })

  it('401 without a token', async () => {
    await get('/recaps/2026/me').expect(401)
    await get('/recaps/2026/me/availability').expect(401)
  })

  it('404 and available=false when the user has no manifest', async () => {
    await get('/recaps/2026/me', beto).expect(404)
    const res = await get('/recaps/2026/me/availability', beto).expect(200)
    expect(res.body.data).toEqual({ available: false })
  })

  it('returns signed links for every file of the manifest', async () => {
    store(ana, purchaseManifest(ana))
    const res = await get('/recaps/2026/me', ana).expect(200)
    const recap = res.body.data
    expect(recap).toMatchObject({ year: 2026, kind: 'con', name: 'Ana' })
    expect(recap.video.play).toBe(`https://signed.test/${own(ana, 'recap-bajada.mp4')}?exp=3600`)
    expect(recap.video.share).toBe(`https://signed.test/${own(ana, 'recap.mp4')}?exp=3600`)
    expect(recap.cards.map((card: { kind: string }) => card.kind)).toEqual([
      'revista',
      'pasaporte',
      'afiche',
    ])
    expect(recap.cards[2]).toEqual({
      url: `https://signed.test/${own(ana, 'afiche-1.jpg')}?exp=3600`,
      alt: 'Afiche de COPA',
      kind: 'afiche',
    })
    expect(recap.fan).toHaveLength(2)
    expect(Date.parse(recap.expiresAt)).toBeGreaterThan(Date.now() + 3500 * 1000)
  })

  it('a no-purchase manifest pointing at recaps/2026/sin/… is served', async () => {
    const shared = 'recaps/2026/sin/0123456789abcdef/'
    store(ana, {
      version: 1,
      year: 2026,
      userId: ana.userId,
      kind: 'sin',
      name: 'Ana',
      video: { play: `${shared}recap-bajada.mp4`, share: `${shared}recap.mp4` },
      cards: [],
      fan: [],
    })
    const res = await get('/recaps/2026/me', ana).expect(200)
    expect(res.body.data.kind).toBe('sin')
    expect(res.body.data.cards).toEqual([])
    expect(res.body.data.video.play).toBe(`https://signed.test/${shared}recap-bajada.mp4?exp=3600`)
  })

  it('user B never receives user A links', async () => {
    store(ana, purchaseManifest(ana))
    await get('/recaps/2026/me', beto).expect(404)
    const res = await get('/recaps/2026/me', ana).expect(200)
    const links = [
      res.body.data.video.play,
      res.body.data.video.share,
      ...res.body.data.cards.map((card: { url: string }) => card.url),
      ...res.body.data.fan,
    ]
    expect(links.every((link: string) => link.includes(`/u/${ana.userId}/`))).toBe(true)
    expect(JSON.stringify(res.body)).not.toContain(beto.userId)
  })

  it('500 and no links when the manifest names a key in another user folder', async () => {
    const tampered = purchaseManifest(beto)
    tampered.cards[0].file = own(ana, 'revista.jpg')
    store(beto, tampered)
    const res = await get('/recaps/2026/me', beto).expect(500)
    expect(JSON.stringify(res.body)).not.toContain('signed.test')
  })

  it('500 when the stored manifest was written for another user', async () => {
    store(beto, purchaseManifest(ana))
    const res = await get('/recaps/2026/me', beto).expect(500)
    expect(JSON.stringify(res.body)).not.toContain('signed.test')
  })

  it('404 and available=false when the flag is off, even with a manifest stored', async () => {
    store(ana, purchaseManifest(ana))
    flags.on = false
    await get('/recaps/2026/me', ana).expect(404)
    const res = await get('/recaps/2026/me/availability', ana).expect(200)
    expect(res.body.data).toEqual({ available: false })
  })

  it('502 (not 404, not available=false) when storage fails', async () => {
    const carla = await createAuthenticatedUser(db(), app.get(JwtService), 'customer')
    try {
      await accept(carla)
      storage.down = true
      await get('/recaps/2026/me', carla).expect(502)
      await get('/recaps/2026/me/availability', carla).expect(502)
    } finally {
      await prisma.userRole.deleteMany({ where: { user_id: carla.userId } })
      await prisma.user.deleteMany({ where: { id: carla.userId } })
    }
  })

  it('404 for a year other than 2026, and for something that is not a year', async () => {
    store(ana, purchaseManifest(ana))
    await get('/recaps/2025/me', ana).expect(404)
    await get('/recaps/abcd/me', ana).expect(404)
    const res = await get('/recaps/2025/me/availability', ana).expect(200)
    expect(res.body.data).toEqual({ available: false })
  })

  it('403 and no links until the person accepts the community experience consent', async () => {
    const elsa = await createAuthenticatedUser(db(), app.get(JwtService), 'customer')
    try {
      store(elsa, purchaseManifest(elsa))

      const before = await get('/auth/me', elsa).expect(200)
      expect(before.body.data.communityExperience).toBe(false)
      const refused = await get('/recaps/2026/me', elsa).expect(403)
      expect(JSON.stringify(refused.body)).not.toContain('signed.test')
      // The entry still shows: the permission is asked on opening, not before.
      const entry = await get('/recaps/2026/me/availability', elsa).expect(200)
      expect(entry.body.data).toEqual({ available: true })

      await accept(elsa)
      const after = await get('/auth/me', elsa).expect(200)
      expect(after.body.data.communityExperience).toBe(true)
      await get('/recaps/2026/me', elsa).expect(200)

      await post('/auth/consents/revoke', elsa, { types: ['community_experience'] }).expect(204)
      await get('/recaps/2026/me', elsa).expect(403)

      await accept(elsa)
      await get('/recaps/2026/me', elsa).expect(200)
      const rows = await prisma.userConsent.findMany({
        where: { user_id: elsa.userId, type: 'community_experience' },
      })
      expect(rows).toHaveLength(1)
      expect(rows[0].revoked_at).toBeNull()
    } finally {
      await prisma.userRole.deleteMany({ where: { user_id: elsa.userId } })
      await prisma.user.deleteMany({ where: { id: elsa.userId } })
    }
  })

  it('404, not 403, for a person with no recap who has not accepted either', async () => {
    const fede = await createAuthenticatedUser(db(), app.get(JwtService), 'customer')
    try {
      await get('/recaps/2026/me', fede).expect(404)
    } finally {
      await prisma.userRole.deleteMany({ where: { user_id: fede.userId } })
      await prisma.user.deleteMany({ where: { id: fede.userId } })
    }
  })

  it('availability is true once the manifest exists', async () => {
    const dana = await createAuthenticatedUser(db(), app.get(JwtService), 'customer')
    try {
      store(dana, purchaseManifest(dana))
      const res = await get('/recaps/2026/me/availability', dana).expect(200)
      expect(res.body.data).toEqual({ available: true })
    } finally {
      await prisma.userRole.deleteMany({ where: { user_id: dana.userId } })
      await prisma.user.deleteMany({ where: { id: dana.userId } })
    }
  })
})
