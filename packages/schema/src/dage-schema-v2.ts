/**
 * DAGE-v2: 稠密动作图谱与金融期权定价引擎 — 权威类型定义
 * Dense Action-Graph & Financial Option Pricing Engine v2.0
 *
 * 设计文档: docs/design/2607262330-DAGE-v2-稠密动作图谱与金融期权挖掘引擎规格.md
 * 三层节点(数据12/能力16/方案4) + 14种边 + BS/BOPM金融定价 + 图原生账本
 */

// ═══════════════════════════════════════════════════════════════════════
// 常量定义
// ═══════════════════════════════════════════════════════════════════════

/** 32种节点类型: 数据层12 + 能力层16 + 方案层4 */
export const NODE_TYPES = {
  // ── 数据层 (12) ──
  DATA_USER_PROFILE: 'data:user-profile',
  DATA_COMMENT: 'data:comment',
  DATA_DM_THREAD: 'data:dm-thread',
  DATA_PUBLISH_RECORD: 'data:publish-record',
  DATA_HOT_TOPIC: 'data:hot-topic',
  DATA_LEAD: 'data:lead',
  DATA_INDUSTRY_BENCHMARK: 'data:industry-benchmark',
  DATA_OPERATIONAL_METRIC: 'data:operational-metric',
  DATA_EVENT: 'data:event',
  DATA_CONTENT_ASSET: 'data:content-asset',
  DATA_COMMERCIAL_TARGET: 'data:commercial-target',
  DATA_TOKEN_ASSET: 'data:token-asset',

  // ── 能力层 (16) ──
  CAP_PUBLISH: 'cap:publish',
  CAP_REPLY_COMMENT: 'cap:reply-comment',
  CAP_REPLY_DM: 'cap:reply-dm',
  CAP_HOT_SEARCH: 'cap:hot-search',
  CAP_IMAGE_GEN: 'cap:image-gen',
  CAP_VIDEO_MIX: 'cap:video-mix',
  CAP_VIDEO_GEN: 'cap:video-gen',
  CAP_CONTENT_CREATE: 'cap:content-create',
  CAP_OUTREACH: 'cap:outreach',
  CAP_COLLECT: 'cap:collect',
  CAP_WECHAT_CHAT: 'cap:wechat-chat',
  CAP_SCHEDULER: 'cap:scheduler',
  CAP_HUAKU_UPLOAD: 'cap:huaku-upload',
  CAP_ACCOUNT_REGISTER: 'cap:account-register',
  CAP_CONTENT_DISTRIBUTE: 'cap:content-distribute',
  CAP_DATA_COLLECT: 'cap:data-collect',

  // ── 方案层 (4) ──
  PLAN_GOAL: 'plan:goal',
  PLAN_STRATEGY: 'plan:strategy',
  PLAN_TACTIC: 'plan:tactic',
  PLAN_MILESTONE: 'plan:milestone',
} as const

/** 节点类型联合 */
export type NodeType = typeof NODE_TYPES[keyof typeof NODE_TYPES]

/** 数据层节点类型 */
export type DataNodeType =
  | 'data:user-profile' | 'data:comment' | 'data:dm-thread'
  | 'data:publish-record' | 'data:hot-topic' | 'data:lead'
  | 'data:industry-benchmark' | 'data:operational-metric' | 'data:event'
  | 'data:content-asset' | 'data:commercial-target' | 'data:token-asset'

/** 能力层节点类型 */
export type CapNodeType =
  | 'cap:publish' | 'cap:reply-comment' | 'cap:reply-dm'
  | 'cap:hot-search' | 'cap:image-gen' | 'cap:video-mix'
  | 'cap:video-gen' | 'cap:content-create' | 'cap:outreach'
  | 'cap:collect' | 'cap:wechat-chat' | 'cap:scheduler'
  | 'cap:huaku-upload' | 'cap:account-register' | 'cap:content-distribute'
  | 'cap:data-collect'

