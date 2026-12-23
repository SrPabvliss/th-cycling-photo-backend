import type { WhatsappStatusEvent } from '../webhook-events'

export const WHATSAPP_EVENTS_REPOSITORY = Symbol('WHATSAPP_EVENTS_REPOSITORY')

export interface IWhatsappEventsRepository {
  applyStatus(event: WhatsappStatusEvent): Promise<void>
  optOut(phone: string): Promise<void>
}
