import { parsePhoneNumberFromString } from 'libphonenumber-js/max'
import { toMobilePhone } from '../../../shared/http/decorators/mobile-phone.decorator'

export interface CampaignCandidate {
  userId: string
  firstName: string | null
  phone: string | null
}

export interface CampaignRecipient {
  userId: string
  firstName: string
  phone: string
  country: string
}

export type SkipReason =
  | 'invalid_phone'
  | 'no_name'
  | 'united_states'
  | 'duplicate_phone'
  | 'opted_out'
  | 'already_in_campaign'

export interface CampaignAudience {
  recipients: CampaignRecipient[]
  skipped: { userId: string; reason: SkipReason }[]
}

/** First word of the name, on one line: a template parameter refuses line breaks. */
function greetingName(firstName: string | null): string | null {
  const [word] = (firstName ?? '').trim().split(/\s+/)
  return word ? word.charAt(0).toLocaleUpperCase('es') + word.slice(1) : null
}

/**
 * The order a campaign writes in: people whose recap carries their own photos first, then by orders
 * placed. A sending limit that cuts the run short then leaves out the ones with the least to see, and
 * of the accounts that share a phone the buyer keeps it.
 */
export function buyersFirst<T extends { hasPurchase: boolean; orders: number }>(people: T[]): T[] {
  return [...people].sort(
    (a, b) => Number(b.hasPurchase) - Number(a.hasPurchase) || b.orders - a.orders,
  )
}

/**
 * Who a campaign writes to, and why each of the others is left out. Of the accounts that share a
 * phone only the first of the list gets the message, so callers order it by who should win.
 */
export function buildAudience(
  candidates: CampaignCandidate[],
  known: { optedOut: Set<string>; usersInCampaign: Set<string>; phonesInCampaign: Set<string> },
): CampaignAudience {
  const audience: CampaignAudience = { recipients: [], skipped: [] }
  const taken = new Set<string>()

  for (const candidate of candidates) {
    const skip = (reason: SkipReason) => audience.skipped.push({ userId: candidate.userId, reason })

    const phone = toMobilePhone(candidate.phone)
    if (!phone) {
      skip('invalid_phone')
      continue
    }
    if (known.usersInCampaign.has(candidate.userId)) {
      skip('already_in_campaign')
      continue
    }
    if (known.phonesInCampaign.has(phone) || taken.has(phone)) {
      skip('duplicate_phone')
      continue
    }
    if (known.optedOut.has(phone)) {
      skip('opted_out')
      continue
    }
    const country = parsePhoneNumberFromString(phone)?.country ?? 'unknown'
    // Meta does not deliver marketing templates to United States numbers.
    if (country === 'US') {
      skip('united_states')
      continue
    }
    const firstName = greetingName(candidate.firstName)
    if (!firstName) {
      skip('no_name')
      continue
    }
    taken.add(phone)
    audience.recipients.push({ userId: candidate.userId, firstName, phone, country })
  }
  return audience
}
