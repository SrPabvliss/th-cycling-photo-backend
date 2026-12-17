import {
  CONSENT_TYPE,
  POLICY_VERSIONS,
  REQUIRED_CONSENT_TYPES,
  REVOCABLE_CONSENT_TYPES,
} from './consent.constants'

describe('consent.constants', () => {
  it('keeps the buyer policy version independent of the tenant one', () => {
    expect(POLICY_VERSIONS[CONSENT_TYPE.TERMS_PRIVACY]).toBe('2026-08-16')
    expect(POLICY_VERSIONS[CONSENT_TYPE.TERMS_TENANT]).toBe('2026-08-23')
  })

  it('does not force the tenant terms on everyone', () => {
    expect(REQUIRED_CONSENT_TYPES).not.toContain(CONSENT_TYPE.TERMS_TENANT)
  })

  it('versions the electronic invoice consent on its own', () => {
    expect(POLICY_VERSIONS[CONSENT_TYPE.ELECTRONIC_INVOICE]).toBe('2026-11-02')
  })

  it('does not ask every user for the electronic invoice consent at login', () => {
    expect(REQUIRED_CONSENT_TYPES).not.toContain(CONSENT_TYPE.ELECTRONIC_INVOICE)
  })

  it('keeps the community experience consent optional and revocable', () => {
    expect(REQUIRED_CONSENT_TYPES).not.toContain(CONSENT_TYPE.COMMUNITY_EXPERIENCE)
    expect(REVOCABLE_CONSENT_TYPES).toContain(CONSENT_TYPE.COMMUNITY_EXPERIENCE)
  })
})
