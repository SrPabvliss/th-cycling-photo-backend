export class EventDetailProjection {
  /** Event UUID */
  id: string
  /** URL-friendly slug */
  slug: string
  /** Name of the cycling event */
  name: string
  /** First day of the event (inclusive) */
  startDate: Date
  /** Last day of the event (inclusive) */
  endDate: Date
  /** Province name (resolved from relation) */
  provinceName: string | null
  /** Canton name (resolved from relation) */
  cantonName: string | null
  /** Province FK (for form pre-selection) */
  provinceId: number | null
  /** Canton FK (for form pre-selection) */
  cantonId: number | null
  /** Cover image public CDN URL (null if no cover uploaded). */
  coverImageUrl: string | null
  /** Public slug of the cover asset — used to build Worker preset URLs. */
  coverImageSlug: string | null
  /** Current event status */
  status: string
  /** Number of photos associated with this event (computed) */
  photoCount: number
  /** Photos this event may accept in total; null means unlimited. */
  photoQuota: number | null
  /** Cumulative photos ever uploaded — never decreases when photos are deleted. */
  photosUploaded: number
  /** Number of classified photos (computed) */
  classifiedCount: number
  /** Number of photos assigned to a category (computed) */
  categorizedCount: number
  /** Total file size of all photos in bytes (computed) */
  totalFileSize: number
  reviewedCount: number
  lastUploadAt: Date | null
  revenue: string
  ordersCount: number
  soldPhotoCount: number
  isFrozen: boolean
  /** When the event was published; null while it is a draft */
  publishedAt: Date | null
  frozenAt: Date | null
  organizerName: string
  eventTypeId: number
  eventTypeName: string
  contractName: string | null
  /** When the event record was created */
  createdAt: Date
  /** When the event record was last updated */
  updatedAt: Date
}
