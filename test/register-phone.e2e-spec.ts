import { randomUUID } from 'node:crypto'
import { MailService } from '@mail/application/services/mail.service'
import type { INestApplication } from '@nestjs/common'
import { ValidationPipe } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { Test, type TestingModule } from '@nestjs/testing'
import { ThrottlerStorage, type ThrottlerStorageService } from '@nestjs/throttler'
import request from 'supertest'
import type { App } from 'supertest/types'
import { AppModule } from '../src/app.module'
import { GlobalExceptionFilter } from '../src/shared/http/filters/global-exception.filter'
import { ResponseInterceptor } from '../src/shared/http/interceptors/response.interceptor'
import { PrismaService } from '../src/shared/infrastructure'
import { ensurePaymentSystemUser } from './fixtures/factories/payment-system-user.factory'

describe('Registration phone (e2e)', () => {
  let app: INestApplication<App>
  let prisma: PrismaService
  const emails: string[] = []

  const countryIdOf = async (isoCode: string) =>
    (await prisma.country.findUniqueOrThrow({ where: { iso_code: isoCode }, select: { id: true } }))
      .id

  const register = async (isoCode: string, phoneNumber: string) => {
    app.get<ThrottlerStorageService>(ThrottlerStorage).storage.clear()
    const email = `register-phone-e2e-${randomUUID()}@test.com`
    emails.push(email)
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'SecurePass123!',
        firstName: 'Ana',
        lastName: 'Rivas',
        phoneNumber,
        countryId: await countryIdOf(isoCode),
        birthDate: '1990-05-10',
        acceptedTerms: true,
        communityEmails: false,
      })
    return { email, response }
  }

  const storedPhoneOf = async (email: string) => {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { phones: { select: { phone_number: true } } },
    })
    return user?.phones.map((phone) => phone.phone_number) ?? null
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ enqueue: jest.fn() })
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
    await ensurePaymentSystemUser(moduleFixture.get(PrismaService))
    await app.init()
    prisma = moduleFixture.get(PrismaService)
  })

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { in: emails } },
      select: { id: true },
    })
    const userIds = users.map((user) => user.id)
    await prisma.userConsent.deleteMany({ where: { user_id: { in: userIds } } })
    await prisma.userPhone.deleteMany({ where: { user_id: { in: userIds } } })
    await prisma.customerProfile.deleteMany({ where: { user_id: { in: userIds } } })
    await prisma.userRole.deleteMany({ where: { user_id: { in: userIds } } })
    await prisma.refreshToken.deleteMany({ where: { user_id: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await app.close()
  })

  it.each([
    ['EC', '+593991234567', '+593991234567'],
    ['EC', '+593 99 123 4567', '+593991234567'],
    ['EC', '+5930991234567', '+593991234567'],
    ['CO', '+573001234567', '+573001234567'],
    ['PE', '+51912345678', '+51912345678'],
    ['BO', '+59171234567', '+59171234567'],
    ['CL', '+56961234567', '+56961234567'],
    ['AR', '+5491123456789', '+5491123456789'],
    ['VE', '+584121234567', '+584121234567'],
    ['MX', '+525512345678', '+525512345678'],
    ['US', '+12025550123', '+12025550123'],
    ['ES', '+34612345678', '+34612345678'],
    ['BO', '+34612345678', '+34612345678'],
  ])('registers someone living in %s with the mobile %s and stores it as %s', async (isoCode, phoneNumber, stored) => {
    const { email, response } = await register(isoCode, phoneNumber)

    expect(response.status).toBe(201)
    expect(await storedPhoneOf(email)).toEqual([stored])
  })

  it.each([
    ['an Ecuadorian mobile one digit short', '+59399123456'],
    ['a Peruvian mobile one digit short', '+5191234567'],
    ['an Ecuadorian fixed line', '+59322345678'],
    ['a number without its country code', '0991234567'],
    ['a United States area code that does not exist', '+10925550123'],
  ])('answers 400 to %s and creates no account', async (_, phoneNumber) => {
    const { email, response } = await register('EC', phoneNumber)

    expect(response.status).toBe(400)
    expect(await storedPhoneOf(email)).toBeNull()
  })
})
