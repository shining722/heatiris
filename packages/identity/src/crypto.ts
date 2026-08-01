/**
 * Ed25519 keypair + AES-256-GCM private-key wrap via Node crypto.
 */

import {
  createCipheriv,
  createDecipheriv,
  generateKeyPairSync,
  randomBytes,
  scryptSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
} from 'node:crypto'
import { parsePublicKeyId } from './public-key-id.js'
import type { EncryptedPrivateKey } from './types.js'

const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const KEY_LEN = 32
const IV_LEN = 12

/** Default local passphrase when caller omits one (documented weak local wrap). */
export const DEFAULT_LOCAL_PASSPHRASE = 'heatiris-local' as const

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  })
}

export interface GeneratedKeypair {
  publicKeyHex: string
  privateKeyDer: Buffer
  privateKey: KeyObject
  publicKey: KeyObject
}

/** Generate Ed25519 keypair; return raw public hex + PKCS8 DER private. */
export function generateEd25519Keypair(): GeneratedKeypair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const publicKeyHex = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex')
  const privateKeyDer = privateKey.export({ type: 'pkcs8', format: 'der' }) as Buffer
  return { publicKeyHex, privateKeyDer, privateKey, publicKey }
}

/** Encrypt PKCS8 DER private key with AES-256-GCM (key = scrypt(passphrase)). */
export function encryptPrivateKey(
  privateKeyDer: Buffer,
  passphrase: string = DEFAULT_LOCAL_PASSPHRASE,
): EncryptedPrivateKey {
  const salt = randomBytes(16)
  const iv = randomBytes(IV_LEN)
  const key = deriveKey(passphrase, salt)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([cipher.update(privateKeyDer), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    alg: 'aes-256-gcm',
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    ciphertext: enc.toString('hex'),
    tag: tag.toString('hex'),
    scryptN: SCRYPT_N,
  }
}

/** Decrypt to PKCS8 KeyObject. */
export function decryptPrivateKey(
  wrapped: EncryptedPrivateKey,
  passphrase: string = DEFAULT_LOCAL_PASSPHRASE,
): KeyObject {
  if (wrapped.alg !== 'aes-256-gcm') {
    throw new Error(`unsupported private key alg: ${wrapped.alg}`)
  }
  const salt = Buffer.from(wrapped.salt, 'hex')
  const iv = Buffer.from(wrapped.iv, 'hex')
  const ciphertext = Buffer.from(wrapped.ciphertext, 'hex')
  const tag = Buffer.from(wrapped.tag, 'hex')
  const key = deriveKey(passphrase, salt)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  const der = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })
}

/**
 * Rebuild public KeyObject from raw 32-byte hex or `hi…` id (SPKI wrap).
 * Strips `hi` prefix when present so decrypt/sign paths stay prefix-agnostic.
 */
export function publicKeyFromHex(publicKeyHexOrId: string): KeyObject {
  const hex = parsePublicKeyId(publicKeyHexOrId)
  const raw = Buffer.from(hex, 'hex')
  if (raw.length !== 32) {
    throw new Error(`Ed25519 public key must be 32 bytes, got ${raw.length}`)
  }
  // SPKI for Ed25519: 12-byte OID prefix + 32 raw bytes
  const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex')
  const der = Buffer.concat([spkiPrefix, raw])
  return createPublicKey({ key: der, format: 'der', type: 'spki' })
}

/** Sign message bytes; return hex signature. */
export function signMessage(privateKey: KeyObject, message: string | Buffer): string {
  const data = typeof message === 'string' ? Buffer.from(message, 'utf8') : message
  return cryptoSign(null, data, privateKey).toString('hex')
}

/** Verify hex signature against public key hex or `hi…` id. */
export function verifyMessage(
  publicKeyHexOrId: string,
  message: string | Buffer,
  signatureHex: string,
): boolean {
  const data = typeof message === 'string' ? Buffer.from(message, 'utf8') : message
  const sig = Buffer.from(signatureHex, 'hex')
  try {
    return cryptoVerify(null, data, publicKeyFromHex(publicKeyHexOrId), sig)
  } catch {
    return false
  }
}
