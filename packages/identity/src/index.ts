/**
 * @heatiris/identity — keypair-first local account for HeatIris.
 *
 * AccountId = `hi` + Ed25519 public key hex. Private key AES-GCM wrapped under
 * `.heatiris/account.json`. Optional email/phone are L3 local profile fields
 * (never L0 sync by default).
 */

export type {
  AccountProfile,
  EncryptedPrivateKey,
  HeatIrisAccount,
  AccountPublicView,
} from './types.js'
export {
  ACCOUNT_FILE_NAME,
  ACCOUNT_VERSION,
  DEFAULT_PROFILE_LAYER,
} from './types.js'

export {
  PUBLIC_KEY_ID_PREFIX,
  formatPublicKeyId,
  parsePublicKeyId,
  isPublicKeyId,
} from './public-key-id.js'

export {
  DEFAULT_LOCAL_PASSPHRASE,
  generateEd25519Keypair,
  encryptPrivateKey,
  decryptPrivateKey,
  publicKeyFromHex,
  signMessage,
  verifyMessage,
} from './crypto.js'

export {
  accountPath,
  readAccount,
  writeAccount,
  deleteAccount,
  normalizeAccount,
  toPublicView,
  createAccount,
  setAccountEmail,
  setAccountPhone,
  sign,
  verify,
  exportPublicKey,
  type CreateAccountOptions,
} from './account.js'
