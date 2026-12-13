import { type FeatureFlagSubject, segmentOf } from './feature-flag-subject'

const subject = (over: Partial<FeatureFlagSubject>): FeatureFlagSubject => ({
  userId: 'user-1',
  email: 'rider@example.com',
  tenantId: null,
  isPlatform: false,
  ...over,
})

describe('segmentOf', () => {
  it('puts the platform tenant above any other tenant', () => {
    expect(segmentOf(subject({ tenantId: 'tenant-1', isPlatform: true }))).toBe('platform')
  })

  it('puts a member of another tenant in tenants', () => {
    expect(segmentOf(subject({ tenantId: 'tenant-2' }))).toBe('tenants')
  })

  it('puts a person without a tenant in customers', () => {
    expect(segmentOf(subject({}))).toBe('customers')
  })
})
