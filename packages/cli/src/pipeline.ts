/**
 * Minimal YAML / JSON pipeline runner for `heatiris run <file>`.
 */

import { readFile } from 'node:fs/promises'
import { dirname, isAbsolute, resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import {
  runInit,
  runIngest,
  runAnalyze,
  runPointsEarnDemo,
  runPointsBalance,
  runSync,
  runFeedPack,
  runFeedPush,
  runFeedPull,
  type AnalyzeCliResult,
  type PointsCliResult,
  type FeedPackCliResult,
  type FeedPushCliResult,
  type FeedPullCliResult,
} from './cli.js'
import { defaultDataDir } from './paths.js'
import type { SyncLevel } from '@heatiris/schema'

export type PipelineStepName = 'init' | 'ingest' | 'analyze' | 'points' | 'sync' | 'feed'

export interface PipelineStepResult {
  step: PipelineStepName
  ok: boolean
  detail: unknown
}

export interface PipelineResult {
  file: string
  dataDir: string
  steps: PipelineStepResult[]
}

type RawStep =
  | string
  | {
      init?: unknown
      ingest?: unknown
      analyze?: unknown
      points?: unknown
      sync?: unknown
      feed?: unknown
    }
  | Record<string, unknown>

interface ParsedPipeline {
  dataDir?: string
  steps: Array<{ name: PipelineStepName; args: Record<string, unknown> }>
}

const STEP_NAMES: PipelineStepName[] = ['init', 'ingest', 'analyze', 'points', 'sync', 'feed']

function asRecord(v: unknown): Record<string, unknown> {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
  return {}
}

function normalizeStep(raw: RawStep): { name: PipelineStepName; args: Record<string, unknown> } {
  if (typeof raw === 'string') {
    const name = raw as PipelineStepName
    if (!STEP_NAMES.includes(name)) {
      throw new Error(`unknown pipeline step: ${raw}`)
    }
    return { name, args: {} }
  }

  const keys = Object.keys(raw).filter((k) => STEP_NAMES.includes(k as PipelineStepName))
  if (keys.length !== 1) {
    throw new Error(
      `pipeline step must have exactly one of ${STEP_NAMES.join('|')}, got: ${JSON.stringify(raw)}`,
    )
  }
  const name = keys[0]! as PipelineStepName
  const val = (raw as Record<string, unknown>)[name]

  if (name === 'ingest') {
    if (typeof val === 'string') return { name, args: { file: val } }
    return { name, args: asRecord(val) }
  }
  if (name === 'points') {
    if (typeof val === 'string') return { name, args: { action: val } }
    if (val === true) return { name, args: { action: 'earn-demo' } }
    return { name, args: asRecord(val) }
  }
  if (name === 'analyze') {
    if (typeof val === 'string') return { name, args: { start: val } }
    return { name, args: asRecord(val) }
  }
  if (name === 'sync') {
    if (val === true) return { name, args: { joinGlobal: true } }
    return { name, args: asRecord(val) }
  }
  if (name === 'feed') {
    if (typeof val === 'string') return { name, args: { action: val } }
    return { name, args: asRecord(val) }
  }
  return { name, args: asRecord(val) }
}

export function parsePipelineDoc(doc: unknown): ParsedPipeline {
  if (!doc || typeof doc !== 'object') throw new Error('pipeline must be an object')
  const o = doc as Record<string, unknown>
  const stepsRaw = o.steps
  if (!Array.isArray(stepsRaw) || stepsRaw.length === 0) {
    throw new Error('pipeline.steps must be a non-empty array')
  }
  return {
    dataDir: typeof o.dataDir === 'string' ? o.dataDir : undefined,
    steps: stepsRaw.map((s) => normalizeStep(s as RawStep)),
  }
}

function resolveMaybe(baseDir: string, p: string): string {
  return isAbsolute(p) ? p : resolve(baseDir, p)
}

function parseLevels(v: unknown): SyncLevel[] | undefined {
  if (Array.isArray(v)) return v as SyncLevel[]
  if (typeof v === 'string') {
    return v.split(/[,+\s]+/).filter(Boolean) as SyncLevel[]
  }
  return undefined
}

/**
 * Load YAML or JSON pipeline and execute steps sequentially.
 */
export async function runPipelineFile(
  filePath: string,
  opts?: { dataDir?: string },
): Promise<PipelineResult> {
  const abs = resolve(filePath)
  const text = await readFile(abs, 'utf8')
  const baseDir = dirname(abs)
  let doc: unknown
  if (abs.endsWith('.json')) {
    doc = JSON.parse(text)
  } else {
    doc = parseYaml(text)
  }
  const pipeline = parsePipelineDoc(doc)
  const dataDir = resolve(
    opts?.dataDir ??
      (pipeline.dataDir ? resolveMaybe(baseDir, pipeline.dataDir) : defaultDataDir()),
  )

  const results: PipelineStepResult[] = []

  for (const step of pipeline.steps) {
    try {
      if (step.name === 'init') {
        const settings = await runInit(dataDir)
        results.push({ step: 'init', ok: true, detail: settings })
        continue
      }
      if (step.name === 'ingest') {
        const file = step.args.file ?? step.args.path
        if (typeof file !== 'string' || !file) {
          throw new Error('ingest step requires file: <path>')
        }
        const ingestPath = resolveMaybe(baseDir, file)
        const out = await runIngest(dataDir, ingestPath)
        results.push({ step: 'ingest', ok: true, detail: { file: ingestPath, ...out } })
        continue
      }
      if (step.name === 'analyze') {
        const start =
          typeof step.args.start === 'string'
            ? step.args.start
            : typeof step.args.startNodeId === 'string'
              ? step.args.startNodeId
              : undefined
        const out: AnalyzeCliResult = await runAnalyze(dataDir, start)
        results.push({ step: 'analyze', ok: out.status !== 'error', detail: out })
        continue
      }
      if (step.name === 'points') {
        const action = String(step.args.action ?? step.args.cmd ?? 'earn-demo')
        let out: PointsCliResult
        if (action === 'balance') {
          out = await runPointsBalance(dataDir)
        } else if (action === 'earn-demo' || action === 'earn') {
          out = await runPointsEarnDemo(dataDir)
        } else {
          throw new Error(`points step unknown action: ${action}`)
        }
        results.push({ step: 'points', ok: out.status === 'ok', detail: out })
        continue
      }
      if (step.name === 'sync') {
        const join =
          step.args.joinGlobal === true ||
          step.args.joinGlobalHotGraph === true ||
          step.args['join-global'] === true
        if (!join) {
          throw new Error('sync step requires joinGlobal: true (local-only: omit sync)')
        }
        const settings = await runSync(dataDir, true)
        results.push({ step: 'sync', ok: true, detail: settings })
        continue
      }
      if (step.name === 'feed') {
        const action = String(step.args.action ?? step.args.cmd ?? 'pack')
        const levels = parseLevels(step.args.levels)
        const grantL3 = step.args.grantL3 === true || step.args['grant-l3'] === true
        const grantL4 = step.args.grantL4 === true || step.args['grant-l4'] === true
        const relay =
          typeof step.args.relay === 'string'
            ? step.args.relay
            : typeof step.args.relayUrl === 'string'
              ? step.args.relayUrl
              : 'inproc'
        const inproc = relay === 'inproc' || relay === 'local' || relay === 'memory'

        if (action === 'pack' || action === 'push') {
          const { createAccount, readAccount } = await import('@heatiris/identity')
          if (!(await readAccount(dataDir))) {
            await createAccount({ dataDir })
          }
        }
        if (action === 'pack') {
          const out: FeedPackCliResult = await runFeedPack(dataDir, {
            levels,
            grantL3,
            grantL4,
            seq: typeof step.args.seq === 'number' ? step.args.seq : undefined,
            outPath:
              typeof step.args.out === 'string'
                ? resolveMaybe(baseDir, step.args.out)
                : typeof step.args.outPath === 'string'
                  ? resolveMaybe(baseDir, step.args.outPath)
                  : undefined,
          })
          results.push({ step: 'feed', ok: out.status === 'ok', detail: { action, ...out } })
          continue
        }
        if (action === 'push') {
          const out: FeedPushCliResult = await runFeedPush(dataDir, {
            relayUrl: inproc ? 'inproc' : relay,
            inproc,
            levels,
            grantL3,
            grantL4,
            seq: typeof step.args.seq === 'number' ? step.args.seq : undefined,
          })
          results.push({ step: 'feed', ok: out.status === 'ok', detail: { action, ...out } })
          continue
        }
        if (action === 'pull') {
          const out: FeedPullCliResult = await runFeedPull(dataDir, {
            relayUrl: inproc ? 'inproc' : relay,
            inproc,
            since: typeof step.args.since === 'number' ? step.args.since : undefined,
          })
          results.push({ step: 'feed', ok: out.status === 'ok', detail: { action, ...out } })
          continue
        }
        throw new Error(`feed step unknown action: ${action}`)
      }
    } catch (err) {
      results.push({
        step: step.name,
        ok: false,
        detail: { error: err instanceof Error ? err.message : String(err) },
      })
      break
    }
  }

  return { file: abs, dataDir, steps: results }
}
