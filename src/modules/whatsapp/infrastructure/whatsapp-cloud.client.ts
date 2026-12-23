import type { CampaignRecipient } from '../domain/campaign-audience'
import type { CampaignSender, SendResult } from '../domain/run-campaign'

export interface WhatsappCloudConfig {
  apiVersion: string
  phoneNumberId: string
  accessToken: string
}

export interface CampaignTemplate {
  name: string
  language: string
  /** Public HTTPS address of the header image. */
  imageUrl: string
}

/** Rate limits and a busy service: Meta did not take the message and asks to try later. */
const TEMPORARY_CODES = new Set([4, 80007, 130429, 131016, 131056])
const TIMEOUT_MS = 20_000

/** Sends an approved template with an image header and the first name as its only variable. */
export class WhatsappCloudClient implements CampaignSender {
  constructor(
    private readonly config: WhatsappCloudConfig,
    private readonly template: CampaignTemplate,
    private readonly http: typeof fetch = fetch,
  ) {}

  async send(recipient: CampaignRecipient, sendId: string): Promise<SendResult> {
    const { apiVersion, phoneNumberId, accessToken } = this.config
    let response: Response
    let body: unknown
    try {
      response = await this.http(
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(this.payload(recipient, sendId)),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      )
      body = await response.json()
    } catch (error) {
      return { kind: 'unknown', detail: error instanceof Error ? error.name : 'no answer' }
    }

    const answer = body as {
      messages?: { id?: string }[]
      error?: { code?: number; message?: string }
    }
    const messageId = answer?.messages?.[0]?.id
    if (response.ok && messageId) return { kind: 'accepted', messageId }
    if (!answer?.error) return { kind: 'unknown', detail: `HTTP ${response.status}` }

    const code = answer.error.code ?? null
    const detail = (answer.error.message ?? `HTTP ${response.status}`).slice(0, 300)
    const isTemporary = response.status === 429 || (code !== null && TEMPORARY_CODES.has(code))
    return { kind: isTemporary ? 'temporary' : 'rejected', code, detail }
  }

  private payload(recipient: CampaignRecipient, sendId: string) {
    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient.phone,
      type: 'template',
      template: {
        name: this.template.name,
        language: { code: this.template.language },
        components: [
          {
            type: 'header',
            parameters: [{ type: 'image', image: { link: this.template.imageUrl } }],
          },
          { type: 'body', parameters: [{ type: 'text', text: recipient.firstName }] },
        ],
      },
      biz_opaque_callback_data: sendId,
    }
  }
}
