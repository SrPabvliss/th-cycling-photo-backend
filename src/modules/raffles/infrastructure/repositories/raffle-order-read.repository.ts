import type { Prisma } from '@generated/prisma/client'
import { Injectable } from '@nestjs/common'
import { toCalendarDateOnly } from '@shared/domain'
import { PrismaService } from '@shared/infrastructure'
import type {
  IRaffleOrdersReader,
  RaffleEventInfo,
  TicketCriteria,
} from '../../domain/ports/raffle-orders-reader.port'
import { type EligibleOrder, periodBounds } from '../../domain/raffle-tickets'

interface EligibleOrderRow {
  order_id: string
  user_id: string
  event_id: string
  event_name: string
  is_gifted: boolean
  effective_at: Date
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  canton: string | null
  province: string | null
  photo_ids: string[]
}

const joinPlace = (canton: string | null | undefined, province: string | null | undefined) =>
  [canton, province].filter(Boolean).join(', ') || null

@Injectable()
export class RaffleOrderReadRepository implements IRaffleOrdersReader {
  constructor(private readonly prisma: PrismaService) {}

  // One query for the whole list: ~1000 orders at most, so numbering and grouping stay in the
  // domain. A gifted order has no payment, so it is dated by its delivery (or creation) even
  // when `paid_at` survived the conversion. The place comes whole from one source, never mixed:
  // the order snapshot when it has a province, otherwise the buyer profile.
  async findEligibleOrders(
    criteria: TicketCriteria,
    tx?: Prisma.TransactionClient,
  ): Promise<EligibleOrder[]> {
    const { from, until } = periodBounds(criteria.paidFrom, criteria.paidTo)
    const db = tx ?? this.prisma
    const rows = await db.$queryRaw<EligibleOrderRow[]>`
      SELECT o.id::text AS order_id, o.user_id::text AS user_id, o.event_id::text AS event_id,
        e.name AS event_name, (o.status = 'gifted') AS is_gifted,
        CASE WHEN o.status = 'gifted' THEN COALESCE(o.delivered_at, o.created_at) ELSE o.paid_at END
          AS effective_at,
        COALESCE(o.snap_first_name, u.first_name, '') AS first_name,
        COALESCE(o.snap_last_name, u.last_name, '') AS last_name,
        COALESCE(o.snap_email, u.email) AS email,
        COALESCE(o.snap_phone, (SELECT up.phone_number FROM user_phones up WHERE up.user_id = o.user_id
                                ORDER BY up.is_primary DESC, up.created_at ASC LIMIT 1)) AS phone,
        CASE WHEN o.snap_province_id IS NOT NULL THEN sc.name ELSE pc.name END AS canton,
        CASE WHEN o.snap_province_id IS NOT NULL THEN sp.name ELSE pp.name END AS province,
        ARRAY(SELECT oi.photo_id::text FROM order_items oi WHERE oi.order_id = o.id ORDER BY oi.photo_id)
          AS photo_ids
      FROM orders o
      JOIN events e ON e.id = o.event_id AND e.deleted_at IS NULL
      JOIN users u ON u.id = o.user_id
      LEFT JOIN cantons sc ON sc.id = o.snap_canton_id
      LEFT JOIN provinces sp ON sp.id = o.snap_province_id
      LEFT JOIN customer_profiles cp ON cp.user_id = o.user_id
      LEFT JOIN cantons pc ON pc.id = cp.canton_id
      LEFT JOIN provinces pp ON pp.id = cp.province_id
      WHERE (${criteria.allEvents}::boolean OR o.event_id = ANY(${criteria.eventIds}::uuid[]))
        AND ( (o.status IN ('paid', 'delivered')
               AND o.paid_at >= ${from}::timestamptz AND o.paid_at < ${until}::timestamptz)
           OR (${criteria.includeGifted}::boolean AND o.status = 'gifted'
               AND COALESCE(o.delivered_at, o.created_at) >= ${from}::timestamptz
               AND COALESCE(o.delivered_at, o.created_at) < ${until}::timestamptz) )
    `

    return rows.map((row) => ({
      orderId: row.order_id,
      userId: row.user_id,
      eventId: row.event_id,
      eventName: row.event_name,
      effectiveAt: row.effective_at,
      isGifted: row.is_gifted,
      photoIds: row.photo_ids,
      buyer: {
        firstName: row.first_name,
        lastName: row.last_name,
        email: row.email,
        phone: row.phone,
        place: joinPlace(row.canton, row.province),
      },
    }))
  }

  async findPhotoIdsByOrders(orderIds: string[], tx?: Prisma.TransactionClient): Promise<string[]> {
    if (orderIds.length === 0) return []
    const items = await (tx ?? this.prisma).orderItem.findMany({
      where: { order_id: { in: orderIds } },
      select: { photo_id: true },
      distinct: ['photo_id'],
      orderBy: { photo_id: 'asc' },
    })
    return items.map((item) => item.photo_id)
  }

  async findEventsByIds(ids: string[]): Promise<RaffleEventInfo[]> {
    if (ids.length === 0) return []
    const events = await this.prisma.event.findMany({
      where: { id: { in: ids }, deleted_at: null },
      select: {
        id: true,
        name: true,
        start_date: true,
        end_date: true,
        canton: { select: { name: true } },
        province: { select: { name: true } },
      },
    })
    return events.map((e) => ({
      id: e.id,
      name: e.name,
      startDate: toCalendarDateOnly(e.start_date),
      endDate: toCalendarDateOnly(e.end_date),
      place: joinPlace(e.canton?.name, e.province?.name),
    }))
  }
}
