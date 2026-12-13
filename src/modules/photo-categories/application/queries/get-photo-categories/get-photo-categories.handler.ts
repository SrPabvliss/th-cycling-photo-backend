import { EVENT_READ_REPOSITORY, type IEventReadRepository } from '@events/domain/ports'
import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import {
  AUTHORIZATION_SERVICE,
  type IAuthorizationService,
} from '@shared/authorization/domain/ports/authorization.service.port'
import {
  type IPhotoCategoryReadRepository,
  PHOTO_CATEGORY_READ_REPOSITORY,
} from '../../../domain/ports'
import type { PhotoCategoryProjection } from '../../projections'
import { GetPhotoCategoriesQuery } from './get-photo-categories.query'

@QueryHandler(GetPhotoCategoriesQuery)
export class GetPhotoCategoriesHandler implements IQueryHandler<GetPhotoCategoriesQuery> {
  constructor(
    @Inject(PHOTO_CATEGORY_READ_REPOSITORY) private readonly readRepo: IPhotoCategoryReadRepository,
    @Inject(EVENT_READ_REPOSITORY) private readonly eventReadRepo: IEventReadRepository,
    @Inject(AUTHORIZATION_SERVICE) private readonly authz: IAuthorizationService,
  ) {}

  async execute(query: GetPhotoCategoriesQuery): Promise<PhotoCategoryProjection[]> {
    const [publicId] = await this.eventReadRepo.findPublicEventIds([query.eventId])
    if (!publicId && !(await this.isStaffOf(query))) return []
    return this.readRepo.getByEvent(query.eventId)
  }

  /** A draft is closed to the outside, but the staff who can read the event still see its data, archived or not. */
  private async isStaffOf(query: { eventId: string; userId: string | null }): Promise<boolean> {
    if (!query.userId) return false
    const scope = await this.authz.resolveEventScope(query.userId, 'event.read')
    return (await this.eventReadRepo.findByIdInScope(query.eventId, scope, true)) !== null
  }
}
