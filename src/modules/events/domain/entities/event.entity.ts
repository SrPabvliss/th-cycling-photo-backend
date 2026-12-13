import { AppException, AuditFields } from '@shared/domain'
import slugify from 'slugify'
import type { EventBrandSnapshot } from '../value-objects/event-brand-snapshot.vo'
import { EventStatus, type EventStatusType } from '../value-objects/event-status.vo'

export class Event {
  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public name: string,
    public slug: string,
    public startDate: Date,
    public endDate: Date,
    public provinceId: number | null,
    public cantonId: number | null,
    public eventTypeId: number,
    public status: EventStatusType,
    public snapPublicName: string | null,
    public snapWatermarkStorageKey: string | null,
    public snapWhatsappNumber: string | null,
    public readonly photoQuota: number | null,
    public readonly photosUploaded: number,
    public isFrozen: boolean,
    public frozenAt: Date | null,
    public readonly audit: AuditFields,
    public readonly contractId: string | null = null,
    public publishedAt: Date | null = null,
  ) {}

  static create(data: {
    id?: string
    name: string
    startDate: Date
    endDate: Date
    provinceId: number | null
    cantonId: number | null
    eventTypeId: number
    tenantId: string
    photoQuota?: number | null
    photosUploaded?: number
    contractId?: string | null
  }): Event {
    Event.validateName(data.name)
    Event.validateDateRange(data.startDate, data.endDate)

    return new Event(
      data.id ?? crypto.randomUUID(),
      data.tenantId,
      data.name,
      Event.generateSlug(data.name),
      data.startDate,
      data.endDate,
      data.provinceId,
      data.cantonId,
      data.eventTypeId,
      EventStatus.ACTIVE,
      null,
      null,
      null,
      // copied at creation, not referenced, so raising the tenant default never re-caps existing events
      data.photoQuota ?? null,
      data.photosUploaded ?? 0,
      false,
      null,
      AuditFields.initialize(),
      data.contractId ?? null,
    )
  }

  update(data: {
    name?: string
    startDate?: Date
    endDate?: Date
    provinceId?: number | null
    cantonId?: number | null
    eventTypeId?: number
  }): void {
    if (data.name !== undefined) {
      Event.validateName(data.name)
      this.name = data.name
    }

    const nextStart = data.startDate ?? this.startDate
    const nextEnd = data.endDate ?? this.endDate
    if (data.startDate !== undefined || data.endDate !== undefined) {
      Event.validateDateRange(nextStart, nextEnd)
      this.startDate = nextStart
      this.endDate = nextEnd
    }

    if (data.provinceId !== undefined) this.provinceId = data.provinceId
    if (data.cantonId !== undefined) this.cantonId = data.cantonId
    if (data.eventTypeId !== undefined) this.eventTypeId = data.eventTypeId

    this.audit.markUpdated()
  }

  archive(): void {
    if (this.status === EventStatus.ARCHIVED) {
      throw AppException.businessRule('event.already_archived')
    }
    this.status = EventStatus.ARCHIVED
    this.audit.markDeleted()
  }

  restore(): void {
    if (this.status !== EventStatus.ARCHIVED) {
      throw AppException.businessRule('event.not_archived')
    }
    this.status = EventStatus.ACTIVE
    this.audit.deletedAt = null
    this.audit.markUpdated()
  }

  get isPublished(): boolean {
    return this.publishedAt !== null
  }

  publish(hasCover: boolean): void {
    if (this.isPublished) {
      throw AppException.businessRule('event.already_published')
    }
    if (!hasCover) {
      throw AppException.businessRule('event.cover_required_to_publish')
    }
    this.publishedAt = new Date()
    this.audit.markUpdated()
  }

  unpublish(): void {
    if (!this.isPublished) {
      throw AppException.businessRule('event.not_published')
    }
    this.publishedAt = null
    this.audit.markUpdated()
  }

  setFrozen(frozen: boolean): void {
    this.isFrozen = frozen
    this.frozenAt = frozen ? new Date() : null
    this.audit.markUpdated()
  }

  assertNotFrozen(): void {
    if (this.isFrozen) {
      throw AppException.businessRule('event.frozen_not_editable')
    }
  }

  applyBrandSnapshot(brand: EventBrandSnapshot): void {
    this.snapPublicName = brand.publicName
    this.snapWatermarkStorageKey = brand.watermarkStorageKey
    this.snapWhatsappNumber = brand.whatsappNumber
    this.audit.markUpdated()
  }

  static generateSlug(name: string): string {
    return slugify(name, { lower: true, strict: true, locale: 'es' })
  }

  private static validateName(name: string): void {
    if (name.length < 3 || name.length > 200) {
      throw AppException.businessRule('event.name_invalid_length')
    }
  }

  private static validateDateRange(startDate: Date, endDate: Date): void {
    if (endDate < startDate) {
      throw AppException.businessRule('event.date_range_invalid')
    }
  }

  static fromPersistence(data: {
    id: string
    tenantId: string
    name: string
    slug: string
    startDate: Date
    endDate: Date
    provinceId: number | null
    cantonId: number | null
    eventTypeId: number
    status: EventStatusType
    snapPublicName: string | null
    snapWatermarkStorageKey: string | null
    snapWhatsappNumber: string | null
    photoQuota?: number | null
    photosUploaded?: number
    isFrozen?: boolean
    frozenAt?: Date | null
    createdAt: Date
    updatedAt: Date
    deletedAt: Date | null
    createdById?: string | null
    updatedById?: string | null
    contractId?: string | null
    publishedAt?: Date | null
  }): Event {
    return new Event(
      data.id,
      data.tenantId,
      data.name,
      data.slug,
      data.startDate,
      data.endDate,
      data.provinceId,
      data.cantonId,
      data.eventTypeId,
      data.status,
      data.snapPublicName,
      data.snapWatermarkStorageKey,
      data.snapWhatsappNumber,
      data.photoQuota ?? null,
      data.photosUploaded ?? 0,
      data.isFrozen ?? false,
      data.frozenAt ?? null,
      AuditFields.fromPersistence({
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        deletedAt: data.deletedAt,
        createdById: data.createdById,
        updatedById: data.updatedById,
      }),
      data.contractId ?? null,
      data.publishedAt ?? null,
    )
  }
}
