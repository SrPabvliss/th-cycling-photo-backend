import { Injectable } from '@nestjs/common'
import { PrismaService } from '@shared/infrastructure'
import type { IWhatsappEventsRepository } from '../../domain/ports/whatsapp-events-repository.port'
import { STATUS_REPLACES, type WhatsappStatusEvent } from '../../domain/webhook-events'

@Injectable()
export class WhatsappEventsRepository implements IWhatsappEventsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** One conditional write, so calls that arrive together or out of order cannot undo each other. */
  async applyStatus(event: WhatsappStatusEvent): Promise<void> {
    const isFailure = event.status === 'failed'
    await this.prisma.whatsappSend.updateMany({
      where: {
        ...(event.sendId ? { id: event.sendId } : { message_id: event.messageId }),
        status: { in: STATUS_REPLACES[event.status] },
      },
      data: {
        status: event.status,
        message_id: event.messageId,
        error_code: isFailure ? event.errorCode : null,
        error_detail: isFailure ? event.errorDetail : null,
      },
    })
  }

  async optOut(phone: string): Promise<void> {
    await this.prisma.whatsappOptOut.upsert({ where: { phone }, create: { phone }, update: {} })
  }
}
