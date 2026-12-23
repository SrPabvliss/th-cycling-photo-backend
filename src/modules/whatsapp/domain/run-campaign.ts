import type { CampaignRecipient } from './campaign-audience'

export type SendResult =
  | { kind: 'accepted'; messageId: string }
  /** Meta answered no, and asking again may work: rate limit, service busy. */
  | { kind: 'temporary'; code: number | null; detail: string }
  /** Meta answered no, and it will not change. */
  | { kind: 'rejected'; code: number | null; detail: string }
  /** No answer: the message may have left. Never sent again by itself. */
  | { kind: 'unknown'; detail: string }

export interface CampaignSender {
  send(recipient: CampaignRecipient, sendId: string): Promise<SendResult>
}

export interface CampaignLedger {
  /** Writes the row before the message leaves. `null`: the person or the phone already has one. */
  claim(recipient: CampaignRecipient): Promise<string | null>
  accepted(sendId: string, messageId: string): Promise<void>
  failed(sendId: string, code: number | null, detail: string): Promise<void>
  unknown(sendId: string, detail: string): Promise<void>
}

export interface CampaignPace {
  /** Wait between one message and the next. */
  gapMs: number
  /** Waits before each new try of a temporary refusal. */
  retryMs: number[]
  /** This many failures in a row stop the campaign. */
  maxFailuresInARow: number
}

export interface CampaignSummary {
  accepted: number
  failed: number
  unknown: number
  skipped: number
  stopped: boolean
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Sends one at a time. Whatever happens, a person is written to at most once: the row goes first,
 * and only an answer that says the message did not leave is tried again.
 */
export async function runCampaign(
  recipients: CampaignRecipient[],
  sender: CampaignSender,
  ledger: CampaignLedger,
  pace: CampaignPace,
  wait: (ms: number) => Promise<void> = sleep,
): Promise<CampaignSummary> {
  const summary: CampaignSummary = {
    accepted: 0,
    failed: 0,
    unknown: 0,
    skipped: 0,
    stopped: false,
  }
  let failuresInARow = 0

  for (const recipient of recipients) {
    const sendId = await ledger.claim(recipient)
    if (!sendId) {
      summary.skipped++
      continue
    }

    let result = await sender.send(recipient, sendId)
    for (const delay of pace.retryMs) {
      if (result.kind !== 'temporary') break
      await wait(delay)
      result = await sender.send(recipient, sendId)
    }

    if (result.kind === 'accepted') {
      await ledger.accepted(sendId, result.messageId)
      summary.accepted++
      failuresInARow = 0
    } else {
      if (result.kind === 'unknown') {
        await ledger.unknown(sendId, result.detail)
        summary.unknown++
      } else {
        await ledger.failed(sendId, result.code, result.detail)
        summary.failed++
      }
      failuresInARow++
      if (failuresInARow >= pace.maxFailuresInARow) {
        summary.stopped = true
        break
      }
    }
    await wait(pace.gapMs)
  }
  return summary
}
