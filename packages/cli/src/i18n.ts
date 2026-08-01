/**
 * Minimal CLI locale for user-facing help + console lines.
 * Default: English. Override: HEATIRIS_LANG or `hi --lang zh-CN`.
 */

export type Locale = 'en' | 'zh-CN'

let locale: Locale = 'en'
let initialized = false

export function resolveLocale(raw?: string | null): Locale {
  const v = (raw ?? '').trim().toLowerCase().replace(/_/g, '-')
  if (v === 'zh-cn' || v === 'zh' || v === 'cn') return 'zh-CN'
  return 'en'
}

/** CLI `--lang` wins over `HEATIRIS_LANG`. Call once from main after parse. */
export function initLocale(cliLang?: string | null): Locale {
  const raw = (cliLang && cliLang.trim()) || process.env.HEATIRIS_LANG || 'en'
  locale = resolveLocale(raw)
  initialized = true
  return locale
}

export function getLocale(): Locale {
  if (!initialized) initLocale()
  return locale
}

const en = {
  'help.body': `HeatIris CLI v{version}

Usage:
  heatiris <command> [options]
  hi <command> [options]                 (short alias — same binary)

Commands:
  init [--data-dir <path>]              Create .heatiris/config.json (DEFAULT_LOCAL_SYNC)
  sync --join-global [--data-dir ...]   Join global hot-graph (forces L0; keeps prior L1–L4)
  ingest <file.json> [--data-dir ...]   Ingest NDJSON / JSON array via @heatiris/core
  stats [--data-dir <path>]             Store stats (Cozo) or config + file count
  layers                                Print L0–L4 definitions (@heatiris/schema)
  analyze [--data-dir ...] [--start id] beamSearch via @heatiris/reward (guidance if empty)
  points balance|earn-demo|redeem ...   Points ledger (@heatiris/points)
  account new|show|delete|set-email|set-phone|export-pub|sign|verify
                                        Keypair account (@heatiris/identity)
  feed pack|verify|push|pull            Sync Feed V0 + local relay (no public seeds)
  run <pipeline.yaml> [--data-dir ...]  Run YAML/JSON automation pipeline
  serve [--port 7788] [--data-dir ...]  Local API + static client + relay (127.0.0.1)
  help                                  Show this help
  version                               Print version

Account:
  account new [--force] [--email x] [--phone y]
                                    Create keypair if none; --force replaces
  account show
  account delete --yes              Remove account.json (then: account new)
  account set-email <email>
  account set-phone <phone>
  account export-pub
  account sign --message <text>
  account verify <pubkey> <message> <signatureHex>

Feed (Phase B local relay loop — no public seeds):
  feed pack [--out batch.json] [--levels L0,L1] [--grant-l3] [--grant-l4]
            [--seq N] [--prev-hash H] [--data-dir ...]
                                    Pack+sign events.ndjson with account Ed25519
  feed verify <batch.json> [--data-dir ...]
                                    Verify signature / merkle / grants / redline
  feed push [--relay URL|inproc] [--levels L0,L1,L2]
                                    Pack then POST /api/relay/v0/batch; credit points
  feed pull [--relay URL|inproc] [--since N]
                                    GET /api/relay/v0/firehose?since=

Options:
  --data-dir <path>    Local HeatIris data dir (default: {invokeDir}/.heatiris)
  --join-global        Required for sync (sets joinGlobalHotGraph + L0)
  --start <nodeId>     Start node for analyze (optional)
  --model <id>         Model id for points redeem
  --points <n>         Points to redeem
  --port <n>           serve listen port (default 7788)
  --out <path>         feed pack output JSON path
  --levels <list>      feed pack SyncLevels (comma-separated)
  --grant-l3           feed pack include L3 + grantL3
  --grant-l4           feed pack include L4 + grantL4
  --seq <n>            feed pack batch sequence (default 0)
  --prev-hash <hex>    feed pack prevBatchHash when seq > 0
  --relay <url|inproc> Local relay base (default http://127.0.0.1:7788)
  --since <n>          feed pull firehose cursor index
  --force              Replace existing account on account new
  --yes                Confirm destructive actions (account delete)
  --lang <en|zh-CN>    CLI language (default: en; or env HEATIRIS_LANG)

Layers (2607292310):
  L0 coarse macros · L1 fine UI acts · L2 structure/nav · L3 personal · L4 financial
  Global join: L0 mandatory; L1–L4 opt-in; secrets (password/token) never sync.
  Primary brand command: heatiris · short alias: hi
`,

  'log.autoInit': '[heatiris] auto-init — dataDir={dataDir}',
  'log.initOk': '[heatiris] init ok — dataDir={dataDir}',
  'log.syncSettings': '[heatiris] sync: {settings}',
  'log.syncOk': '[heatiris] sync ok — joined global hot-graph',
  'log.syncNote': '[heatiris] note: L0 mandatory; L3/L4 opt-in; secrets never sync',
  'log.ingestOk': '[heatiris] ingest ok — file={file}',
  'log.ingestStats': '[heatiris] accepted={accepted} byLayer={byLayer} store={store}',
  'log.note': '[heatiris] note: {note}',
  'log.stats': '[heatiris] stats — dataDir={dataDir}',
  'log.layersHeader': '[heatiris] Sensitivity layers L0–L4 (@heatiris/schema)\n',
  'log.layersSync':
    '\n  Sync: join ⇒ L0 required; L1–L4 opt-in; password/token redline never sync.',
  'log.analyze': '[heatiris] analyze — dataDir={dataDir}{start}',
  'log.prefixed': '[heatiris] {message}',

  'log.serveListening': '[heatiris] serve listening {url}',
  'log.dataDir': '[heatiris] dataDir={dataDir}',
  'log.clientDir': '[heatiris] clientDir={clientDir}',
  'log.serveApi':
    '[heatiris] API: /api/health /api/account /api/sync /api/stats /api/graph /api/graph/scenario /api/demo/seed /api/demo/scenario /api/analyze /api/points /api/feed/{pack,push,pull} /api/relay/probe /api/relay/v0/{batch,firehose,status}',
  'log.serveLanding': '[heatiris] landing / → /index.html (graph: /graph.html)',
  'log.serveStop': '[heatiris] Ctrl+C to stop',

  'log.accountHelp':
    '[heatiris] account — @heatiris/identity (keypair = account id)\n',
  'log.accountHelpCmds': `  heatiris account new [--force] [--email x] [--phone y]
  heatiris account show
  heatiris account delete --yes
  heatiris account set-email <email>
  heatiris account set-phone <phone>
  heatiris account export-pub
  heatiris account sign --message <text>
  heatiris account verify <pubkey> <message> <signatureHex>

  Recreate: account delete --yes → account new`,
  'log.accountNew': '[heatiris] account new — publicKeyId={publicKeyId}',
  'log.accountAlg': '[heatiris] alg=ed25519 wrap={wrap}',
  'log.noAccount': '[heatiris] no account — run: heatiris account new',
  'log.accountShow': '[heatiris] account show — dataDir={dataDir}',
  'log.accountPublicKeyId': '[heatiris] publicKeyId={publicKeyId}',
  'log.accountShowAlg': '[heatiris] alg={alg} wrap={wrap}',
  'log.accountDeleteEmpty':
    '[heatiris] account delete — nothing to remove (dataDir={dataDir})',
  'log.accountDeleteOk': '[heatiris] account delete ok — removed account.json',
  'log.accountRecreate': '[heatiris] recreate with: heatiris account new',
  'log.accountSetEmailOk': '[heatiris] account set-email ok (L3 local profile)',
  'log.accountSetPhoneOk': '[heatiris] account set-phone ok (L3 local profile)',
  'err.accountAlreadyExists':
    'account already exists at {path} (use force / --force to replace)',
  'err.accountDeleteNeedsYes': 'account delete requires --yes (removes account.json)',

  'log.feedHelp':
    '[heatiris] feed — Sync Feed V0 + local relay (@heatiris/sync)\n',
  'log.feedHelpCmds': `  heatiris feed pack [--out batch.json] [--levels L0,L1] [--grant-l3] [--grant-l4]
  heatiris feed verify <batch.json>
  heatiris feed push [--relay URL|inproc] [--levels L0,L1,L2]
  heatiris feed pull [--relay URL|inproc] [--since 0]

  Default relay http://127.0.0.1:7788 (hi serve). No public seeds.`,
  'log.feedPack': '[heatiris] feed pack — dataDir={dataDir}',
  'log.feedVerify': '[heatiris] feed verify — file={file}',
  'log.feedPush': '[heatiris] feed push — relay={relay}',
  'log.feedPull': '[heatiris] feed pull — {message}',
  'log.feedAutoAccount': '[heatiris] auto account new — needed for feed push',

  'log.run': '[heatiris] run — file={file}',
  'log.step': '[heatiris] step {step}: {status}',
  'log.pointsHelp': '[heatiris] points — @heatiris/points R3 ledger\n',
  'log.pointsBalance': '[heatiris] points balance — dataDir={dataDir}',
  'log.pointsEarnDemo': '[heatiris] points earn-demo — dataDir={dataDir}',
  'log.pointsRedeem': '[heatiris] points redeem — dataDir={dataDir}',
  'log.earnWeights':
    '[heatiris] earn weights (event × weight when joinGlobalHotGraph):',
  'log.redeemTable': '\n[heatiris] redeem rate table (pointsPerMillionTokens):',
} as const

