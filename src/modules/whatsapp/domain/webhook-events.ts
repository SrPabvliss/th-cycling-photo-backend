/** What the campaign needs from a webhook call of the WhatsApp Cloud API. */
export interface WhatsappStatusEvent {
  messageId: string
  /** `biz_opaque_callback_data`: our own row id, sent with the message and returned with each status. */
  sendId: string | null
  status: WhatsappDeliveryStatus
  errorCode: number | null
  errorDetail: string | null
}

export type WhatsappDeliveryStatus = 'sent' | 'delivered' | 'read' | 'failed'

export interface WhatsappWebhookEvents {
  statuses: WhatsappStatusEvent[]
  /** E.164 phones that asked not to be written to again. */
  optOuts: string[]
}

const STATUSES: readonly string[] = ['sent', 'delivered', 'read', 'failed']
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/**
 * The states a send may be in for each status to apply. Meta neither orders nor deduplicates its
 * calls: a late `sent` must not hide a `delivered`, and nothing delivered turns into failed.
 */
export const STATUS_REPLACES: Record<WhatsappDeliveryStatus, string[]> = {
  sent: ['sending', 'accepted'],
  delivered: ['sending', 'accepted', 'sent', 'failed'],
  read: ['sending', 'accepted', 'sent', 'delivered', 'failed'],
  failed: ['sending', 'accepted', 'sent'],
}

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null
const listOf = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : [])
const textOf = (value: unknown): string | null => (typeof value === 'string' ? value : null)

const isOptOut = (text: string | null) => /^\W*baja\W*$/i.test(text ?? '')

/** Reads a webhook body. Anything it does not know is skipped: Meta adds fields without notice. */
export function parseWhatsappWebhook(body: unknown): WhatsappWebhookEvents {
  const events: WhatsappWebhookEvents = { statuses: [], optOuts: [] }
  if (!isObject(body)) return events

  for (const entry of listOf(body.entry)) {
    for (const change of listOf(entry.changes)) {
      if (!isObject(change.value)) continue

      for (const item of listOf(change.value.statuses)) {
        const messageId = textOf(item.id)
        const status = textOf(item.status)
        if (!messageId || !status || !STATUSES.includes(status)) continue
        const sendId = textOf(item.biz_opaque_callback_data)
        const [error] = listOf(item.errors)
        events.statuses.push({
          messageId,
          sendId: sendId && UUID.test(sendId) ? sendId : null,
          status: status as WhatsappDeliveryStatus,
          errorCode: typeof error?.code === 'number' ? error.code : null,
          errorDetail: textOf(error?.title)?.slice(0, 300) ?? null,
        })
      }

      for (const message of listOf(change.value.messages)) {
        const from = textOf(message.from)
        const text = isObject(message.text) ? textOf(message.text.body) : null
        if (from && /^\d{7,15}$/.test(from) && isOptOut(text)) events.optOuts.push(`+${from}`)
      }
    }
  }
  return events
}
