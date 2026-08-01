/**
 * Local account persistence under `.heatiris/account.json`.
 */

import { access, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  DEFAULT_LOCAL_PASSPHRASE,
  decryptPrivateKey,
  encryptPrivateKey,
  generateEd25519Keypair,
  signMessage,
  verifyMessage,
} from './crypto.js'
import { formatPublicKeyId, parsePublicKeyId } from './public-key-id.js'
import {
  ACCOUNT_FILE_NAME,
  ACCOUNT_VERSION,
  DEFAULT_PROFILE_LAYER,
  type AccountPublicView,
  type HeatIrisAccount,
} from './types.js'

export function accountPath(dataDir: string): string {
  return join(dataDir, ACCOUNT_FILE_NAME)
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p)
    return true
  } catch {
    return false
  }
}

/** Normalize on-disk / in-memory account to publicKeyId + publicKeyRaw. */
export function normalizeAccount(raw: HeatIrisAccount): HeatIrisAccount {
  let hexSource: string | undefined
  if (raw.publicKeyRaw) {
    hexSource = raw.publicKeyRaw
  } else if (raw.publicKeyId) {
    hexSource = raw.publicKeyId
  } else if (raw.publicKey) {
    hexSource = raw.publicKey
  }
  if (!hexSource) {
    throw new Error('invalid account.json — missing publicKeyId / publicKeyRaw / publicKey')
  }
  const publicKeyRaw = parsePublicKeyId(hexSource)
  const publicKeyId = formatPublicKeyId(publicKeyRaw)
  const { publicKey: _legacy, ...rest } = raw
  return {
    ...rest,
    version: ACCOUNT_VERSION,
    publicKeyId,
    publicKeyRaw,
  }
}

/** Persistable shape: publicKeyId + publicKeyRaw only (no legacy publicKey). */
function toPersistable(account: HeatIrisAccount): HeatIrisAccount {
  const n = normalizeAccount(account)
  return {
    version: ACCOUNT_VERSION,
    publicKeyId: n.publicKeyId,
    publicKeyRaw: n.publicKeyRaw,
    encryptedPrivateKey: n.encryptedPrivateKey,
    profile: n.profile,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  }
}

export async function readAccount(dataDir: string): Promise<HeatIrisAccount | null> {
  const p = accountPath(dataDir)
  if (!(await pathExists(p))) return null
  const text = await readFile(p, 'utf8')
  const parsed = JSON.parse(text) as HeatIrisAccount
  if (parsed.version !== ACCOUNT_VERSION || !parsed.encryptedPrivateKey) {
    throw new Error('invalid account.json')
  }
  return normalizeAccount(parsed)
}

export async function writeAccount(dataDir: string, account: HeatIrisAccount): Promise<void> {
  await mkdir(dataDir, { recursive: true })
  const body = toPersistable(account)
  await writeFile(accountPath(dataDir), `${JSON.stringify(body, null, 2)}\n`, 'utf8')
}

/** Remove `account.json`. Returns true if a file was deleted. */
export async function deleteAccount(dataDir: string): Promise<boolean> {
  const p = accountPath(dataDir)
  if (!(await pathExists(p))) return false
  await unlink(p)
  return true
}

export function toPublicView(account: HeatIrisAccount): AccountPublicView {
  const n = normalizeAccount(account)
  return {
    publicKey: n.publicKeyId,
    publicKeyId: n.publicKeyId,
    profile: n.profile,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    alg: 'ed25519',
    wrap: n.encryptedPrivateKey.alg,
  }
}

export interface CreateAccountOptions {
  dataDir: string
  /** Passphrase for AES wrap; default local stub. */
  passphrase?: string
  email?: string
  phone?: string
  displayName?: string
  /** Overwrite existing account.json */
  force?: boolean
}

/** Generate Ed25519 keypair and persist encrypted private key. */
export async function createAccount(opts: CreateAccountOptions): Promise<HeatIrisAccount> {
  const existing = await readAccount(opts.dataDir)
  if (existing && !opts.force) {
    throw new Error(
      `account already exists at ${accountPath(opts.dataDir)} (use force / --force to replace)`,
    )
  }
  const kp = generateEd25519Keypair()
  const now = new Date().toISOString()
  const publicKeyRaw = kp.publicKeyHex
  const account: HeatIrisAccount = {
    version: ACCOUNT_VERSION,
    publicKeyId: formatPublicKeyId(publicKeyRaw),
    publicKeyRaw,
    encryptedPrivateKey: encryptPrivateKey(
      kp.privateKeyDer,
      opts.passphrase ?? DEFAULT_LOCAL_PASSPHRASE,
    ),
    profile: {
      layerTag: DEFAULT_PROFILE_LAYER,
      ...(opts.email ? { email: opts.email } : {}),
      ...(opts.phone ? { phone: opts.phone } : {}),
      ...(opts.displayName ? { displayName: opts.displayName } : {}),
    },
    createdAt: now,
    updatedAt: now,
  }
  await writeAccount(opts.dataDir, account)
  return account
}

export async function setAccountEmail(
  dataDir: string,
  email: string,
): Promise<HeatIrisAccount> {
  const account = await readAccount(dataDir)
  if (!account) throw new Error('no account — run: heatiris account new')
  account.profile.email = email
  account.profile.layerTag = DEFAULT_PROFILE_LAYER
  account.updatedAt = new Date().toISOString()
  await writeAccount(dataDir, account)
  return account
}

export async function setAccountPhone(
  dataDir: string,
  phone: string,
): Promise<HeatIrisAccount> {
  const account = await readAccount(dataDir)
  if (!account) throw new Error('no account — run: heatiris account new')
  account.profile.phone = phone
  account.profile.layerTag = DEFAULT_PROFILE_LAYER
  account.updatedAt = new Date().toISOString()
  await writeAccount(dataDir, account)
  return account
}

/** Challenge stub for future sync — sign UTF-8 message → hex sig. */
export async function sign(
  dataDir: string,
  message: string,
  passphrase: string = DEFAULT_LOCAL_PASSPHRASE,
): Promise<{ publicKey: string; publicKeyId: string; signature: string }> {
  const account = await readAccount(dataDir)
  if (!account) throw new Error('no account — run: heatiris account new')
  const priv = decryptPrivateKey(account.encryptedPrivateKey, passphrase)
  const publicKeyId = account.publicKeyId
  return {
    publicKey: publicKeyId,
    publicKeyId,
    signature: signMessage(priv, message),
  }
}

/**
 * Verify challenge stub.
 * `publicKey` may be `hi…` or bare hex (migration).
 */
export function verify(publicKeyHexOrId: string, message: string, signatureHex: string): boolean {
  return verifyMessage(publicKeyHexOrId, message, signatureHex)
}

/** Export canonical public key id (`hi` + hex). */
export async function exportPublicKey(dataDir: string): Promise<string> {
  const account = await readAccount(dataDir)
  if (!account) throw new Error('no account — run: heatiris account new')
  return account.publicKeyId
}
