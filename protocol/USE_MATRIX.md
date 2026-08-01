# HeatIris Use Matrix (draft stub)

> **Not legal advice.** Non-binding summary of the commercial **2×2 quadrant**.  
> Full policy: [../LICENSING.md](../LICENSING.md).

## Commercial organizations — contribution × size

Axes (draft):

| Axis | EN | ZH | Notes |
|------|----|----|-------|
| **Contribution** (前) | Open-source / commons contribution level | 开源贡献度 | Merged PRs, maintained packages, relay uptime, verified commons data — thresholds **TBD** |
| **Size** (后) | Organization scale | 公司体量 | Revenue, headcount, funding — **one** input may be trailing ARR; not the sole rule — thresholds **TBD** |

### Quadrant outcomes

| | **Size High** 体量大 | **Size Low** 体量小 |
|--|----------------------|---------------------|
| **Contribution High** 贡献大 | **Disclose** 需说明 | **Freely use** 任意用 |
| **Contribution Low** 贡献小 | **Authorize** 需授权 | **Disclose** 需说明 |

### Outcome meanings (draft)

| Outcome | EN | ZH |
|---------|----|----|
| **Freely use** | Use under community software terms without extra filing | 在社区条款下任意使用，无额外申报 |
| **Disclose** | File intended use / org facts via maintainer channel (**TBD**) | 向维护方说明用途或组织情况（渠道 **TBD**） |
| **Authorize** | Obtain explicit grant / commercial agreement before production use | 生产使用前须获明确授权或商业许可 |

## Outside the quadrant

| Actor class | Outcome |
|-------------|---------|
| Research / academic / pure scientific (non-commercial) | **Fully available** — no fee; papers OK with attribution |
| Government & government-controlled entities (incl. SOEs when “controlled”) | **Authorize** |
| Individuals (natural persons) | **Disclose** — intended use; identity channel **TBD** |

## Software ≠ data

This matrix applies to **software** (`@heatiris/*`, CLI, client, protocol code).  
Graph payloads, corpora, and sync dumps: [DATA_LICENSE.md](./DATA_LICENSE.md).

## Related

- [SOFTWARE_USE.md](./SOFTWARE_USE.md) — software vs data split
- [../LICENSING.md](../LICENSING.md) — full draft policy + recommended additions
