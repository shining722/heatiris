# Contributing to HeatIris

Thanks for interest in the public hot-graph track. This tree is still a **mirror skeleton** inside the upstream private monorepo; treat APIs as pre-1.0.

## Ground rules

1. **HeatIris is a separate product** — do not land Electron/SKU/cockpit product code here.
2. **Layers** — follow L0–L4 from the design doc (`2607292310`). Do not invent alternate sensitivity names.
3. **Secret redline never sync** (password / token / cookie / api_key). L3/L4 content MAY opt into commons with explicit grants — do not confuse redline with L3.
4. **Track F finance/BOPM** stays out of `@heatiris/reward`.
5. **No tradable tokenomics** in v1 points/credits docs.

## Dev loop (monorepo)

```bash
pnpm install
pnpm --filter @heatiris/schema typecheck
pnpm --filter @heatiris/core typecheck
pnpm --filter @heatiris/cli typecheck
pnpm heatiris -- layers
pnpm --filter @heatiris/reward test
```

## PR expectations

- Small, focused diffs; prefer `types → schema → core → reward → cli → client`.
- Update `CHANGELOG.md` `[Unreleased]` when user-visible.
- Do not commit secrets, real user corpora, or L3/L4 production dumps.

## Conduct & security

- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- [SECURITY.md](./SECURITY.md)

## License

Contributions are accepted under the draft community terms in [LICENSING.md](./LICENSING.md) / [LICENSE.COMMUNITY](./LICENSE.COMMUNITY) until counsel finalizes SPDX text. By contributing you agree your patches may be dual-licensed under the eventual community + commercial instruments.
