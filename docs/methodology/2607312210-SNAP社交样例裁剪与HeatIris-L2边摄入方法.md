# SNAP 社交样例裁剪与 HeatIris L2 边摄入方法

## 问题

要把公开无向社交边列表（SNAP `facebook_combined`）变成 HeatIris 可 `hi ingest` 的图，且只要结构（L2），不要消息体；冒烟后要能从 `stats` 读出 **节点数 / 边数**。

## 关键点

1. **CLI 实际加载的是 monorepo `packages/heatiris-*`**（`node_modules/@heatiris/*` junction），不是 `opensource/heatiris/packages/*` 镜像。只改 opensource 包再 `hi ingest` 会静默跑旧 `ingestEvents`（事件→节点、0 边）。
2. 现成 `ingestEvents` 原本「一事件一节点、无边」，社交图需要「人节点 + correlates 边」。
3. SNAP gz 解压管线若用错误的 stream 组合会“成功退出但不写产物”。

## 方法

1. **数据面（opensource examples）**  
   - `fetch` → gunzip → 取前 N 行 `u v` → 写 `facebook_combined.2k.txt`  
   - 同批映射为 NDJSON：`kind=social.edge` / `layer=L2` / `payload.{from,to}`（无正文）  
   - 下载失败时写极小 synthetic + `SYNTHETIC_NOTE.md`，并记录官方 URL。

2. **摄入面（SoT: `packages/heatiris-core`）**  
   - 识别 `social.edge|social_edge|social.friend`  
   - 去重建 `social:user:{id}` 人节点  
   - 边类型用已有 `correlates`，`props.relation=social`、`undirected=true`  
   - `IngestEventsResult` 带上 `edges`；CLI `stats` 以 Cozo `getStats` 为准。

3. **接线**  
   - CLI：`hi ingest examples/social/facebook.2k.ndjson --data-dir <tmp>`  
   - HTTP：`POST /api/demo/seed-social`  
   - 改完 monorepo 后 `node scripts/sync-from-monorepo.mjs` 回写镜像。

## 验收口诀

临时 dataDir：`init` → `ingest` → `stats`；期望约 **713 nodes / 2000 edges**（前 2000 条 facebook_combined）。若 `nodes≈accepted` 且 `edges=0`，先查是否打到了旧 core。