/** 方案层节点类型 */
export type PlanNodeType =
  | 'plan:goal' | 'plan:strategy' | 'plan:tactic' | 'plan:milestone'

/** 14种边类型 */
export const EDGE_TYPES = {
  EXPANDS_TO: 'expands_to',
  REQUIRES: 'requires',
  MEETS: 'meets',
  SEQUENCE: 'sequence',
  ALTERNATIVE: 'alternative',
  IMPLEMENTS: 'implements',
  TRIGGERS: 'triggers',
  VALIDATES: 'validates',
  COMPOSES: 'composes',
  MORPHS_TO: 'morphs_to',
  STATE_UP: 'state_up',
  STATE_DOWN: 'state_down',
  CORRELATES: 'correlates',
  AMPLIFIES: 'amplifies',
} as const

/** 边类型联合 */
export type EdgeType = typeof EDGE_TYPES[keyof typeof EDGE_TYPES]

/** 支持平台 */
export type DagePlatform =
  | 'douyin' | 'xiaohongshu' | 'bilibili'
  | 'kuaishou' | 'weibo' | 'wechat' | 'cross-platform'

// ═══════════════════════════════════════════════════════════════════════
// 数据层接口
// ═══════════════════════════════════════════════════════════════════════

/** 数据节点通用稠密属性 — 30+字段覆盖传播力学/行业基线/期权定价源 */
export interface DenseDataNodeProps {
  // ── 基础标识 (5) ──
  nodeType: DataNodeType
  sourceId: string                    // 数据来源唯一ID
  platform: DagePlatform
  accountId: string
  collectedAt: number                 // epoch ms

  // ── 数据生命周期 (4) ──
  ttlMs: number                       // 时效(ms)
  freshness: number                   // 0-1, 时间衰减后的当前新鲜度
  decayType: 'linear' | 'exponential' | 'step'
  halfLifeMs: number                  // 半衰期(ms)

  // ── 社交传播力学指标 (8) ──
  metrics: {
    views: number                     // 累积曝光
    engagementRate: number            // 深度互动率
    kFactor: number                   // 裂变K因子(1个用户带来的新增用户数)
    viralVelocity: number             // 传播速率(单位时间新增传播人数)
    retentionRate7d: number           // 7日回访率
    conversionRate: number            // 曝光→行动转化率
    avgSessionDepth: number           // 平均互动深度(浏览→点赞→评论→私信→成交步数)
    sentimentScore: number            // -1~1 情感分
  }

  // ── 行业上下文 (6) ──
  industryContext: {
    category: string                  // 细分赛道
    benchmarkEngagementRate: number   // 行业平均互动率
    benchmarkConversionRate: number   // 行业平均转化率
    cpmBaseline: number               // 行业千次展示成本(元)
    seasonalityIndex: number          // 季节性指数(1.0=正常,>1旺季)
    competitiveIntensity: number      // 竞争烈度(0-1)
  }

  // ── 共识与定价源 (6) ──
  financialInputs: {
    underlyingValueS: number          // 基础资产现值S(元)
    volatilitySigma: number           // 波动率σ(历史收益标准差)
    trendHalfLifeMs: number           // 趋势半衰期(ms)
    historicalVariance: number        // 历史方差
    consensusDepth: number            // 共识深度(0-1)
    priceElasticity: number           // 定价弹性
  }

  // ── 来源可信度 (3) ──
  provenance: {
    sourceReliability: number         // 数据源可信度(0-1)
    crossValidated: boolean           // 是否多源交叉验证
    lastVerifiedAt: number            // 最后验证时间(epoch ms)
  }

}

/** 内容资产节点 — 多媒体内容的质量/爆款基因/向量嵌入 */
export interface ContentAssetProps extends DenseDataNodeProps {
  // ── 媒体基础 ──
  mediaType: 'image' | 'video' | 'audio' | 'text_copy' | 'live_stream' | 'short_video'
  durationMs?: number                 // 视频/音频时长(ms)
  resolution?: string                 // 分辨率 '1080x1920'
  fileSizeBytes: number
  contentHash: string                 // 内容指纹(去重+版权)
  sourceUrl?: string                  // 原始来源URL

