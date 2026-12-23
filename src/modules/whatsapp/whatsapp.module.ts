import { Module } from '@nestjs/common'
import { CqrsModule } from '@nestjs/cqrs'
import { RecordWebhookHandler } from './application/commands/record-webhook/record-webhook.handler'
import { WHATSAPP_EVENTS_REPOSITORY } from './domain/ports/whatsapp-events-repository.port'
import { WhatsappEventsRepository } from './infrastructure/repositories/whatsapp-events.repository'
import { WhatsappWebhookController } from './presentation/controllers/whatsapp-webhook.controller'

/**
 * What happened to each WhatsApp campaign message, as Meta reports it, and who asked for no more.
 * Campaigns are sent by hand with `infrastructure/send-recap-campaign.cli.ts`, never by the API.
 */
@Module({
  imports: [CqrsModule],
  controllers: [WhatsappWebhookController],
  providers: [
    RecordWebhookHandler,
    { provide: WHATSAPP_EVENTS_REPOSITORY, useClass: WhatsappEventsRepository },
  ],
})
export class WhatsappModule {}
