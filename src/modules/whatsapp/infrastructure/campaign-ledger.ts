import type { PrismaClient } from '../../../generated/prisma/client'
import type { CampaignRecipient } from '../domain/campaign-audience'
import type { CampaignLedger } from '../domain/run-campaign'

/** Refused by Meta before it became a message: the only rows a later run may try again. */
const REFUSED = { status: 'failed', message_id: null }

/** The campaign's rows in `whatsapp_sends`. */
export class PrismaCampaignLedger implements CampaignLedger {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly campaign: string,
    private readonly retryRefused: boolean,
  ) {}

  /** People and phones this run must leave alone, and phones that asked for no more messages. */
  async known() {
    const [rows, optOuts] = await Promise.all([
      this.prisma.whatsappSend.findMany({
        where: { campaign: this.campaign, ...(this.retryRefused ? { NOT: REFUSED } : {}) },
        select: { user_id: true, phone: true },
      }),
      this.prisma.whatsappOptOut.findMany({ select: { phone: true } }),
    ])
    return {
      optedOut: new Set(optOuts.map((row) => row.phone)),
      usersInCampaign: new Set(rows.map((row) => row.user_id)),
      phonesInCampaign: new Set(rows.map((row) => row.phone)),
    }
  }

  async claim(recipient: CampaignRecipient): Promise<string | null> {
    const key = { user_id: recipient.userId, campaign: this.campaign }
    const id = crypto.randomUUID()
    // The two unique keys decide, also between two runs at the same time.
    const created = await this.prisma.whatsappSend.createMany({
      data: [{ id, ...key, phone: recipient.phone, status: 'sending' }],
      skipDuplicates: true,
    })
    if (created.count === 1) return id
    if (!this.retryRefused) return null

    const again = await this.prisma.whatsappSend.updateManyAndReturn({
      where: { ...key, phone: recipient.phone, ...REFUSED },
      data: { status: 'sending', error_code: null, error_detail: null },
      select: { id: true },
    })
    return again[0]?.id ?? null
  }

  /** The webhook may have been faster: its status stays. */
  async accepted(sendId: string, messageId: string): Promise<void> {
    await this.prisma.whatsappSend.update({
      where: { id: sendId },
      data: { message_id: messageId },
    })
    await this.prisma.whatsappSend.updateMany({
      where: { id: sendId, status: 'sending' },
      data: { status: 'accepted' },
    })
  }

  async failed(sendId: string, code: number | null, detail: string): Promise<void> {
    await this.prisma.whatsappSend.update({
      where: { id: sendId },
      data: { status: 'failed', error_code: code, error_detail: detail },
    })
  }

  /** Stays as `sending`: the webhook settles it if the message did leave. */
  async unknown(sendId: string, detail: string): Promise<void> {
    await this.prisma.whatsappSend.update({
      where: { id: sendId },
      data: { error_detail: detail },
    })
  }

  async byStatus(): Promise<Record<string, number>> {
    const groups = await this.prisma.whatsappSend.groupBy({
      by: ['status'],
      where: { campaign: this.campaign },
      _count: { _all: true },
    })
    return Object.fromEntries(groups.map((group) => [group.status, group._count._all]))
  }
}
