# `@heatiris/points`

**HeatIris** — R3 points ledger (积分).

Single currency: **积分 (points)**. Redeemed balances become **million-token quota** (credits). **No tradable tokenomics.**

## Earn rules

| Role | Trigger | Formula / stub |
|------|---------|----------------|
| **user** | Upload of allowed sync layers when `joinGlobalHotGraph: true` | `Σ eventCount[layer] × weight` — L0=1, L1=2, L2=3; **L3/L4 = 0** |
| **model_provider** | Register a model | +100 points (stub) |
| **model_service** | Serve inference | +10 points × units (stub) |

Local-only clients (`joinGlobalHotGraph: false`) earn **0** commons points from the user upload path.

## Redeem rate table (`pointsPerMillionTokens`)

Points spent to redeem **1 million tokens** on a model:

| modelId | pointsPerMillionTokens | Notes |
|---------|------------------------|-------|
| `gpt-like` | 1000 | GPT-like cloud models |
| `local-llm` | 100 | Local / self-hosted LLM |
| `heatiris-default` | 500 | HeatIris default commons model |

```ts
import { redeemPoints } from '@heatiris/points'

const r = redeemPoints(500, 'heatiris-default')
// { pointsSpent: 500, millionTokens: 1, modelId: 'heatiris-default', ... }
```

## API

```ts
import {
  earnUserUploadPoints,
  earnModelProviderRegisterPoints,
  earnModelServiceInferencePoints,
  redeemPoints,
  PointsLedger,
  LAYER_WEIGHTS,
  REDEEM_RATE_TABLE,
} from '@heatiris/points'

// Pure earn
earnUserUploadPoints({
  joinGlobalHotGraph: true,
  events: [{ layer: 'L0' }, { layer: 'L1' }],
  allowedLevels: ['L0', 'L1'],
})

// Ledger (optional file under dataDir/points-ledger.json)
const ledger = new PointsLedger({ dataDir: './.heatiris' })
await ledger.load()
ledger.earnUserUpload({ joinGlobalHotGraph: true, events: [{ layer: 'L0' }] })
ledger.redeem(100, 'local-llm')
await ledger.save()
console.log(ledger.balance())
```

## CLI

```bash
heatiris points balance [--data-dir ./.heatiris]
heatiris points earn-demo [--data-dir ./.heatiris]
heatiris points redeem --model local-llm --points 100 [--data-dir ./.heatiris]
```

## Tests

```bash
pnpm --filter @heatiris/points test
pnpm --filter @heatiris/points typecheck
```

See also [`opensource/heatiris/README.md`](../../opensource/heatiris/README.md) and design doc on unified points economy.
