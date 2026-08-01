# HeatIris · Hi

<p align="center">
  <img src="./docs/brand/heatiris-mark.png" alt="HeatIris" width="160" />
</p>

> **Build the future global public graph database.**  
> Let LLM **training and inference run in sync** on one structural layer — with **finance-grade microscopic pricing analysis** from ultra-micro to ultra-macro, and a **contribution-based reward system** (points → inference credits; **no tradable tokens**).

| | |
|--|--|
| **Full name** | HeatIris |
| **Short name** | **Hi** |
| **CLI** | `heatiris` · everyday alias **`hi`** |

---

## Vision

HeatIris aims at a **distributed global public graph** where:

1. Local graphs can grow privately, then optionally join a **commons** via signed sync.
2. **Training and inference** share the same evolving graph substrate — not a bolt-on RAG cache.
3. **Penetrating microscopic pricing** works at every scale from single structural acts to macro flows, supplying models with reproducible path evidence.
4. **Contributors** who upload, host, or verify commons data earn **closed credits** redeemable for inference — not cryptocurrency.

Default mode is **local-only**. Federation is opt-in and sensitivity-gated (L0–L4).

---

## Three pillars

| # | Pillar | What it is |
|---|--------|------------|
| **①** | **Distributed global public graph data layer** | Cozo-backed local store, DAGE schema, L0–L4 sensitivity, optional multi-node sync / seed relay. |
| **②** | **Finance-grade microscopic pricing → LLM supply** | Path / structure analysis (`@heatiris/reward`: beam · induction · meeting) produces slices for training and inference. Product language: *finance-grade pricing analysis* (package name is **reward**, not “price”). |
| **③** | **Contribution rewards** | Points ledger for verified commons ingress and useful hosting; redeem for inference credits. **No tradable tokens.** |

---

## Technical architecture

### Why finance-grade pricing analysis (not classical graph topology analysis)

Classical graph tooling (centrality, shortest paths, hop counts, community detection) answers *who is connected* and *how many steps*. That is necessary infrastructure — and chronically **insufficient** for decisions.

HeatIris treats the hot graph as an **economic object**:

- Nodes and edges carry **cost / reward / ROI / volatility** style fields (real heat data when available; synthetic demo tags on SNAP samples).
- Path schemes are ranked by **money, value, price, and efficiency** — underlying value **S**, execution cost **K**, **S/K**, Black–Scholes / BOPM style path valuation, execute / defer / abandon — not by hop distance.
- The product goal is that users **see economic value directly**, and eventually act on it (including **trade-oriented** decisions), instead of staring at topology diagrams.

Classical topology remains a secondary view (reachability, layout). The primary analysis loop is **finance-grade pricing analysis on heat data**.

### Package layout

```text
heatiris/
├── packages/
│   ├── schema/      @heatiris/schema     — DAGE v2, ingest, sync prefs, redline
│   ├── core/        @heatiris/core       — Cozo local graph store
│   ├── identity/    @heatiris/identity   — Ed25519 account (hi: + pubkey)
│   ├── cli/         @heatiris/cli        — bins: heatiris | hi
│   ├── reward/      @heatiris/reward     — path-analysis + path finance valuation
│   ├── points/      @heatiris/points     — earn / redeem ledger
│   ├── sync/        @heatiris/sync       — signed feed pack / verify
│   └── relay/       @heatiris/relay      — seed relay (file-persisted)
├── client/          Web UI — Home · table.html · graph.html
├── app/             Desktop shell (Tauri 2)
├── protocol/        SOFTWARE_USE · USE_MATRIX · DATA_LICENSE · SYNC_FEED_V0
├── examples/        Toy events + SNAP social subset
└── docs/            Package indexes & notes
```

**Data flow**

```text
ingest (heat + finance fields) → Cozo store
        → @heatiris/reward finance-grade pricing analysis (S/K/BS/BOPM schemes)
        → points / user-facing value
              ↓
         sync (opt-in, L0–L4) → relay → commons
              ↓
         hi serve → Home / Table / Graph   (+ Tauri menu)
```

| Layer | Role |
|-------|------|
| **Store** | `@heatiris/core` — embedded Cozo on disk |
| **Analysis** | `@heatiris/reward` — finance-first path schemes (topology secondary) |
| **Sync** | `@heatiris/sync` + `@heatiris/relay` |
| **Surface** | `hi serve` + `client/` · `pnpm hi:app` (Tauri) |
| **Governance** | `protocol/` — software use matrix ≠ data license |

---

## Quick start

```bash
git clone <this-repo> heatiris && cd heatiris
pnpm install
pnpm typecheck && pnpm test

pnpm hi -- help
pnpm hi -- init
pnpm hi -- account new
pnpm hi -- ingest ./examples/toy-events.ndjson
pnpm hi -- analyze
pnpm hi -- serve --port 7788 --client-dir ./client
```

| View | URL (after serve) |
|------|-------------------|
| **Home** | http://127.0.0.1:7788/ |
| **Table** | http://127.0.0.1:7788/table.html |
| **Graph** | http://127.0.0.1:7788/graph.html |

Desktop (Rust required): `pnpm hi:app` — menu **Home · Table · Graph · Settings**.

