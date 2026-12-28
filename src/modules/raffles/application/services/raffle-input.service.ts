import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import { AppException, ErrorCode } from '@shared/domain'
import {
  type IRaffleOrdersReader,
  RAFFLE_ORDERS_READER,
} from '../../domain/ports/raffle-orders-reader.port'
import type { SaveRaffleData } from '../../domain/ports/raffle-repository.port'
import {
  assertTicketCriteria,
  DEFAULT_RESPONSE_RULES,
  isValidResponseRules,
  type ResponseRules,
} from '../../domain/raffle-state'
import type { TicketMode } from '../../domain/raffle-tickets'

export const PRIZE_PHOTO_KEY_PREFIX = 'raffles/prizes/'

export interface RaffleInput {
  name: string
  scheduledAt: Date
  paidFrom: string
  paidTo: string
  allEvents: boolean
  eventIds: string[]
  includeGifted: boolean
  ticketMode: TicketMode
  /** Fields left out keep the stored rules (or the defaults on create). */
  response: Partial<ResponseRules>
  prizes: { id?: string; name: string; photoKey?: string | null }[]
}

/** Checks a create/edit body against the data it points to and turns it into what is stored. */
@Injectable()
export class RaffleInputService {
  constructor(@Inject(RAFFLE_ORDERS_READER) private readonly ordersReader: IRaffleOrdersReader) {}

  async toSaveData(
    input: RaffleInput,
    stored: ResponseRules = DEFAULT_RESPONSE_RULES,
  ): Promise<SaveRaffleData> {
    assertTicketCriteria(input)

    const response: ResponseRules = {
      window: input.response.window ?? stored.window,
      minutes: input.response.minutes ?? stored.minutes,
      alternatesPerPrize: input.response.alternatesPerPrize ?? stored.alternatesPerPrize,
    }
    // The fields are each well-formed (DTO); together they must make one of the two windows.
    if (!isValidResponseRules(response)) {
      throw new AppException(
        'raffle.invalid_response_rules',
        HttpStatus.BAD_REQUEST,
        ErrorCode.VALIDATION_FAILED,
      )
    }

    const eventIds = input.allEvents ? [] : [...new Set(input.eventIds)]
    if (eventIds.length > 0) {
      const found = await this.ordersReader.findEventsByIds(eventIds)
      if (found.length !== eventIds.length) throw AppException.businessRule('raffle.unknown_event')
    }

    const keptIds = input.prizes.flatMap((p) => (p.id ? [p.id] : []))
    if (new Set(keptIds).size !== keptIds.length) {
      throw AppException.businessRule('raffle.duplicate_prize')
    }

    // Only keys this module handed out: anything else could point at another tenant's files.
    // The photo URL is never stored: readers sign one from the key (private bucket).
    for (const { photoKey } of input.prizes) {
      if (photoKey == null) continue
      if (!photoKey.startsWith(PRIZE_PHOTO_KEY_PREFIX) || photoKey.includes('..')) {
        throw AppException.businessRule('raffle.invalid_photo_key')
      }
    }
    const prizes = input.prizes

    return {
      name: input.name,
      scheduledAt: input.scheduledAt,
      paidFrom: input.paidFrom,
      paidTo: input.paidTo,
      allEvents: input.allEvents,
      eventIds,
      includeGifted: input.includeGifted,
      ticketMode: input.ticketMode,
      response,
      prizes,
    }
  }
}
