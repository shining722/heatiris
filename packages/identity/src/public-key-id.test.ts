import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createAccount,
  exportPublicKey,
  formatPublicKeyId,
  normalizeAccount,
  parsePublicKeyId,
  readAccount,
  sign,
  toPublicView,
  verify,
  type HeatIrisAccount,
} from './index.js'

describe('formatPublicKeyId / parsePublicKeyId', () => {
  const raw = 'a'.repeat(64)

  it('formats hi + lowercase hex', () => {
    expect(formatPublicKeyId(raw)).toBe(`hi${raw}`)
    expect(formatPublicKeyId(`HI${raw.toUpperCase()}`)).toBe(`hi${raw}`)
  })

  it('parses with or without hi prefix', () => {
    expect(parsePublicKeyId(raw)).toBe(raw)
    expect(parsePublicKeyId(`hi${raw}`)).toBe(raw)
    expect(parsePublicKeyId(`0x${raw}`)).toBe(raw)
  })

  it('rejects invalid length', () => {
    expect(() => parsePublicKeyId('hiabcd')).toThrow(/invalid/)
  })
})

describe('account publicKeyId', () => {
  it('createAccount persists publicKeyId + publicKeyRaw', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'heatiris-id-'))
    const account = await createAccount({ dataDir: dir })
    expect(account.publicKeyId.startsWith('hi')).toBe(true)
    expect(account.publicKeyRaw).toHaveLength(64)
    expect(account.publicKeyId).toBe(`hi${account.publicKeyRaw}`)
    expect(account.publicKey).toBeUndefined()

    const view = toPublicView(account)
    expect(view.publicKey).toBe(account.publicKeyId)
    expect(view.publicKeyId).toBe(account.publicKeyId)

    const exported = await exportPublicKey(dir)
    expect(exported).toBe(account.publicKeyId)

    const { publicKey, signature } = await sign(dir, 'ping')
    expect(publicKey).toBe(account.publicKeyId)
    expect(verify(publicKey, 'ping', signature)).toBe(true)
    expect(verify(account.publicKeyRaw, 'ping', signature)).toBe(true)
  })

  it('migrates legacy bare publicKey on read', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'heatiris-legacy-'))
    const fresh = await createAccount({ dataDir: dir })
    const legacyDisk = {
      version: 1 as const,
      publicKey: fresh.publicKeyRaw,
      encryptedPrivateKey: fresh.encryptedPrivateKey,
      profile: fresh.profile,
      createdAt: fresh.createdAt,
      updatedAt: fresh.updatedAt,
    }
    await writeFile(join(dir, 'account.json'), `${JSON.stringify(legacyDisk, null, 2)}\n`)

    const loaded = await readAccount(dir)
    expect(loaded).not.toBeNull()
    expect(loaded!.publicKeyId).toBe(`hi${fresh.publicKeyRaw}`)
    expect(loaded!.publicKeyRaw).toBe(fresh.publicKeyRaw)

    const n = normalizeAccount(legacyDisk as unknown as HeatIrisAccount)
    expect(n.publicKeyId).toBe(`hi${fresh.publicKeyRaw}`)
  })
})