  // ── 内容质量评估 (8) ──
  quality: {
    overallScore: number              // 0-100综合质量分
    completionRatePotential: number   // 完播率潜力(基于前3秒分析)
    visualImpactScore: number         // 视觉冲击力(0-1)
    narrativeStrength: number         // 叙事/文案力度(0-1)
    emotionalResonance: number        // 情感共鸣度(0-1)
    informationDensity: number        // 信息密度(每秒有效信息量)
    originality: number               // 原创度(0-1, vs行业相似内容)
    trendAlignment: number            // 与当前趋势的契合度(0-1)
  }

  // ── 爆款基因 (6) ──
  viralGenes: {
    conflictTension: number           // 矛盾冲突感(0-1)
    curiosityGap: number              // 好奇心缺口(0-1)
    socialCurrency: number            // 社交货币/分享动机(0-1)
    practicalValue: number            // 实用价值(0-1)
    emotionalTrigger: string[]        // 情绪触发器标签
    hookStrength: number              // 开头钩子强度(0-1)
  }

  // ── 向量嵌入 (3) ──
  embeddings: {
    semanticVector: number[]          // 语义向量(相似内容检索)
    styleVector: number[]             // 风格向量(视觉/文风特征)
    audienceVector: number[]          // 受众匹配向量
  }

  // ── 生命周期与复用 (5) ──
  lifecycle: {
    createdAt: number                 // epoch ms
    firstPublishedAt?: number         // 首次发布时间
    totalPublishCount: number         // 被发布/引用次数
    avgPerformanceDecay: number       // 性能衰减速率
    repurposeableAs: string[]         // 可改编形式(如视频→图文→音频)
  }
}

/** 商业标的节点 — SKU/服务/权益的单位经济学与竞争格局 */
export interface CommercialTargetProps extends DenseDataNodeProps {
  // ── 标的类型 ──
  targetType: 'sku' | 'service' | 'equity' | 'account_asset' | 'offline_store' | 'digital_product'
  targetName: string
  category: string                    // 品类
  subCategory: string                 // 细分品类

  // ── 单位经济学 (8) ──
  unitEconomics: {
    unitPrice: number                 // 单价(元)
    costOfGoods: number               // 货物成本(元)
    grossMargin: number               // 毛利率(0-1)
    netMargin: number                 // 净利率(0-1)
    cacLimit: number                  // 可容忍最高获客成本(元)
    paybackPeriodDays: number         // 回本周期(天)
    avgOrderValue: number             // 客单价(元)
    repeatPurchaseRate: number        // 复购率(0-1)
  }

  // ── 供给与库存 (5) ──
  supply: {
    inventoryLevel: number            // 当前库存/产能
    restockLeadTimeDays: number       // 补货周期(天)
    supplyElasticity: number          // 供给弹性(能否快速扩产, 0-1)
    seasonalAvailability: number[]    // 月度可用性[12个月, 0-1]
    exclusivityDegree: number         // 独占度(0=大众品, 1=独家)
  }

  // ── 客户价值 (6) ──
  customerValue: {
    ltv30d: number                    // 30天LTV(元)
    ltv90d: number                    // 90天LTV(元)
    ltv365d: number                   // 年度LTV(元)
    referralRate: number              // 转介绍率(0-1)
    npsScore: number                  // NPS净推荐值(-100~100)
    churnRate: number                 // 流失率(0-1)
  }

  // ── 竞争格局 (4) ──
  competitive: {
    marketSharePct: number            // 市场份额(%)
    pricePositioning: 'premium' | 'mid' | 'value' | 'economy'
    differentiationScore: number      // 差异化程度(0-1)
    substituteThreat: number          // 替代品威胁度(0-1)
  }
}

