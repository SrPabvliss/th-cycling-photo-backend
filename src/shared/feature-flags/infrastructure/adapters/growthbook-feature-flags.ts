import { GrowthBookClient, setPolyfills } from '@growthbook/growthbook'
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EventSource } from 'eventsource'
import {
  ALL_FLAGS_OFF,
  FEATURE_FLAG_KEYS,
  type FeatureFlagKey,
  type FeatureFlagSnapshot,
} from '../../domain/feature-flag-catalog'
import { type FeatureFlagSubject, segmentOf } from '../../domain/feature-flag-subject'
import type { IFeatureFlags } from '../../domain/ports/feature-flags.port'

const INIT_TIMEOUT_MS = 3000
const RETRY_DELAY_MS = 30_000

/**
 * Feature flags evaluated by the GrowthBook SDK inside this process. The flag definitions are
 * downloaded once and kept current over a stream; attribute values (ids, emails) never leave the
 * backend. Without a client key, or until the first download succeeds, every flag is off.
 */
@Injectable()
export class GrowthBookFeatureFlags implements IFeatureFlags, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GrowthBookFeatureFlags.name)
  private readonly clientKey: string
  private readonly apiHost: string
  private client: GrowthBookClient | null = null
  private retryTimer: NodeJS.Timeout | null = null

  constructor(config: ConfigService) {
    this.clientKey = config.get<string>('featureFlags.growthbookClientKey', '') ?? ''
    this.apiHost = config.get<string>('featureFlags.growthbookApiHost', '') ?? ''
  }

  onModuleInit(): void {
    if (this.clientKey === '') {
      this.logger.warn('GROWTHBOOK_CLIENT_KEY is not set: every feature flag evaluates to off')
      return
    }

    setPolyfills({ EventSource })
    this.client = new GrowthBookClient({ apiHost: this.apiHost, clientKey: this.clientKey })
    // Boot never waits for the flag engine: flags are off until the definitions arrive.
    void this.load()
  }

  onModuleDestroy(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.client?.destroy({ destroyAllStreams: true })
    this.client = null
  }

  isOn(key: FeatureFlagKey, subject: FeatureFlagSubject | null): boolean {
    if (!this.client) return false
    try {
      return this.client.isOn(key, { attributes: this.attributesOf(subject) })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.logger.error(`Failed to evaluate feature flag ${key}: ${message}`)
      return false
    }
  }

  snapshot(subject: FeatureFlagSubject | null): FeatureFlagSnapshot {
    const snapshot = ALL_FLAGS_OFF()
    for (const key of FEATURE_FLAG_KEYS) snapshot[key] = this.isOn(key, subject)
    return snapshot
  }

  /** What a targeting rule can compare. `now` lets a rule open a flag from a date on. */
  private attributesOf(subject: FeatureFlagSubject | null): Record<string, unknown> {
    const now = new Date().toISOString()
    if (!subject) return { loggedIn: false, now }

    return {
      id: subject.userId,
      email: subject.email,
      tenantId: subject.tenantId,
      segment: segmentOf(subject),
      loggedIn: true,
      now,
    }
  }

  private async load(): Promise<void> {
    if (!this.client) return
    try {
      const result = await this.client.init({ timeout: INIT_TIMEOUT_MS, streaming: true })
      if (result.success) {
        this.logger.log(`Feature flag definitions loaded (${result.source})`)
        return
      }
      this.logger.warn('Feature flag definitions did not load; flags stay off, retrying')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.logger.warn(`Feature flag definitions failed to load: ${message}; retrying`)
    }

    this.retryTimer = setTimeout(() => void this.load(), RETRY_DELAY_MS)
    this.retryTimer.unref()
  }
}
