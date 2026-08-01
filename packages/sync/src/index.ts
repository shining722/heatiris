/**
 * @heatiris/sync — Phase B local feed packer / Ed25519 verifier + local/file relay.
 */

export { canonicalize } from './canonical.js'
export {
  sha256Hex,
  eventLeafHash,
  merkleRootFromLeaves,
  merkleRootOfEvents,
  batchHash,
} from './merkle.js'
export {
  selectFeedEvents,
  levelsFromSettings,
  buildFeedBatchBody,
  signFeedBatchBody,
  packFeedBatch,
  packFeedFromDataDir,
  type PackFeedOptions,
  type PackFeedResult,
  type PackFromDataDirOptions,
} from './pack.js'
export {
  verifyFeedBatch,
  type VerifyFeedOk,
  type VerifyFeedErr,
  type VerifyFeedResult,
  type VerifyFeedOptions,
} from './verify.js'
export {
  LocalRelay,
  createLocalRelay,
  LOCAL_RELAY_HTTP,
  LOCAL_RELAY_MAX_BATCH_BYTES,
  DEFAULT_LOCAL_RELAY_BASE_URL,
  type LocalRelayMode,
  type LocalRelayOptions,
  type LocalRelayAcceptResult,
  type LocalRelayAcceptOk,
  type LocalRelayAcceptErr,
  type LocalRelayStatus,
  type LocalRelayFirehoseOpts,
  type LocalRelayFirehoseResult,
} from './relay.js'
export {
  FileRelay,
  createFileRelay,
  FILE_RELAY_BATCHES_NAME,
  type FileRelayOptions,
  type FileRelayStatus,
  type FileRelayPersistedEntry,
} from './file-relay.js'
