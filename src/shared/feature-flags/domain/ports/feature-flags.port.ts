import type { FeatureFlagKey, FeatureFlagSnapshot } from '../feature-flag-catalog'
import type { FeatureFlagSubject } from '../feature-flag-subject'

/**
 * The only door business code has to feature flags. The engine behind it can change; callers never
 * import its SDK. Evaluation is local and synchronous, and never throws: no answer means off.
 */
export interface IFeatureFlags {
  /** Whether one flag is on for this subject (`null`: a visitor without a session). */
  isOn(key: FeatureFlagKey, subject: FeatureFlagSubject | null): boolean
  /** Every catalog flag evaluated for this subject, as the front receives them. */
  snapshot(subject: FeatureFlagSubject | null): FeatureFlagSnapshot
}

export const FEATURE_FLAGS = Symbol('FEATURE_FLAGS')
