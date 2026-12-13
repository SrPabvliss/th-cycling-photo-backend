/**
 * Every feature flag this backend knows. A key is kebab-case, permanent and never reused for a
 * different meaning: retire the flag and its code together, then pick a new key.
 *
 * All flags are on/off and evaluate to off when the flag engine has no answer (not configured,
 * unreachable, flag unknown or switched off for the environment), so "off" must always be what
 * production does today and the new behaviour sits behind "on".
 */
export const FEATURE_FLAG_KEYS = [
  /** Home: the house ad band goes before the volume price band. */
  'landing-ad-before-pricing',
  /** Home: the volume price band uses its short title. */
  'landing-price-title-short',
  /** The 2026 recap exists for this person: "Mis fotos" gains its Recaps tab. */
  'recap-2026',
  /** Home: the entry banner to the 2026 recap, above the recent events. */
  'recap-2026-banner',
] as const

export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number]

/** Every catalog flag, evaluated for one subject. */
export type FeatureFlagSnapshot = Record<FeatureFlagKey, boolean>

export const ALL_FLAGS_OFF = (): FeatureFlagSnapshot =>
  Object.fromEntries(FEATURE_FLAG_KEYS.map((key) => [key, false])) as FeatureFlagSnapshot
