/** The three groups a person can belong to; each person belongs to the highest that applies. */
export type FeatureFlagSegment = 'platform' | 'tenants' | 'customers'

/** Who a flag is evaluated for. `null` stands for a visitor without a session. */
export interface FeatureFlagSubject {
  userId: string
  email: string
  tenantId: string | null
  isPlatform: boolean
}

export function segmentOf(subject: FeatureFlagSubject): FeatureFlagSegment {
  if (subject.isPlatform) return 'platform'
  return subject.tenantId ? 'tenants' : 'customers'
}
