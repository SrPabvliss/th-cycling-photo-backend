import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import {
  type IWhatsappEventsRepository,
  WHATSAPP_EVENTS_REPOSITORY,
} from '../../../domain/ports/whatsapp-events-repository.port'
import { parseWhatsappWebhook } from '../../../domain/webhook-events'
import { RecordWebhookCommand } from './record-webhook.command'

/** A failure is thrown: without a 200 Meta sends the same call again, and every write repeats safely. */
@CommandHandler(RecordWebhookCommand)
export class RecordWebhookHandler implements ICommandHandler<RecordWebhookCommand> {
  constructor(
    @Inject(WHATSAPP_EVENTS_REPOSITORY) private readonly events: IWhatsappEventsRepository,
  ) {}

  async execute(command: RecordWebhookCommand): Promise<void> {
    const { statuses, optOuts } = parseWhatsappWebhook(command.body)
    for (const status of statuses) await this.events.applyStatus(status)
    for (const phone of optOuts) await this.events.optOut(phone)
  }
}
