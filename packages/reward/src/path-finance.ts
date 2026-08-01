/**
 * Path finance valuation — thin Electron-free port of legacy cockpit
 * pricing-engine (Black-Scholes + BOPM stub) for HeatIris path analysis.
 *
 * Aggregates S/K with the same formulas as beam-search-engine
 * `computeTerminalValuation`, then ranks paths by finance metrics (not hops).
 */

export interface PathFinanceReward {
  exposure: number
  leads: number
  deals: number
}

export interface PathFinanceCost {
  time: number
  credits: number
  labor: number
  riskDraw?: number
}

export interface PathFinanceNode {
  reward?: PathFinanceReward
  cost?: PathFinanceCost
  gamma?: number
}

export type PathRecommendation = 'execute' | 'defer' | 'abandon'

export type PathDataProfile = 'finance-synthetic' | 'finance' | 'structural'

export interface PathFinanceValuation {
  underlyingValue: number
  executionCost: number
  efficiency: number
  blackScholesValue: number
  bopmTreeValue: number
  recommendation: PathRecommendation
  pathRoi: number
  /** Sharpe-like: expected excess return / sigma (same simplified form as valuatePlan). */
  sharpeRatio: number
}

const DEFAULT_R_DAILY = 0.02 / 365
const DEFAULT_SIGMA = 0.35

/** Aggregate S from node rewards (beam terminal formula). */
export function aggregateUnderlyingValue(nodes: PathFinanceNode[]): number {
  let S = 0
  for (const n of nodes) {
    const r = n.reward
    if (!r) continue
    S += r.exposure / 1000 + r.leads * 10 + r.deals * 100
  }
  return S
}

/** Aggregate K from node costs (beam terminal formula + riskDraw). */
export function aggregateExecutionCost(nodes: PathFinanceNode[]): number {
  let K = 0
  for (const n of nodes) {
    const c = n.cost
    if (!c) continue
    K += c.time * 50 + c.credits * 1 + c.labor * 100 + (c.riskDraw ?? 0) * 200
  }
  return K
}

function normalCDF(x: number): number {
  const a1 = 0.254829592
  const a2 = -0.284496736
  const a3 = 1.421413741
  const a4 = -1.453152027
  const a5 = 1.061405429
  const p = 0.3275911
  const z = x / Math.SQRT2
  const sign = z < 0 ? -1 : 1
  const absZ = Math.abs(z)
  const t = 1.0 / (1.0 + p * absZ)
  const poly = ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t
  const erfApprox = sign * (1.0 - poly * Math.exp(-absZ * absZ))
  return 0.5 * (1.0 + erfApprox)
}

/** Closed-form Black-Scholes European call (S, K, annual sigma, daily r, T days). */
export function blackScholesCall(
  S: number,
  K: number,
  sigma: number,
  rDaily: number,
  Tdays: number,
): number {
  if (S <= 0 || K <= 0 || Tdays <= 0) return Math.max(S - K, 0)
  const Tyear = Tdays / 365
  const rAnnual = rDaily * 365
  if (sigma <= 0) {
    const pv = K * Math.exp(-rAnnual * Tyear)
    return Math.max(S - pv, 0)
  }
  const sqrtT = Math.sqrt(Tyear)
  const d1 = (Math.log(S / K) + (rAnnual + (sigma * sigma) / 2) * Tyear) / (sigma * sqrtT)
  const d2 = d1 - sigma * sqrtT
  const call = S * normalCDF(d1) - K * Math.exp(-rAnnual * Tyear) * normalCDF(d2)
  return Math.max(call, 0)
}

/**
 * Thin CRR BOPM American call stub (few steps) — enough for demo ranking.
 * Falls back to BS when risk-neutral q is out of [0,1].
 */
