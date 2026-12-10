import type { ConfigService } from '@nestjs/config'
import { ALL_FLAGS_OFF } from '../../domain/feature-flag-catalog'
import { GrowthBookFeatureFlags } from './growthbook-feature-flags'

const mockClient = {
  init: jest.fn(),
  isOn: jest.fn(),
  destroy: jest.fn(),
}

jest.mock('@growthbook/growthbook', () => ({
  GrowthBookClient: jest.fn(() => mockClient),
  setPolyfills: jest.fn(),
}))
jest.mock('eventsource', () => ({ EventSource: class {} }))

const configWith = (clientKey: string): ConfigService =>
  ({
    get: (key: string, fallback: string) =>
      key === 'featureFlags.growthbookClientKey' ? clientKey : fallback,
  }) as unknown as ConfigService

const rider = { userId: 'user-1', email: 'rider@example.com', tenantId: null, isPlatform: false }

describe('GrowthBookFeatureFlags', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockClient.init.mockResolvedValue({ success: true, source: 'network' })
  })

  it('answers off for every flag when no client key is configured, without calling out', () => {
    const flags = new GrowthBookFeatureFlags(configWith(''))
    flags.onModuleInit()

    expect(flags.snapshot(rider)).toEqual(ALL_FLAGS_OFF())
    expect(mockClient.init).not.toHaveBeenCalled()
  })

  it('evaluates a signed-in user by id, email, tenant and segment', () => {
    mockClient.isOn.mockReturnValue(true)
    const flags = new GrowthBookFeatureFlags(configWith('sdk-test'))
    flags.onModuleInit()

    expect(flags.isOn('landing-price-title-short', { ...rider, tenantId: 'tenant-2' })).toBe(true)
    expect(mockClient.isOn).toHaveBeenCalledWith('landing-price-title-short', {
      attributes: {
        id: 'user-1',
        email: 'rider@example.com',
        tenantId: 'tenant-2',
        segment: 'tenants',
        loggedIn: true,
        now: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      },
    })
  })

  it('evaluates a visitor without a session with no identity at all', () => {
    mockClient.isOn.mockReturnValue(false)
    const flags = new GrowthBookFeatureFlags(configWith('sdk-test'))
    flags.onModuleInit()

    flags.isOn('landing-ad-before-pricing', null)

    expect(mockClient.isOn).toHaveBeenCalledWith('landing-ad-before-pricing', {
      attributes: { loggedIn: false, now: expect.any(String) },
    })
  })

  it('answers off when the engine throws instead of failing the request', () => {
    mockClient.isOn.mockImplementation(() => {
      throw new Error('boom')
    })
    const flags = new GrowthBookFeatureFlags(configWith('sdk-test'))
    flags.onModuleInit()

    expect(flags.snapshot(rider)).toEqual(ALL_FLAGS_OFF())
  })

  it('starts without waiting for the definitions and keeps flags off if they never load', async () => {
    mockClient.init.mockRejectedValue(new Error('no network'))
    mockClient.isOn.mockReturnValue(false)
    const flags = new GrowthBookFeatureFlags(configWith('sdk-test'))

    expect(() => flags.onModuleInit()).not.toThrow()
    await Promise.resolve()

    expect(flags.snapshot(null)).toEqual(ALL_FLAGS_OFF())
    flags.onModuleDestroy()
    expect(mockClient.destroy).toHaveBeenCalled()
  })
})
