/**
 * Tests for SyncSettings validation / assertSyncSettings (HeatIris sync policy).
 */
import { describe, expect, it } from 'vitest'
import {
  assertSyncSettings,
  DEFAULT_JOIN_GLOBAL,
  DEFAULT_LOCAL_SYNC,
  validateSyncSettings,
  type SyncSettings,
} from './sync'
import {
  isNeverSyncEvent,
  isSecretRedline,
  NEVER_SYNC_KINDS,
} from './event-catalog'
import { rejectFeedBatchBody, type FeedBatchBody } from './sync-feed-v0'

describe('assertSyncSettings / validateSyncSettings', () => {
  it('accepts DEFAULT_LOCAL_SYNC and DEFAULT_JOIN_GLOBAL', () => {
    expect(validateSyncSettings(DEFAULT_LOCAL_SYNC)).toBeNull()
    expect(validateSyncSettings(DEFAULT_JOIN_GLOBAL)).toBeNull()
    expect(() => assertSyncSettings(DEFAULT_JOIN_GLOBAL)).not.toThrow()
  })

  it('requires L0 when joinGlobalHotGraph', () => {
    const bad: SyncSettings = {
      enabled: true,
      joinGlobalHotGraph: true,
      levels: ['L1'],
    }
    expect(validateSyncSettings(bad)).toMatch(/L0/)
    expect(() => assertSyncSettings(bad)).toThrow(/L0/)
  })

  it('allows explicit L3/L4 when joinGlobalHotGraph', () => {
    const ok: SyncSettings = {
      enabled: true,
      joinGlobalHotGraph: true,
      levels: ['L0', 'L3', 'L4'],
    }
    expect(validateSyncSettings(ok)).toBeNull()
    expect(() => assertSyncSettings(ok)).not.toThrow()
  })

  it('allows L1/L2/L3/L4 opt-in with L0', () => {
    const ok: SyncSettings = {
      enabled: true,
      joinGlobalHotGraph: true,
      levels: ['L0', 'L1', 'L2', 'L3', 'L4'],
    }
    expect(validateSyncSettings(ok)).toBeNull()
  })

  it('rejects invalid SyncLevel', () => {
    const bad = {
      enabled: true,
      joinGlobalHotGraph: false,
      levels: ['L9'],
    } as unknown as SyncSettings
    expect(validateSyncSettings(bad)).toMatch(/invalid SyncLevel/)
  })

  it('rejects enabled with empty levels', () => {
    const bad: SyncSettings = {
      enabled: true,
      joinGlobalHotGraph: false,
      levels: [],
    }
    expect(validateSyncSettings(bad)).toMatch(/at least one/)
  })

  it('allows empty or http(s) relayUrl', () => {
    expect(
      validateSyncSettings({
        ...DEFAULT_LOCAL_SYNC,
        relayUrl: '',
      }),
    ).toBeNull()
    expect(
      validateSyncSettings({
        ...DEFAULT_JOIN_GLOBAL,
        relayUrl: 'https://heat.ipcoin.club',
      }),
    ).toBeNull()
    expect(
      validateSyncSettings({
        ...DEFAULT_LOCAL_SYNC,
        relayUrl: 'not-a-url',
      }),
    ).toMatch(/relayUrl/)
  })
})

describe('isSecretRedline / NEVER_SYNC_KINDS', () => {
  it('flags password / token / cookie / api_key kinds', () => {
    for (const k of NEVER_SYNC_KINDS) {
      expect(isSecretRedline(k)).toBe(true)
      expect(isNeverSyncEvent(k)).toBe(true)
    }
    expect(isSecretRedline('password')).toBe(true)
    expect(isSecretRedline('cookie')).toBe(true)
    expect(isSecretRedline('token')).toBe(true)
    expect(isSecretRedline('apikey')).toBe(true)
  })

  it('does not treat ordinary L3/L4 content as never-sync', () => {
    expect(isNeverSyncEvent('message_text')).toBe(false)
    expect(isNeverSyncEvent('payment_amount')).toBe(false)
    expect(isSecretRedline('message_text')).toBe(false)
  })
})

describe('rejectFeedBatchBody grants', () => {
  function baseBody(over: Partial<FeedBatchBody> = {}): FeedBatchBody {
    return {
      authorId: 'hi' + 'a'.repeat(64),
      seq: 0,
      prevBatchHash: null,
      merkleRoot: '0'.repeat(64),
      createdAt: 0,
      joinGlobalHotGraph: true,
      levels: ['L0'],
      events: [{ id: '1', kind: 'session_start', layer: 'L0', ts: 0 }],
      ...over,
    }
  }

  it('accepts L3/L4 with explicit grant flags', () => {
    const body = baseBody({
      levels: ['L0', 'L3', 'L4'],
      grantL3: true,
      grantL4: true,
      events: [
        { id: '1', kind: 'session_start', layer: 'L0', ts: 0 },
        { id: '2', kind: 'message_text', layer: 'L3', ts: 1 },
        { id: '3', kind: 'payment_amount', layer: 'L4', ts: 2 },
      ],
    })
    expect(rejectFeedBatchBody(body)).toBeNull()
  })

  it('rejects L3 without grantL3', () => {
    const body = baseBody({
      levels: ['L0', 'L3'],
      events: [{ id: '1', kind: 'message_text', layer: 'L3', ts: 0 }],
    })
    expect(rejectFeedBatchBody(body)).toBe('LAYER_L3')
  })

  it('rejects secret redline even with grantL3', () => {
    const body = baseBody({
      levels: ['L0', 'L3'],
      grantL3: true,
      events: [{ id: '1', kind: 'password_secret', layer: 'L3', ts: 0 }],
    })
    expect(rejectFeedBatchBody(body)).toBe('SECRET_REDLINE')
  })
})
