import {
  EVENT_READ_REPOSITORY,
  EVENT_WRITE_REPOSITORY,
  type IEventReadRepository,
  type IEventWriteRepository,
} from '@events/domain/ports'
import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import type { EntityIdProjection } from '@shared/application'
import {
  AUTHORIZATION_SERVICE,
  type IAuthorizationService,
} from '@shared/authorization/domain/ports/authorization.service.port'
import { AppException } from '@shared/domain'
import { PublishEventCommand } from './publish-event.command'

@CommandHandler(PublishEventCommand)
export class PublishEventHandler implements ICommandHandler<PublishEventCommand> {
  constructor(
    @Inject(EVENT_WRITE_REPOSITORY) private readonly writeRepo: IEventWriteRepository,
    @Inject(EVENT_READ_REPOSITORY) private readonly readRepo: IEventReadRepository,
    @Inject(AUTHORIZATION_SERVICE) private readonly authz: IAuthorizationService,
  ) {}

  /** Publishes a draft event; allowed while frozen, since publication is not a content edit. */
  async execute(command: PublishEventCommand): Promise<EntityIdProjection> {
    const scope = await this.authz.resolveEventScope(command.userId, 'event.update')
    const event = await this.readRepo.findByIdInScope(command.id, scope)
    if (!event) throw AppException.notFound('Event', command.id)

    await this.authz.assert(command.userId, 'event.update', event.id)

    event.publish(await this.readRepo.hasCoverImage(event.id))
    event.audit.setUpdatedBy(command.userId)
    await this.writeRepo.save(event)

    return { id: event.id }
  }
}