/** Token资产节点 — 链上/金融Token的市场/收益/治理属性 */
export interface TokenAssetProps extends DenseDataNodeProps {
  // ── 链上标识 ──
  tokenType: 'utility_token' | 'governance_token' | 'lp_share' | 'rwa_nft' | 'stablecoin'
  contractAddress: string
  chainId: number                     // EVM chainId
  symbol: string
  decimals: number

  // ── 市场数据 (7) ──
  market: {
    currentPriceUsd: number           // 当前价格(USD)
    marketCapUsd: number              // 市值(USD)
    fdvUsd: number                    // 完全稀释估值(USD)
    volume24hUsd: number              // 24h交易量(USD)
    liquidityDepthUsd: number         // DEX/CEX流动性深度(USD)
    volatility30d: number             // 30日波动率
    sharpeRatio90d: number            // 90日夏普比率
  }

  // ── 收益与质押 (4) ──
  yield: {
    stakingApy: number                // 质押APY
    lpApy: number                     // LP APY
    inflationRate: number             // Token通胀率(年化)
    rewardHalfLifeMs: number          // 奖励衰减半衰期(ms)
  }

  // ── 治理与效用 (4) ──
  utility: {
    votingPower: number               // 治理投票权重
    accessGateLevel: number           // 解锁的功能等级
    burnMechanism: boolean            // 是否有销毁机制
    vestedUntil?: number              // 锁仓截止时间(epoch ms)
  }
}

/** 运营指标节点 — 账号健康/内容效率/转化漏斗/成本效率 */
export interface OperationalMetricProps extends DenseDataNodeProps {
  metricCategory: 'account_health' | 'content_efficiency' | 'conversion_funnel' | 'cost_efficiency'

  // ── 账号健康 (5) ──
  accountHealth?: {
    followerGrowthRate: number        // 粉丝增长率(日)
    unfollowRate: number              // 取关率(日)
    accountAgeDays: number            // 账号年龄(天)
    violationCount: number            // 违规次数
    creditScore: number               // 平台信用分
  }

  // ── 内容效率 (4) ──
  contentEfficiency?: {
    publishFrequency: number          // 发布频率(篇/日)
    avgCompletionRate: number         // 平均完播率(0-1)
    contentDiversityIndex: number     // 内容多样性指数(0-1)
    peakHourHitRate: number           // 黄金时段命中率(0-1)
  }

  // ── 转化漏斗 (5) ──
  conversionFunnel?: {
    impressionToClick: number         // 曝光→点击(0-1)
    clickToEngage: number             // 点击→互动(0-1)
    engageToLead: number              // 互动→线索(0-1)
    leadToDeal: number                // 线索→成交(0-1)
    dealToRepurchase: number          // 成交→复购(0-1)
  }

  // ── 成本效率 (4) ──
  costEfficiency?: {
    cpa: number                       // 单次获客成本(元)
    ltv2cacRatio: number              // LTV/CAC比
    marginalROI: number               // 边际ROI(每多花1元的增量回报)
    breakEvenDays: number             // 盈亏平衡天数
  }
}

/** 实时事件信号节点 — 风控/转化/行为/平台变更 */
export interface EventNodeProps extends DenseDataNodeProps {
  eventCategory: 'risk' | 'conversion' | 'behavior' | 'platform_change'

  // ── 风控事件 ──
  riskEvent?: {
    riskType: 'rate_limit' | 'captcha' | 'shadow_ban' | 'account_freeze' | 'content_removal'
    severity: number                  // 0-1严重程度
    recoveryTimeEstMs: number         // 预估恢复时间(ms)
    affectedCapabilities: string[]    // 受影响的能力节点ID列表
  }

  // ── 转化事件 ──
  conversionEvent?: {
    stage: 'impression' | 'click' | 'engage' | 'lead' | 'deal' | 'repurchase'
    value: number                     // 本次转化价值(元)
    attributionSource: string         // 归因来源
    timeToConvert: number             // 从首触达到转化的时间(ms)
  }

