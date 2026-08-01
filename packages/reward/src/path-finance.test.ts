import { describe, expect, it } from 'vitest'
import {
  aggregateExecutionCost,
  aggregateUnderlyingValue,
  blackScholesCall,
  inferPathDataProfile,
  valuatePathFinance,
} from './path-finance.js'

describe('path-finance', () => {
  it('aggregates S/K like beam terminal valuation', () => {
    const nodes = [
      {
        reward: { exposure: 1000, leads: 2, deals: 1 },
        cost: { time: 1, credits: 50, labor: 0.5, riskDraw: 0.1 },
      },
      {
        reward: { exposure: 2000, leads: 1, deals: 0 },
        cost: { time: 0.5, credits: 20, labor: 0.2, riskDraw: 0 },
      },
    ]
    // S = 1000/1000+20+100 + 2000/1000+10+0 = 1+20+100+2+10 = 133
    expect(aggregateUnderlyingValue(nodes)).toBe(133)
    // K = 50+50+50+20 + 25+20+20+0 = 170+65 = 235
    expect(aggregateExecutionCost(nodes)).toBe(235)
  })

  it('valuatePathFinance returns finance primaries (S/K/BS/BOPM)', () => {
    const v = valuatePathFinance([
      {
        reward: { exposure: 5000, leads: 10, deals: 3 },
        cost: { time: 2, credits: 100, labor: 1, riskDraw: 0.1 },
        gamma: 0.85,
      },
      {
        reward: { exposure: 3000, leads: 5, deals: 1 },
        cost: { time: 1, credits: 40, labor: 0.5, riskDraw: 0.05 },
        gamma: 0.9,
      },
    ])
    expect(v.underlyingValue).toBeGreaterThan(0)
    expect(v.executionCost).toBeGreaterThan(0)
    expect(v.efficiency).toBeGreaterThan(0)
    expect(v.blackScholesValue).toBeGreaterThanOrEqual(0)
    expect(v.bopmTreeValue).toBeGreaterThanOrEqual(0)
    expect(['execute', 'defer', 'abandon']).toContain(v.recommendation)
  })

  it('ATM BS call is roughly 0.1·S for short-dated moderate vol', () => {
    const c = blackScholesCall(100, 100, 0.35, 0.02 / 365, 30)
    expect(c).toBeGreaterThan(1)
    expect(c).toBeLessThan(20)
  })

  it('infers finance-synthetic dataProfile from node tags', () => {
    expect(
      inferPathDataProfile([{ dataProfile: 'finance-synthetic', reward: { exposure: 1, leads: 1, deals: 1 } }]),
    ).toBe('finance-synthetic')
    expect(inferPathDataProfile([])).toBe('structural')
  })
})