export type MessageKey = keyof typeof en

const zhCN: Record<MessageKey, string> = {
  'help.body': `HeatIris CLI v{version}

用法:
  heatiris <command> [options]
  hi <command> [options]                 (短别名 — 同一二进制)

命令:
  init [--data-dir <path>]              创建 .heatiris/config.json (DEFAULT_LOCAL_SYNC)
  sync --join-global [--data-dir ...]   加入全球热图 (强制 L0; 保留已有 L1–L4)
  ingest <file.json> [--data-dir ...]   经 @heatiris/core 摄入 NDJSON / JSON 数组
  stats [--data-dir <path>]             存储统计 (Cozo) 或配置 + 文件计数
  layers                                打印 L0–L4 定义 (@heatiris/schema)
  analyze [--data-dir ...] [--start id] 经 @heatiris/reward 做 beamSearch (空则提示)
  points balance|earn-demo|redeem ...   积分账本 (@heatiris/points)
  account new|show|delete|set-email|set-phone|export-pub|sign|verify
                                        密钥对账户 (@heatiris/identity)
  feed pack|verify|push|pull            Sync Feed V0 + 本地中继 (无公开种子)
  run <pipeline.yaml> [--data-dir ...]  运行 YAML/JSON 自动化流水线
  serve [--port 7788] [--data-dir ...]  本地 API + 静态客户端 + 中继 (127.0.0.1)
  help                                  显示本帮助
  version                               打印版本

账户:
  account new [--force] [--email x] [--phone y]
                                    无账户时创建密钥对; --force 覆盖
  account show
  account delete --yes              删除 account.json (之后: account new)
  account set-email <email>
  account set-phone <phone>
  account export-pub
  account sign --message <text>
  account verify <pubkey> <message> <signatureHex>

Feed (B 阶段本地中继闭环 — 无公开种子):
  feed pack [--out batch.json] [--levels L0,L1] [--grant-l3] [--grant-l4]
            [--seq N] [--prev-hash H] [--data-dir ...]
                                    用账户 Ed25519 打包并签名 events.ndjson
  feed verify <batch.json> [--data-dir ...]
                                    校验签名 / merkle / grants / 红线
  feed push [--relay URL|inproc] [--levels L0,L1,L2]
                                    打包后 POST /api/relay/v0/batch; 成功计积分
  feed pull [--relay URL|inproc] [--since N]
                                    GET /api/relay/v0/firehose?since=

选项:
  --data-dir <path>    本地 HeatIris 数据目录 (默认: {invokeDir}/.heatiris)
  --join-global        sync 必需 (设置 joinGlobalHotGraph + L0)
  --start <nodeId>     analyze 起始节点 (可选)
  --model <id>         points redeem 的模型 id
  --points <n>         兑换积分数
  --port <n>           serve 监听端口 (默认 7788)
  --out <path>         feed pack 输出 JSON 路径
  --levels <list>      feed pack SyncLevels (逗号分隔)
  --grant-l3           feed pack 包含 L3 + grantL3
  --grant-l4           feed pack 包含 L4 + grantL4
  --seq <n>            feed pack 批次序号 (默认 0)
  --prev-hash <hex>    seq > 0 时的 prevBatchHash
  --relay <url|inproc> 本地中继基址 (默认 http://127.0.0.1:7788)
  --since <n>          feed pull firehose 游标
  --force              account new 时覆盖已有账户
  --yes                确认破坏性操作 (account delete)
  --lang <en|zh-CN>    CLI 语言 (默认: en; 或环境变量 HEATIRIS_LANG)

分层 (2607292310):
  L0 粗粒度宏 · L1 细粒度 UI · L2 结构/导航 · L3 个人 · L4 金融
  全球加入: L0 必选; L1–L4 可选; 密钥 (密码/token) 永不同步。
  主品牌命令: heatiris · 短别名: hi
`,

  'log.autoInit': '[heatiris] 自动初始化 — dataDir={dataDir}',
  'log.initOk': '[heatiris] 初始化完成 — dataDir={dataDir}',
  'log.syncSettings': '[heatiris] sync: {settings}',
  'log.syncOk': '[heatiris] sync 完成 — 已加入全球热图',
  'log.syncNote': '[heatiris] 说明: L0 必选; L3/L4 可选; 密钥永不同步',
  'log.ingestOk': '[heatiris] 摄入完成 — file={file}',
  'log.ingestStats': '[heatiris] accepted={accepted} byLayer={byLayer} store={store}',
  'log.note': '[heatiris] 说明: {note}',
  'log.stats': '[heatiris] 统计 — dataDir={dataDir}',
  'log.layersHeader': '[heatiris] 敏感分层 L0–L4 (@heatiris/schema)\n',
  'log.layersSync':
    '\n  同步: 加入 ⇒ 必须 L0; L1–L4 可选; 密码/token 红线永不同步。',
  'log.analyze': '[heatiris] analyze — dataDir={dataDir}{start}',
  'log.prefixed': '[heatiris] {message}',

  'log.serveListening': '[heatiris] serve 已监听 {url}',
  'log.dataDir': '[heatiris] dataDir={dataDir}',
  'log.clientDir': '[heatiris] clientDir={clientDir}',
  'log.serveApi':
    '[heatiris] API: /api/health /api/account /api/sync /api/stats /api/graph /api/graph/scenario /api/demo/seed /api/demo/scenario /api/analyze /api/points /api/feed/{pack,push,pull} /api/relay/probe /api/relay/v0/{batch,firehose,status}',
  'log.serveLanding': '[heatiris] 落地页 / → /index.html (图谱: /graph.html)',
  'log.serveStop': '[heatiris] 按 Ctrl+C 停止',

  'log.accountHelp':
    '[heatiris] account — @heatiris/identity (密钥对 = 账户 id)\n',
  'log.accountHelpCmds': `  heatiris account new [--force] [--email x] [--phone y]
  heatiris account show
  heatiris account delete --yes
  heatiris account set-email <email>
  heatiris account set-phone <phone>
  heatiris account export-pub
  heatiris account sign --message <text>
  heatiris account verify <pubkey> <message> <signatureHex>

  重建: account delete --yes → account new`,
  'log.accountNew': '[heatiris] account new — publicKeyId={publicKeyId}',
  'log.accountAlg': '[heatiris] alg=ed25519 wrap={wrap}',
  'log.noAccount': '[heatiris] 尚无账户 — 请运行: heatiris account new',
  'log.accountShow': '[heatiris] account show — dataDir={dataDir}',
  'log.accountPublicKeyId': '[heatiris] publicKeyId={publicKeyId}',
  'log.accountShowAlg': '[heatiris] alg={alg} wrap={wrap}',
  'log.accountDeleteEmpty':
    '[heatiris] account delete — 无需删除 (dataDir={dataDir})',
  'log.accountDeleteOk': '[heatiris] account delete 完成 — 已删除 account.json',
  'log.accountRecreate': '[heatiris] 重建请运行: heatiris account new',
  'log.accountSetEmailOk': '[heatiris] account set-email 完成 (L3 本地资料)',
  'log.accountSetPhoneOk': '[heatiris] account set-phone 完成 (L3 本地资料)',
  'err.accountAlreadyExists':
    '账户已存在于 {path} (使用 force / --force 覆盖)',
  'err.accountDeleteNeedsYes': 'account delete 需要 --yes (将删除 account.json)',

  'log.feedHelp':
    '[heatiris] feed — Sync Feed V0 + 本地中继 (@heatiris/sync)\n',
  'log.feedHelpCmds': `  heatiris feed pack [--out batch.json] [--levels L0,L1] [--grant-l3] [--grant-l4]
  heatiris feed verify <batch.json>
  heatiris feed push [--relay URL|inproc] [--levels L0,L1,L2]
  heatiris feed pull [--relay URL|inproc] [--since 0]

  默认中继 http://127.0.0.1:7788 (hi serve)。无公开种子。`,
  'log.feedPack': '[heatiris] feed pack — dataDir={dataDir}',
  'log.feedVerify': '[heatiris] feed verify — file={file}',
  'log.feedPush': '[heatiris] feed push — relay={relay}',
  'log.feedPull': '[heatiris] feed pull — {message}',
  'log.feedAutoAccount': '[heatiris] 自动创建账户 — feed push 需要',

  'log.run': '[heatiris] run — file={file}',
  'log.step': '[heatiris] 步骤 {step}: {status}',
  'log.pointsHelp': '[heatiris] points — @heatiris/points R3 账本\n',
  'log.pointsBalance': '[heatiris] points balance — dataDir={dataDir}',
  'log.pointsEarnDemo': '[heatiris] points earn-demo — dataDir={dataDir}',
  'log.pointsRedeem': '[heatiris] points redeem — dataDir={dataDir}',
  'log.earnWeights':
    '[heatiris] 赚取权重 (加入全球热图时 event × weight):',
  'log.redeemTable': '\n[heatiris] 兑换费率表 (pointsPerMillionTokens):',
}

function applyVars(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template
  let out = template
  for (const [k, v] of Object.entries(vars)) {
    out = out.split(`{${k}}`).join(String(v))
  }
  return out
}

/** Translate a message key; falls back to English then the key itself. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  if (!initialized) initLocale()
  const table = locale === 'zh-CN' ? zhCN : en
  const template = table[key] ?? en[key] ?? key
  return applyVars(template, vars)
}

/** Map known English identity errors into the active locale. */
export function localizeThrownMessage(message: string): string {
  const m = /^account already exists at (.+) \(use force \/ --force to replace\)$/.exec(
    message,
  )
  if (m) return t('err.accountAlreadyExists', { path: m[1]! })
  if (message === 'account delete requires --yes (removes account.json)') {
    return t('err.accountDeleteNeedsYes')
  }
  return message
}