  // ── 行为事件(GUI操作记录) ──
  behaviorEvent?: {
    actionType: 'click' | 'scroll' | 'input' | 'navigate' | 'register' | 'login'
    target: string                    // DOM选择器或URL
    context: string                   // 操作上下文
    successRate: number               // 该操作的历史成功率(0-1)
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 能力层接口
// ═══════════════════════════════════════════════════════════════════════

/** 原子步骤 — 内嵌于能力节点,不独立建节点 */
export interface DageAtomicStep {
  order: number                       // 执行顺序
  actionType: 'click' | 'input' | 'wait' | 'scroll' | 'captcha_solve' | 'api_call' | 'navigate' | 'assert'
  target: string                      // 选择器或URL
  valueTemplate?: string              // 模板变量
  timeoutMs: number                   // 超时(ms)
  fallbackAction?: string             // 失败时的降级动作
  successRate: number                 // 该步骤历史成功率(0-1)
}

/** 能力节点稠密属性 — Palantir动作闭环+方案力+风控阻抗 */
export interface DenseCapabilityNodeProps {
  // ── 基础标识 (5) ──
  nodeType: CapNodeType
  actionSignature: string             // 动作唯一签名 'platform.module.action.version'
  platform: DagePlatform
  displayName: string
  description: string

  // ── Palantir动作契约 (6) ──
  executionOntology: {
    executionType: 'api' | 'gui_automation' | 'a2a_rpc' | 'function_call' | 'hybrid'
    endpointOrSelector: string        // API地址 / DOM选择器链 / RPC协议头
    requiredParamsSchema: Record<string, unknown>  // JSON Schema: 执行所需输入参数
    outputSchema: Record<string, unknown>          // JSON Schema: 执行产出的数据结构
    idempotent: boolean               // 是否幂等
    atomicSteps: DageAtomicStep[]     // 原子行为链
  }

  // ── 方案力 (5) ──
  planPower: {
    isStandalonePlan: boolean         // 单节点能否独立成方案
    intrinsicROI: number              // 节点自理ROI(无上层编排时的基线)
    viralPotential: number            // 自带传播力加成(0-1)
    composeComplexity: number         // 被编排进链路的复杂度(越低越容易组合, 0-1)
    historicalSuccessRate: number     // 历史执行成功率(动态统计, 0-1)
  }

  // ── 成本矩阵 (7) ──
  costMatrix: {
    timeCostMs: number                // 单次执行耗时(ms)
    tokenCost: number                 // LLM Token消费
    creditCost: number                // 平台积分消费
    laborHours: number                // 人力折算(小时)
    riskDraw: number                  // 风险系数(0-1)
    infrastructureCost: number        // 基础设施成本(GPU/带宽, 元)
    opportunityCost: number           // 机会成本(占用资源不能做别的事, 元)
  }

  // ── 回报矩阵 (6) ──
  rewardMatrix: {
    expectedExposure: number          // 期望曝光增量
    expectedLeads: number             // 期望线索增量
    expectedDeals: number             // 期望成交增量
    expectedBrandEquity: number       // 品牌资产增值(元)
    variance: number                  // 回报方差(用于计算波动率σ)
    confidenceInterval: [number, number]  // 95%置信区间 [low, high]
  }

  // ── 风控与阻抗 (6) ──
  riskControl: {
    cooldownMs: number                // 冷却时间(ms)
    maxConcurrency: number            // 最大并发数
    circuitBreakerThreshold: number   // 熔断阈值(连续失败N次触发)
    circuitBreakerFreezeMs: number    // 熔断冷冻时间(ms)
    riskBudgetPerDay: number          // 每日风险预算
    platformRateLimitPerHour: number  // 平台频率限制(次/小时)
  }

  // ── 前置条件 (5) ──
  prerequisites: {
    minSku: 'free' | 'mini' | 'pro' | 'max' | 'ultra'
    requiredBrowserType?: string
    requiredLocalModels?: Array<{ modelId: string; fallbacks: string[] }>
    requiredAccounts: string[]         // 需要哪些平台的已登录账号
    requiredCapabilities: string[]     // 依赖的其他能力节点ID
  }

  // ── 动态状态 (4) ──
  state: {
    available: boolean                // 当前是否可用
    lastExecutedAt: number            // 上次执行时间(epoch ms)
    consecutiveFailures: number       // 连续失败次数
    currentLeaseAgentId?: string      // A2A租约持有者ID
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 方案层接口
// ═══════════════════════════════════════════════════════════════════════

/** KPI张量维度 — 多维评估中的单个指标轴 */
export interface DageKpiDimension {
  metricName: string                  // 指标名: exposure/leads/deals/brand_equity/consensus_depth/cost_efficiency/risk_score
  targetValue: number                 // 目标值
  currentValue: number                // 当前值
  weight: number                      // 该维度权重(所有权重和=1)
  elasticity: number                  // 投入敏感度(每增加1%投入,该指标变化%)
  thresholdMin: number                // 最低可接受值(低于此触发止损)
  thresholdMax: number                // 目标达成线
}

/** 方案节点稠密属性 — 多维KPI张量+金融期权估值+企业评估 */
export interface DensePlanNodeProps {
  // ── 基础标识 (5) ──
  nodeType: PlanNodeType
  level: 'L1' | 'L2' | 'L3' | 'L4'
  priority: number                    // 1-10
  displayName: string
  description: string

  // ── 多维KPI张量 (变长, 典型5-8维) ──
  kpiTensor: DageKpiDimension[]

  // ── 企业级方案评估 (8) ──
  evaluation: {
    sharpeRatio: number               // 夏普比率 = (期望超额收益) / σ
    sortinoRatio: number              // 索提诺比率(只惩罚下行风险)
    maxDrawdown: number               // 最大回撤(0-1)
    timeToBreakEvenMs: number         // 保本时间(ms)
    winRate: number                   // 历史胜率(0-1)
    avgPayoffRatio: number            // 平均盈亏比(赢均收益/输均亏损)
    informationRatio: number          // 信息比率(超越基准的稳定度)
    calmarRatio: number               // 卡玛比率(年化收益/最大回撤)
  }

  // ── 金融期权估值 (7) ──
  optionValuation: {
    optionType: 'call_expand' | 'put_abandon' | 'defer' | 'compound'
    blackScholesValue: number         // BS模型计算的期权价值C(元)
    bopmTreeValue: number             // 二叉树计算的美式期权价值(元)
    strikePriceK: number              // 行权成本K(元)
    expansionOptionValue: number      // 扩展期权(爆发时追加投入的价值)
    abandonOptionValue: number        // 放弃期权(止损回收的价值)
    deferOptionValue: number          // 等待期权(延迟决策的价值)
  }

  // ── 期权计算参数 (5) ──
  optionParams: {
    volatilitySigma: number           // 组合波动率(由子能力节点加权聚合)
    stepMs: number                    // 二叉树时间步长Δt(ms)
    riskFreeRate: number              // 无风险利率r(日化)
    timeToExpiryMs: number            // 到期时间T(ms)
    exerciseCost: number              // 行权追加成本(元)
  }

  // ── 链路与组合属性 (5) ──
  composition: {
    capabilityChain: string[]         // 有序能力节点ID链(战术执行序列)
    chainLength: number               // 链路长度(步数)
    criticalPath: string[]            // 关键路径(最长/最高风险子链)
    redundancyFactor: number          // 冗余度(可替代能力数/总能力数, 0-1)
    couplingDegree: number            // 耦合度(节点间依赖紧密程度, 越低越灵活, 0-1)
  }

  // ── 时间窗与生命周期 (4) ──
  timeWindow: {
    startAt: number                   // 开始时间(epoch ms)
    endAt: number                     // 结束时间(epoch ms)
    checkpointIntervalMs: number      // milestone检查间隔(ms)
    earlyStopCondition: string        // 提前终止表达式
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 边属性接口
// ═══════════════════════════════════════════════════════════════════════

/** 边稠密属性 — 14种边的通用+专属字段 */
export interface DenseEdgeProps {
  // ── 基础 (3) ──
  edgeType: EdgeType
  weight: number                      // 0-1权重
  createdAt: number                   // epoch ms

  // ── triggers边专属 (3) ──
  triggerCondition?: string           // 触发条件表达式
  throttleMs?: number                 // 节流(防事件风暴, ms)
  debounceMs?: number                 // 防抖(持续满足N秒才触发, ms)

  // ── validates边专属 ──
  validatesConfig?: {
    decayType: 'linear' | 'exponential' | 'none'
    halfLifeMs: number                // 置信度半衰期(ms)
    aggregationMethod: 'sum' | 'weighted_avg' | 'max' | 'latest'
  }

  // ── morphs_to边专属 (2) ──
  morphCondition?: string             // 动态转化条件(如 kFactor > 1.5)
  morphedCapType?: string             // 转化后的能力类型

  // ── state_up/state_down边专属(BOPM二叉树) ──
  bopmParams?: {
    riskNeutralProb: number           // 风险中性概率q
    multiplier: number                // 状态倍数(u或d)
    stepIndex: number                 // 时间步索引
  }

  // ── amplifies边专属 (2) ──
  amplificationFactor?: number        // 增益倍数
  amplificationCondition?: string     // 增益触发条件
}

// ═══════════════════════════════════════════════════════════════════════
// 引擎上下文与交易原语
// ═══════════════════════════════════════════════════════════════════════

/** 全局引擎定价上下文 — BS/BOPM/Beam Search参数 */
export interface EnginePricingContext {
  riskFreeRate: number                // 无风险利率r(日化)
  defaultVolatility: number           // 默认波动率(贝叶斯先验σ)
  beamWidth: number                   // Beam Search宽度
  maxHops: number                     // 最大跳数
  minOptionValueThreshold: number     // 最小期权价值剪枝阈值(元)
}

/** 图突变类型 — 8种交易原语 */
export type GraphMutationType =
  | 'node_create'
  | 'node_update'
  | 'edge_create'
  | 'edge_remove'
  | 'token_transfer'
  | 'token_mint'
  | 'token_burn'
  | 'capability_invoke'

/** 图交易原语 — 动作即交易,图拓扑即因果账本 */
export interface GraphTransaction {
  txId: string                        // 交易ID(内容寻址哈希)
  parentTxIds: string[]               // 前序交易哈希(DAG因果链)
  timestamp: number                   // epoch ms

  mutationType: GraphMutationType

  payload: {
    affectedNodeIds: string[]         // 涉及的节点ID
    affectedEdgeIds: string[]         // 涉及的边ID
    tokenDelta: number                // Token变动量(正=收入, 负=支出)
    zkProof?: string                  // 零知识证明(跨Agent交易时需要)
  }

  signature: {
    agentId: string                   // 发起Agent
    publicKey: string
    sig: string                       // Ed25519签名
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 统一节点接口
// ═══════════════════════════════════════════════════════════════════════

/** 统一图节点 — CozoDB落库与IPC传输的标准结构 */
export interface EnterpriseGraphNode {
  id: string                          // 节点唯一ID
  direction: 'forward' | 'backward'   // 展开方向
  nodeType: NodeType                  // 32种之一
  action: string                      // 显示名/动作描述
  p: number                           // 概率/成本(瘦列)
  gamma: number                       // 衰减因子
  v: number                           // 价值(瘦列)
  roi: number                         // ROI(瘦列)
  meetKey?: string                    // 会合键(forward↔backward匹配)
  earlyStop: boolean                  // 是否提前终止
  schemaVersion: number               // 1=v1稀疏, 2=v2稠密
  props: DenseDataNodeProps | DenseCapabilityNodeProps | DensePlanNodeProps
}

/** 节点props联合类型(按层分发) */
export type DageNodeProps =
  | DenseDataNodeProps
  | ContentAssetProps
  | CommercialTargetProps
  | TokenAssetProps
  | OperationalMetricProps
  | EventNodeProps
  | DenseCapabilityNodeProps
  | DensePlanNodeProps