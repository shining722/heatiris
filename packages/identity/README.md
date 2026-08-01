# `@heatiris/identity`

Keypair-first local account for HeatIris.

- **Account id** = `hi` + lowercase hex of Ed25519 raw public key (32 bytes → 64 hex)
- **On disk** = `publicKeyId` (`hi…`) + `publicKeyRaw` (hex) in `.heatiris/account.json`; private key AES-256-GCM wrapped (scrypt)
- **Helpers** = `formatPublicKeyId` / `parsePublicKeyId` (accept with or without `hi` for migration)
- **Profile** (`email` / `phone` / `displayName`) — optional, tagged **L3**, never L0 sync by default
- **API**: `createAccount`, `deleteAccount`, `sign` / `verify` challenge stubs for future sync
  - Recreate: `deleteAccount` then `createAccount`, or `createAccount({ force: true })`
  - Legacy accounts with bare `publicKey` hex: normalized on read; crypto still uses raw hex

```ts
import { createAccount, sign, verify, formatPublicKeyId } from '@heatiris/identity'

await createAccount({ dataDir: '.heatiris' })
const { publicKey, signature } = await sign('.heatiris', 'challenge')
// publicKey is hi…
verify(publicKey, 'challenge', signature) // true
verify(formatPublicKeyId(publicKey.slice(2)), 'challenge', signature) // also true
```

Default wrap passphrase is `heatiris-local` (weak local stub). Pass a real passphrase in production paths later.