---

## Sample data (SNAP social)

Trimmed **~2 000** edges from [SNAP ego-Facebook](https://snap.stanford.edu/data/ego-Facebook.html) (McAuley & Leskovec, NIPS 2012). Cite SNAP when publishing. Details: [`examples/social/ATTRIBUTION.md`](./examples/social/ATTRIBUTION.md). SNAP provides topology only; finance fields (reward/cost/roi/v) are synthesized at ingest for pricing-analysis demos.

| File | Description |
|------|-------------|
| `examples/social/facebook_combined.2k.txt` | Edge list `u v` |
| `examples/social/facebook.2k.ndjson` | L2 `social.edge` events for `hi ingest` |
| `scripts/fetch-social-sample.mjs` | Re-download / trim helper |

**Smoke (verified):** `accepted=2000` · `nodes≈713` · `edges=2000` · `hi analyze` → `@heatiris/reward` paths≥1.  
Graph UI uses a **network** view for social graphs (`mode=network`); BinTree demo: `graph.html?demo=1`.

```bash
pnpm hi -- init --data-dir ./.heatiris-social-demo
pnpm hi -- ingest ./examples/social/facebook.2k.ndjson --data-dir ./.heatiris-social-demo
pnpm hi -- stats --data-dir ./.heatiris-social-demo
pnpm hi -- analyze --data-dir ./.heatiris-social-demo
pnpm hi -- serve --port 7788 --data-dir ./.heatiris-social-demo --client-dir ./client
# Table: http://127.0.0.1:7788/table.html
# Graph: http://127.0.0.1:7788/graph.html
```

---

## L0–L4 sensitivity framework

`layer` (sensitivity) ⊥ sync prefs (`joinGlobalHotGraph` + enabled levels).

| Layer | Name | IN (examples) | Sync when joined | Commons points |
|-------|------|---------------|------------------|----------------|
| **L0** | Coarse macros | session / window focus / duration buckets | **Forced on** | Yes |
| **L1** | Fine UI acts | Button/menu **stableId** (no values) | Opt-in | Yes |
| **L2** | Structure / nav | paths, panel/field **names**, edge types | Opt-in | Yes |
| **L3** | Personal content | Messages, files, OCR, PII | Opt-in | No (weight 0) |
| **L4** | Financial | Amounts, accounts, payments | Opt-in | No (weight 0) |

- Local-only is the default (`DEFAULT_LOCAL_SYNC`).
- Join ⇒ **L0 mandatory**; L1–L4 explicit opt-in.
- **Secret redline** (password / token / cookie / api_key): **never sync** — orthogonal to L3.

---

## Points framework

Closed credits only — **no tradable tokenomics**. Rates are placeholders (`@heatiris/points`).

| Action / sink | Points | ~M-token equiv. |
|---------------|--------|-----------------|
| L0 macro upload (joined) | +1 | ~0.001 |
| Verified edge / path accepted | +10 | ~0.01 |
| Hosting 1 GiB·day useful service | +5 | ~0.005 |
| Schema PR merged | +50 | ~0.05 |
| Redeem 1M inference tokens | −1000 | 1.0 |

Demo: `pnpm hi -- points earn-demo`.

---

## License & use matrix (draft)

> **Not legal advice.** Not final SPDX. See [LICENSING.md](./LICENSING.md) and [protocol/USE_MATRIX.md](./protocol/USE_MATRIX.md).

| Actor | Outcome |
|-------|---------|
| Research / academic / pure scientific (non-commercial) | **Fully available** — cite when publishing |
| Government & government-controlled entities | **Authorize** |
| Commercial — contribution **high**, size **low** | **Freely use** |
| Commercial — contribution **high**, size **high** | **Disclose** |
| Commercial — contribution **low**, size **low** | **Disclose** |
| Commercial — contribution **low**, size **high** | **Authorize** |
| Individuals | **Disclose** intended use |

**Software ≠ data** — corpora / sync payloads: [protocol/DATA_LICENSE.md](./protocol/DATA_LICENSE.md).  
Community stub: [LICENSE.COMMUNITY](./LICENSE.COMMUNITY).

---

## Contact

Public Q&A: use **GitHub Issues** / **Discussions** on this repository (best for searchable, open history).

Community channels (scan QR codes below — assets in [`docs/contact/`](./docs/contact/)):

| Channel | Role |
|---------|------|
| **WeChat** | CN community / maintainer DM |
| **Telegram** | International community group |

<p align="center">
  <img src="./docs/contact/wechat.png" alt="WeChat QR" width="220" />
  &nbsp;&nbsp;&nbsp;
  <img src="./docs/contact/telegram.png" alt="Telegram QR" width="220" />
</p>

**Recommendation:** keep **two** visual contacts — **WeChat + Telegram**. Prefer Telegram over WhatsApp for open-source / international groups (links, topics, less phone-number friction). WhatsApp is optional as a third channel if you already run one. Always keep GitHub Issues as the canonical public tracker.

---

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Package docs: [`docs/`](./docs/).

Maintainers sync this workspace from an upstream private monorepo:

```bash
pnpm sync   # node ./scripts/sync-from-monorepo.mjs
```
