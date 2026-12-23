import { createHmac, timingSafeEqual } from 'node:crypto'

/** Compares without telling, by its duration, how much of the value was right. */
export function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** `X-Hub-Signature-256`: HMAC of the raw body with the app secret. No secret, no valid signature. */
export function isSignedByMeta(
  rawBody: Buffer | undefined,
  header: string | undefined,
  appSecret: string,
): boolean {
  if (!rawBody || !header || !appSecret) return false
  const expected = `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`
  return sameSecret(header, expected)
}
