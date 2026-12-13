import type {
  EventBriefProjection,
  EventDetailProjection,
  EventListProjection,
  EventSummaryProjection,
  EventsStatsProjection,
  PublicEventDetailProjection,
  PublicEventFiltersProjection,
  PublicEventListProjection,
  PublicPhotoProjection,
} from '@events/application/projections'
import type { EventListFilters } from '@events/application/queries/get-events-list/get-events-list.dto'
import type { PublicEventListFilters } from '@events/application/queries/get-public-events-list/get-public-events-list.dto'
import type { PaginatedResult, Pagination } from '@shared/application'
import type { EventScope } from '@shared/authorization/domain/event-scope.vo'
import type { Event } from '../entities'
import type { EventAggregate } from './event-aggregate'

export type AssignedEventStatus = 'active' | 'completed'

export interface IEventReadRepository {
  findById(id: string, includeArchived?: boolean): Promise<Event | null>
  /**
   * Scoped load — the tenant-boundary check for every mutation in this module. `findById` is not a
   * safe basis for `authz.assert()`, which only tests whether the caller holds the key, never
   * whether the row is theirs. An out-of-scope id resolves to `null` (404).
   */
  findByIdInScope(id: string, scope: EventScope, includeArchived?: boolean): Promise<Event | null>
  getEventsList(
    pagination: Pagination,
    filters: EventListFilters,
    scope: EventScope,
  ): Promise<PaginatedResult<EventListProjection>>
  getEventDetailBySlug(slug: string, scope: EventScope): Promise<EventDetailProjection | null>
  getAggregateByEvent(eventId: string): Promise<EventAggregate>
  /**
   * Aggregates in the database, scoped by `scope` and narrowed by `filters.search` /
   * `filters.organizerId`. `filters.tab` is ignored — the tabs partition the same population
   * these tiles summarize.
   */
  getEventsStats(filters: EventListFilters, scope: EventScope): Promise<EventsStatsProjection>
  getAssignedEventsByStatus(
    operatorId: string,
    status: AssignedEventStatus,
    pagination: Pagination,
  ): Promise<PaginatedResult<EventSummaryProjection>>
  countAssignedEventsByStatus(operatorId: string, status: AssignedEventStatus): Promise<number>
  getAssignedEventIdsByStatus(operatorId: string, status: AssignedEventStatus): Promise<string[]>
  getAllAssignedEventIds(operatorId: string): Promise<string[]>
  getEventBriefsByIds(ids: string[]): Promise<EventBriefProjection[]>
  countAll(scope: EventScope): Promise<number>
  getPublicEventsList(
    pagination: Pagination,
    filters: PublicEventListFilters,
  ): Promise<PaginatedResult<PublicEventListProjection>>
  /**
   * Options for the public list's filters. Each group's counts apply the search and the other two
   * groups, never the group itself, so a selected option does not zero out its siblings.
   */
  getPublicEventFilters(filters: PublicEventListFilters): Promise<PublicEventFiltersProjection>
  getPublicEventDetail(slug: string): Promise<PublicEventDetailProjection | null>
  getPublicPhotos(
    eventId: string,
    pagination: Pagination,
    options: {
      photoCategoryId: number | null
      bibNumber: string | null
      bibMatch: 'exact' | 'starts' | 'contains'
      section: 'matched' | 'no_bib' | null
    },
  ): Promise<PaginatedResult<PublicPhotoProjection>>
  existsActiveEventBySlug(slug: string): Promise<{ id: string; name: string } | null>
  /** The event behind a public gallery, under the same rule as the public listing; else null. */
  findPublicEventBySlug(slug: string): Promise<{ id: string; name: string } | null>
  /** Which of `eventIds` are on public sale, under the public listing's rule. */
  findPublicEventIds(eventIds: string[]): Promise<string[]>
  isFrozen(eventId: string): Promise<boolean>
  /** Whether the event has a cover image, the requirement to publish it. */
  hasCoverImage(eventId: string): Promise<boolean>
}

export const EVENT_READ_REPOSITORY = Symbol('EVENT_READ_REPOSITORY')
