/**
 * Tells people on WhatsApp that their 2026 recap is ready. Run by hand from the production image:
 *
 *   node dist/src/modules/whatsapp/infrastructure/send-recap-campaign.cli.js --template <name> --image <https url>
 *
 * Without `--send` it only counts. To write for real it needs `--send --expect <n>`, with the exact
 * number the count gave: a list that changed in between stops it. `--test-email <email>` writes to
 * one account only, in a campaign of its own, and may be repeated.
 *
 * Like the permission-catalog command, it uses nothing the runtime image leaves out: relative
 * imports, runtime dependencies and the generated client. It never prints names nor whole phones.
 */
import { parseArgs } from 'node:util'
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { PrismaPg } from '@prisma/adapter-pg'
import { config } from 'dotenv'
import { PrismaClient } from '../../../generated/prisma/client'
import { recapManifestKey } from '../../recaps/domain/recap-manifest'
import { buildAudience, buyersFirst } from '../domain/campaign-audience'
import { runCampaign } from '../domain/run-campaign'
import { PrismaCampaignLedger } from './campaign-ledger'
import { WhatsappCloudClient } from './whatsapp-cloud.client'

config({ path: `.env.${process.env.NODE_ENV || 'development'}`, quiet: true })
config({ path: '.env', quiet: true })

const YEAR = 2026
const CAMPAIGN = 'recap-2026'
/** The Titan TV year closes on 25 December, 23:59 in Ecuador: later accounts have no recap. */
const YEAR_CLOSED_AT = new Date('2026-12-26T05:00:00Z')
const PACE = { gapMs: 1000, retryMs: [5_000, 30_000, 120_000], maxFailuresInARow: 5 }
const STORAGE_READS_AT_ONCE = 10

function env(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing environment variable ${name}`)
  return value
}

const { values } = parseArgs({
  options: {
    template: { type: 'string' },
    language: { type: 'string', default: 'es_EC' },
    image: { type: 'string' },
    send: { type: 'boolean', default: false },
    expect: { type: 'string' },
    'retry-refused': { type: 'boolean', default: false },
    'test-email': { type: 'string' },
  },
})

function connect(): PrismaClient {
  const ssl = process.env.DB_SSL_MODE ? `?sslmode=${process.env.DB_SSL_MODE}` : ''
  const connectionString = `postgresql://${env('DB_USER')}:${env('DB_PASSWORD')}@${env('DB_HOST')}:${env('DB_PORT')}/${env('DB_NAME')}${ssl}`
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
}

/** People with a recap in storage: nobody is invited to a screen that says they have none. */
async function withRecap<T extends { userId: string }>(people: T[]): Promise<T[]> {
  const region = env('B2_REGION')
  const storage = new S3Client({
    endpoint: `https://s3.${region}.backblazeb2.com`,
    region,
    credentials: {
      accessKeyId: env('B2_APPLICATION_KEY_ID'),
      secretAccessKey: env('B2_APPLICATION_KEY'),
    },
  })
  const has = async (person: T) => {
    try {
      const object = await storage.send(
        new GetObjectCommand({
          Bucket: env('B2_BUCKET_NAME'),
          Key: recapManifestKey(YEAR, person.userId),
        }),
      )
      await object.Body?.transformToByteArray()
      return true
    } catch (error) {
      // Only "it is not there" means no recap; anything else must stop the run.
      if ((error as { name?: string }).name === 'NoSuchKey') return false
      throw error
    }
  }
  const found: T[] = []
  for (let i = 0; i < people.length; i += STORAGE_READS_AT_ONCE) {
    const batch = people.slice(i, i + STORAGE_READS_AT_ONCE)
    const answers = await Promise.all(batch.map(has))
    found.push(...batch.filter((_, index) => answers[index]))
  }
  return found
}

const countBy = <T>(items: T[], key: (item: T) => string): Record<string, number> => {
  const counts: Record<string, number> = {}
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1
  return counts
}

async function main(): Promise<void> {
  const testEmail = values['test-email']
  const campaign = testEmail ? `recap-2026-test-${Date.now()}` : CAMPAIGN
  const prisma = connect()
  try {
    const users = await prisma.user.findMany({
      where: {
        is_active: true,
        customer_profile: { isNot: null },
        created_at: { lt: YEAR_CLOSED_AT },
        ...(testEmail ? { email: { equals: testEmail, mode: 'insensitive' as const } } : {}),
      },
      select: {
        id: true,
        first_name: true,
        phones: { where: { is_primary: true }, select: { phone_number: true } },
        _count: { select: { orders_placed: true } },
        // The recap's own rule for "has photos": an order delivered or gifted before the year closed.
        orders_placed: {
          where: { status: { in: ['delivered', 'gifted'] }, created_at: { lt: YEAR_CLOSED_AT } },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: { created_at: 'asc' },
    })
    const everyone = buyersFirst(
      users.map((user) => ({
        userId: user.id,
        firstName: user.first_name,
        phone: user.phones[0]?.phone_number ?? null,
        hasPurchase: user.orders_placed.length > 0,
        orders: user._count.orders_placed,
      })),
    )
    const candidates = await withRecap(everyone)

    const ledger = new PrismaCampaignLedger(prisma, campaign, values['retry-refused'])
    const { recipients, skipped } = buildAudience(candidates, await ledger.known())

    console.log(`Campaign ${campaign} | database ${env('DB_NAME')}`)
    console.log(
      `Accounts: ${everyone.length} | without recap: ${everyone.length - candidates.length}`,
    )
    console.log(
      'Left out:',
      countBy(skipped, (item) => item.reason),
    )
    const invalid = skipped.filter((item) => item.reason === 'invalid_phone')
    if (invalid.length > 0) console.log('Accounts to fix:', invalid.map((i) => i.userId).join(' '))
    console.log(
      'Recipients by country:',
      countBy(recipients, (item) => item.country),
    )
    const buyers = new Set(everyone.filter((p) => p.hasPurchase).map((p) => p.userId))
    const lastBuyer = recipients.findLastIndex((r) => buyers.has(r.userId)) + 1
    console.log(
      `Would write to: ${recipients.length} | with photos of their own: ${recipients.filter((r) => buyers.has(r.userId)).length}, all within the first ${lastBuyer}`,
    )

    if (!values.send) {
      console.log('Count only. Nothing was sent.')
      return
    }
    if (!values.template || !values.image?.startsWith('https://')) {
      throw new Error('--send needs --template and --image with an https address')
    }
    if (Number(values.expect) !== recipients.length) {
      throw new Error(`--expect must be ${recipients.length}. Nothing was sent.`)
    }

    const sender = new WhatsappCloudClient(
      {
        apiVersion: env('WHATSAPP_API_VERSION'),
        phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID'),
        accessToken: env('WHATSAPP_ACCESS_TOKEN'),
      },
      { name: values.template, language: values.language, imageUrl: values.image },
    )
    const summary = await runCampaign(recipients, sender, ledger, PACE)
    console.log('This run:', summary)
    console.log('Campaign so far:', await ledger.byStatus())
    if (summary.stopped) {
      console.error('Stopped: too many failures in a row. Read error_detail before running again.')
      process.exitCode = 1
    }
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error) => {
  console.error('Campaign stopped:', error instanceof Error ? error.message : error)
  process.exit(1)
})
