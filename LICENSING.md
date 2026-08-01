# HeatIris — Licensing (draft stub)

> **Not legal advice.** Final SPDX / OSI / Fair Source / commercial text **TBD by counsel**.  
> Do **not** treat this file as an enforceable license grant.

---

## English — draft policy

### Intent

HeatIris software is **source-available** under community terms still being finalized. Use obligations depend on **actor class** and, for commercial organizations, a **contribution × size** matrix — not a single revenue gate.

1. **Research / academic / pure scientific use** — **fully available**, no fee. Non-commercial research only; publishing papers is OK with attribution to HeatIris / Hi and cited datasets.
2. **Government and government-controlled entities** — **authorization required** before production use. Includes state-owned enterprises (SOEs) and other entities treated as “government-controlled” under the eventual definitions.
3. **Commercial organizations** — see the **2×2 quadrant** below ([`protocol/USE_MATRIX.md`](./protocol/USE_MATRIX.md)).
4. **Individuals (natural persons)** — **disclose** intended use via a maintainer channel (**TBD**). Not a blanket “freely use” for all personal activity; counsel will clarify hobby vs commercial-adjacent use.

### Commercial quadrant (summary)

| | **Size High** | **Size Low** |
|--|---------------|--------------|
| **Contribution High** | **Disclose** | **Freely use** |
| **Contribution Low** | **Authorize** | **Disclose** |

- **Contribution** (开源贡献度) — e.g. merged PRs, maintained packages, relay uptime, verified commons ingress (**measurement TBD**).
- **Size** (公司体量) — e.g. revenue, headcount, funding; trailing ARR may be **one** input, **not** the only rule. The old draft “≥ USD $10M ARR only” gate is **superseded** by this matrix.

Full matrix + outcome definitions: [`protocol/USE_MATRIX.md`](./protocol/USE_MATRIX.md).

### Software ≠ data

Runtime packages, CLI, client, and protocol **code** are software. Event corpora, graph exports, sync payloads, and third-party datasets are **not** licensed here. See [`protocol/DATA_LICENSE.md`](./protocol/DATA_LICENSE.md) and [`protocol/SOFTWARE_USE.md`](./protocol/SOFTWARE_USE.md).

### What this is not

- Not Apache-2.0 / MIT / GPL until counsel says so.
- Not a fake SPDX identifier.
- Not permission to rebrand **HeatIris / Hi** or to imply endorsement without trademark terms (**TBD**).
- No tradable tokenomics implied by contribution points / credits in v1.

### Contact

Commercial inquiries, **authorize** requests, and **disclose** filings: **TBD** (project maintainers).

### Related (monorepo design notes)

- Brand / governance: `docs/design/2607292230-…`
- Layers: `docs/design/2607292310-…`
- Use matrix (CN): `docs/design/2607312255-HeatIris使用授权四象限草案.md`

---

## 中文 — 草案政策

### 意图

HeatIris **软件**采用社区可用的源码许可方向（具体 SPDX / Fair Source 等 **待法律顾问定稿**）。能否使用、是否需要付费或申报，取决于 **主体类型**；对 **商业组织** 适用 **贡献度 × 体量** 四象限，而非单一营收门槛。

1. **科研 / 学术 / 纯科学用途** — **全可用**，无费用。限于非商业科研；发表论文须注明 HeatIris / Hi 及数据来源。
2. **政府及政府控制实体** — **需授权** 后方可用于生产环境。含国有企事业单位等被定义为「受控实体」的情形。
3. **商业组织** — 见下表及 [`protocol/USE_MATRIX.md`](./protocol/USE_MATRIX.md)。
4. **自然人个人** — **需说明** 预期用途（申报渠道 **TBD**）；个人爱好与商业边缘场景待法务细化。

### 商业四象限（摘要）

| | **体量大** | **体量小** |
|--|------------|------------|
| **贡献大** | **需说明** | **任意用** |
| **贡献小** | **需授权** | **需说明** |

- **贡献度** — 如合并 PR、维护包、中继在线、经验证的公共图数据贡献等（**量化方式 TBD**）。
- **体量** — 如营收、人员规模、融资规模；过去 12 个月 ARR 可作为 **之一** 的输入，**不再是唯一规则**。旧草案「仅 ≥1000 万美元 ARR 需商业许可」已被本矩阵 **取代**。

### 软件 ≠ 数据

本政策覆盖 **软件**（`@heatiris/*`、CLI、客户端、协议实现）。图数据、语料、同步载荷须遵守 [`protocol/DATA_LICENSE.md`](./protocol/DATA_LICENSE.md)。

### 联系

商业许可、**授权** 与 **说明** 申报：**TBD**。

---

## Recommended additions / 待补充（供审阅）

The following are **recommended** for the next counsel draft — not yet binding:

| Topic | Draft note |
|-------|------------|
| **Definitions — 贡献度** | How to score: merged PRs, maintained packages, relay uptime, verified commons data — weights **TBD** |
| **Definitions — 体量** | Revenue / headcount / funding — threshold bands **TBD** (ARR is one signal, not sole gate) |
| **Measurement window** | e.g. trailing 12 months for contribution and size |
| **Self-certification vs grant letter** | When **disclose** suffices vs formal **authorize** letter |
| **Military / dual-use / sanctioned parties** | Default **authorize** or **prohibited** — counsel to set |
| **SaaS / managed hosting redistributors** | Often **authorize** even when quadrant says disclose |
| **Trademark** | HeatIris / **Hi** — not freely rebrandable |
| **Data license** | Separate instrument — [`protocol/DATA_LICENSE.md`](./protocol/DATA_LICENSE.md) |
| **Education nonprofits vs corporate research labs** | Nonprofit university OK under research lane; corporate lab may be commercial org |
| **Change of control** | If **size** becomes High, re-evaluate quadrant outcome |
| **Contact channel** | Email / form for **authorize** and **disclose** filings — **TBD** |

---

## Instrument pointers

- Community software stub: [`LICENSE.COMMUNITY`](./LICENSE.COMMUNITY)
- Use matrix detail: [`protocol/USE_MATRIX.md`](./protocol/USE_MATRIX.md)
- Software vs data: [`protocol/SOFTWARE_USE.md`](./protocol/SOFTWARE_USE.md)
