/**
 * @heatiris/relay — standalone multi-client seed relay (HTTP + file persist).
 */

export {
  startSeedRelayServer,
  resolveSeedRelayOptions,
  SEED_RELAY_HTTP,
  DEFAULT_SEED_RELAY_PORT,
  DEFAULT_SEED_RELAY_HOST,
  type SeedRelayServer,
  type SeedRelayServerOptions,
} from './server.js'
export { main } from './main.js'