export function bopmAmericanCall(
  S: number,
  K: number,
  sigma: number,
  rDaily: number,
  Tdays: number,
  steps = 8,
): number {
  if (S <= 0 || K <= 0 || Tdays <= 0) return Math.max(S - K, 0)
  const n = Math.min(Math.max(Math.round(steps), 3), 20)
  const Tyear = Tdays / 365
  const rAnnual = rDaily * 365
  const dt = Tyear / n
  const u = Math.exp(sigma * Math.sqrt(dt))
  const d = 1 / u
  const discount = Math.exp(-rAnnual * dt)
  const q = (Math.exp(rAnnual * dt) - d) / (u - d)
  if (q < 0 || q > 1 || !Number.isFinite(q)) {
    return blackScholesCall(S, K, sigma, rDaily, Tdays)
  }

  const assetAt: number[] = []
  for (let j = 0; j <= n; j++) {
    assetAt[j] = S * Math.pow(u, n - 2 * j)
  }
  const values: number[] = assetAt.map((a) => Math.max(a - K, 0))

  for (let i = n - 1; i >= 0; i--) {
    for (let j = 0; j <= i; j++) {
      const hold = discount * (q * values[j]! + (1 - q) * values[j + 1]!)
      const asset = S * Math.pow(u, i - 2 * j)
      const exercise = Math.max(asset - K, 0)
      values[j] = Math.max(hold, exercise)
    }
  }
  return Math.max(values[0] ?? 0, 0)
}

function sigmaFromGammas(nodes: PathFinanceNode[], fallback: number): number {
  const gammas = nodes.map((n) => (typeof n.gamma === 'number' ? n.gamma : 1))
  if (gammas.length < 2) return fallback
  const mean = gammas.reduce((a, b) => a + b, 0) / gammas.length
  const variance =
    gammas.reduce((sum, g) => sum + (g - mean) ** 2, 0) / Math.max(gammas.length - 1, 1)
  return Math.max(Math.sqrt(variance), fallback * 0.5)
}

function recommend(
  S: number,
  K: number,
  expansion: number,
  abandon: number,
  deferExtra: number,
): PathRecommendation {
  if (S > K * 1.2 && expansion > K) return 'execute'
  if (deferExtra > expansion * 0.3) return 'defer'
  if (abandon > expansion) return 'abandon'
  return 'execute'
}

/**
 * Valuate an A→B path by finance metrics (S, K, efficiency, BS, BOPM, recommendation).
 */
export function valuatePathFinance(
  nodes: PathFinanceNode[],
  opts?: {
    timeHorizonDays?: number
    riskFreeRateDaily?: number
    defaultVolatility?: number
  },
): PathFinanceValuation {
  const S = aggregateUnderlyingValue(nodes)
  const K = aggregateExecutionCost(nodes)
  const T = Math.max(opts?.timeHorizonDays ?? Math.max(nodes.length * 7, 7), 1)
  const r = opts?.riskFreeRateDaily ?? DEFAULT_R_DAILY
  const prior = opts?.defaultVolatility ?? DEFAULT_SIGMA
  const sigma = sigmaFromGammas(nodes, prior)

  const efficiency = K > 0 ? S / K : 0
  const pathRoi = efficiency
  const bs = blackScholesCall(S, K, sigma, r, T)
  const bopmCall = bopmAmericanCall(S, K, sigma, r, T, Math.min(Math.max(Math.round(T), 3), 12))
  const bopmPut = (() => {
    // Put stub via put-call parity on BS when tree put not needed for ranking
    const call = bs
    const Tyear = T / 365
    const rAnnual = r * 365
    return Math.max(call - S + K * Math.exp(-rAnnual * Tyear), 0)
  })()
  const deferExtra = Math.max(bopmCall - Math.max(S - K, 0), 0)
  const expectedReturn = K > 0 ? (bopmCall - K) / K : 0
  const sharpeRatio =
    sigma > 0 ? Math.round((expectedReturn / sigma) * 10000) / 10000 : 0

  return {
    underlyingValue: Math.round(S * 100) / 100,
    executionCost: Math.round(K * 100) / 100,
    efficiency: Math.round(efficiency * 10000) / 10000,
    blackScholesValue: Math.round(bs * 100) / 100,
    bopmTreeValue: Math.round(bopmCall * 100) / 100,
    recommendation: recommend(S, K, bopmCall, bopmPut, deferExtra),
    pathRoi: Math.round(pathRoi * 10000) / 10000,
    sharpeRatio,
  }
}

/** Infer response dataProfile from node tags / whether S,K are non-zero. */
export function inferPathDataProfile(
  nodes: Array<{ dataProfile?: string; reward?: PathFinanceReward; cost?: PathFinanceCost }>,
): PathDataProfile {
  if (nodes.some((n) => n.dataProfile === 'finance-synthetic')) return 'finance-synthetic'
  if (nodes.some((n) => n.dataProfile === 'finance')) return 'finance'
  const S = aggregateUnderlyingValue(nodes)
  const K = aggregateExecutionCost(nodes)
  if (S > 0 && K > 0) return 'finance'
  return 'structural'
}

