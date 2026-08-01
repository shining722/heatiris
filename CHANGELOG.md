# Changelog

All notable changes to the HeatIris public kit skeleton.

Format inspired by Keep a Changelog. Versions follow SemVer once tagged.

## [Unreleased]

### Phase B — Local sync feed + loopback relay (no public hosting)

- `@heatiris/sync` — pack/verify + in-memory `LocalRelay` (Ed25519, Merkle, grants, secret redline).
- CLI: `hi feed pack` / `verify` / `push` / `pull` (`--relay` default `http://127.0.0.1:7788` or `inproc`).
- Serve: `POST /api/relay/v0/batch`, `GET /api/relay/v0/firehose?since=`, `GET /api/relay/v0/status`; also `POST /api/feed/pack`.
- Successful push credits `@heatiris/points` ledger (L0–L2 weights; granted L3/L4 earn 0).
- Example: `examples/relay.pipeline.yaml` (init → ingest → pack → push inproc → points balance).
- Protocol: `protocol/SYNC_FEED_V0.md` §3 `/api/relay/v0/*`.

### Phase A — Identity / hi / pipeline / serve

- `@heatiris/identity` — Ed25519 keypair account; encrypted privkey in `.heatiris/account.json`; optional email/phone (L3).
- Canonical account id **`hi` + lowercase pubkey hex** (`publicKeyId` + `publicKeyRaw`); `formatPublicKeyId` / `parsePublicKeyId`; legacy bare hex normalized on read.
- **D1 frozen Ed25519**; seed hosting deferred (protocol-first). See design `2607300030` / FAQ `2607302245`.
- CLI bins: `heatiris` (primary) + `hi` (alias); commands `account`, `run <pipeline.yaml>`, `serve`.
- Example pipeline: `examples/analyze.pipeline.yaml` (init → ingest → analyze → points).
- `heatiris serve --port 7788` — local JSON API + upgraded `client/` UI.
- Sync script copies `heatiris-identity` → `packages/identity`.

### M0 — Skeleton & branding

- Public-folder mirror under `opensource/heatiris/` (README, licensing stubs).
- Package scaffolds: `@heatiris/schema`, `@heatiris/core`, `@heatiris/cli`.
- Brand split documented: HeatIris is a separate open-source product track.

### M1 — Layers & CLI runtime

- Canonical **L0–L4** sensitivity layers aligned with design `2607292310`
  (L0 coarse macros · L1 fine UI acts · L2 structure/nav · L3 personal · L4 financial).
- CLI loads TypeScript via `tsx` (`bin/heatiris.mjs` → `src/main.ts`).
- Commands: `init`, `sync`, `ingest`, `stats`, `layers`, `analyze`, `points`.
- Root script: `pnpm heatiris -- …`.
- Example fixture: `examples/toy-events.ndjson` (L0–L4 kinds).
- Community stubs: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`,
  `LICENSE.COMMUNITY`, `protocol/DATA_LICENSE.md`, `protocol/SOFTWARE_USE.md`.

### M2 — Client stub & analyze / reward hook

- Static client demo: `client/index.html` sync UX with L0–L4 copy + join rules
  (L2=structure, L3=personal, L4=financial; L3/L4 local-only toggles).
- `@heatiris/reward` beamSearch wired through CLI `analyze` (empty graph → guidance).
- `@heatiris/points` ledger + `heatiris points` (`balance` / `earn-demo` / `redeem`).
- Package README mirrors under `docs/packages/`.
- Smoke: init → ingest toy NDJSON (10 events, all layers) → stats (Cozo ok) → analyze → points.
- Self-contained workspace mirror: `pnpm-workspace.yaml`, `scripts/sync-from-monorepo.mjs`,
  packages under `packages/{schema,core,cli,reward,points}`, root scripts + GitHub Actions CI.

### Still before first public tag

- Counsel-approved SPDX / Fair Source text (replace stubs).
- SECURITY report mailbox / GitHub private advisory URL.
- `git init` this tree as its own repo + first remote (do **not** push from the upstream private monorepo checkout).
- Published npm package names (currently `private: true`).
- Strip or vend monorepo-only design doc links (`../../docs/design/...`) for standalone readers.
- Signed release artifacts.
