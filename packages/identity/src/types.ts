/**
 * HeatIris identity types — keypair = account; profile fields are L3 local-only.
 */

/** Profile metadata: never L0 sync by default (tag L3). */
export interface AccountProfile {
  email?: string
  phone?: string
  displayName?: string
  /** Sensitivity tag for profile fields — always L3. */
  layerTag: 'L3'
}

/** On-disk AES-256-GCM wrap of PKCS8 private key. */
export interface EncryptedPrivateKey {
  alg: 'aes-256-gcm'
  /** scrypt salt (hex) */
  salt: string
  /** GCM iv (hex) */
  iv: string
  /** ciphertext (hex) */
  ciphertext: string
  /** GCM auth tag (hex) */
  tag: string
  /** scrypt N parameter recorded for future-proofing */
  scryptN: number
}

/**
 * Local account file (`.heatiris/account.json`).
 * Canonical id = `publicKeyId` (`hi` + lowercase raw hex).
 * Crypto ops use `publicKeyRaw` (64 hex chars).
 */
export interface HeatIrisAccount {
  version: 1
  /** Canonical account id: `hi` + 64 lowercase hex chars. */
  publicKeyId: string
  /** Raw Ed25519 public key (32 bytes) as lowercase hex — for sign/verify. */
  publicKeyRaw: string
  /**
   * @deprecated Legacy bare hex id. Migrated accounts may still carry this;
   * readers normalize to publicKeyId + publicKeyRaw.
   */
  publicKey?: string
  encryptedPrivateKey: EncryptedPrivateKey
  profile: AccountProfile
  createdAt: string
  updatedAt: string
}

/** Safe view without private material. Display ids are always `hi…`. */
export interface AccountPublicView {
  /** Canonical display / account id (`hi` + hex). */
  publicKey: string
  /** Same as publicKey — explicit alias for API consumers. */
  publicKeyId: string
  profile: AccountProfile
  createdAt: string
  updatedAt: string
  /** Signing algorithm (always Ed25519). */
  alg: 'ed25519'
  /** Private-key wrap algorithm. */
  wrap: 'aes-256-gcm'
}

export const ACCOUNT_FILE_NAME = 'account.json' as const
export const ACCOUNT_VERSION = 1 as const
export const DEFAULT_PROFILE_LAYER = 'L3' as const
