import type { CampaignRecipient } from './campaign-audience'
import { runCampaign, type SendResult } from './run-campaign'

const people = (n: number): CampaignRecipient[] =>
  Array.from({ length: n }, (_, i) => ({
    userId: `u${i}`,
    firstName: 'Ana',
    phone: `+59398765${1000 + i}`,
    country: 'EC',
  }))
const PACE = { gapMs: 1, retryMs: [10, 20], maxFailuresInARow: 3 }
const ok: SendResult = { kind: 'accepted', messageId: 'wamid' }
const busy: SendResult = { kind: 'temporary', code: 130429, detail: 'rate limit' }
const no: SendResult = { kind: 'rejected', code: 131026, detail: 'undeliverable' }
const lost: SendResult = { kind: 'unknown', detail: 'TimeoutError' }

function setup(answers: SendResult[]) {
  const claimed = new Set<string>()
  const ledger = {
    claim: jest.fn(async (r: CampaignRecipient) => {
      if (claimed.has(r.userId)) return null
      claimed.add(r.userId)
      return `row-${r.userId}`
    }),
    accepted: jest.fn(async () => undefined),
    failed: jest.fn(async () => undefined),
    unknown: jest.fn(async () => undefined),
  }
  const sender = { send: jest.fn(async () => answers.shift() ?? ok) }
  const wait = jest.fn(async () => undefined)
  return { ledger, sender, wait }
}

describe('runCampaign', () => {
  it('never writes twice to the same person, however many times it runs', async () => {
    const { ledger, sender, wait } = setup([])
    await runCampaign(people(3), sender, ledger, PACE, wait)
    const second = await runCampaign(people(4), sender, ledger, PACE, wait)
    expect(sender.send).toHaveBeenCalledTimes(4)
    expect(second).toMatchObject({ accepted: 1, skipped: 3 })
  })

  it('tries a temporary refusal again, and gives up after its waits', async () => {
    const { ledger, sender, wait } = setup([busy, ok, busy, busy, busy])
    const summary = await runCampaign(people(2), sender, ledger, PACE, wait)
    expect(summary).toMatchObject({ accepted: 1, failed: 1 })
    expect(ledger.failed).toHaveBeenCalledWith('row-u1', 130429, 'rate limit')
  })

  it('does not try again what may have left, nor what was refused for good', async () => {
    const { ledger, sender, wait } = setup([lost, no])
    const summary = await runCampaign(people(2), sender, ledger, PACE, wait)
    expect(sender.send).toHaveBeenCalledTimes(2)
    expect(summary).toMatchObject({ unknown: 1, failed: 1 })
  })

  it('stops after too many failures in a row, and a success starts the count again', async () => {
    const { ledger, sender, wait } = setup([no, no, ok, no, lost, no])
    const summary = await runCampaign(people(10), sender, ledger, PACE, wait)
    expect(summary.stopped).toBe(true)
    expect(sender.send).toHaveBeenCalledTimes(6)
  })
})
