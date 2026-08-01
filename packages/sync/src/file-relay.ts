/**
 * File-backed Sync Feed V0 relay — JSONL append + in-memory authorId:seq index.
 * Survives process restart; sqlite-free.
 */

import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { FeedBatch } from '@heatiris/schema'
import {
  LocalRelay,
  createLocalRelay,
  type LocalRelayAcceptResult,
  type LocalRelayFirehoseOpts,
  type LocalRelayFirehoseResult,
  type LocalRelayOptions,
  type LocalRelayStatus,
} from './relay.js'

/** NDJSON log under dataDir. */
export const FILE_RELAY_BATCHES_NAME = 'batches.ndjson'

export interface FileRelayPersistedEntry {
  batch: FeedBatch
  batchHash: string
  authorId: string
  seq: number
  acceptedAt: number
}

export interface FileRelayStatus extends LocalRelayStatus {
  mode: 'file-jsonl'
  dataDir: string
  batchesPath: string
}

export interface FileRelayOptions extends LocalRelayOptions {
  /** Override batches filename (default batches.ndjson). */
  batchesFileName?: string
}

/**
 * Durable relay: verify/accept via LocalRelay; append accepted batches to NDJSON.
 * Load on open rebuilds the authorId:seq index + firehose order.
 */
export class FileRelay {
  private readonly inner: LocalRelay
  private readonly dataDir: string
  private readonly batchesPath: string
  private writeChain: Promise<void> = Promise.resolve()

  private constructor(dataDir: string, batchesPath: string, inner: LocalRelay) {
    this.dataDir = dataDir
    this.batchesPath = batchesPath
    this.inner = inner
  }

  static async open(dataDir: string, opts: FileRelayOptions = {}): Promise<FileRelay> {
    await mkdir(dataDir, { recursive: true })
    const batchesPath = join(dataDir, opts.batchesFileName ?? FILE_RELAY_BATCHES_NAME)
    const inner = createLocalRelay(opts)

    if (existsSync(batchesPath)) {
      const text = await readFile(batchesPath, 'utf8')
      let lineNo = 0
      for (const line of text.split(/\r?\n/)) {
        lineNo += 1
        const s = line.trim()
        if (!s) continue
        let row: FileRelayPersistedEntry | FeedBatch
        try {
          row = JSON.parse(s) as FileRelayPersistedEntry | FeedBatch
        } catch (err) {
          throw new Error(
            `file-relay: invalid JSON at ${batchesPath}:${lineNo}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          )
        }
        const batch =
          row && typeof row === 'object' && 'batch' in row && row.batch
            ? (row as FileRelayPersistedEntry).batch
            : (row as FeedBatch)
        const result = inner.accept(batch)
        if (!result.ok) {
          throw new Error(
            `file-relay: refuse load at ${batchesPath}:${lineNo}: ${result.code} ${result.message}`,
          )
        }
      }
    }

    return new FileRelay(dataDir, batchesPath, inner)
  }

  status(): FileRelayStatus {
    const base = this.inner.status()
    return {
      ...base,
      mode: 'file-jsonl',
      dataDir: this.dataDir,
      batchesPath: this.batchesPath,
    }
  }

  /**
   * Verify + accept; persist new (non-duplicate) batches to NDJSON.
   * Appends are serialized so concurrent accepts cannot interleave lines.
   */
  async accept(batch: FeedBatch, rawBytes?: number): Promise<LocalRelayAcceptResult> {
    const result = this.inner.accept(batch, rawBytes)
    if (result.ok && !result.duplicate) {
      const entry: FileRelayPersistedEntry = {
        batch,
        batchHash: result.batchHash,
        authorId: batch.body.authorId,
        seq: result.seq,
        acceptedAt: Date.now(),
      }
      const line = `${JSON.stringify(entry)}\n`
      this.writeChain = this.writeChain.then(() => appendFile(this.batchesPath, line, 'utf8'))
      await this.writeChain
    }
    return result
  }

  firehoseList(opts?: LocalRelayFirehoseOpts): LocalRelayFirehoseResult {
    return this.inner.firehoseList(opts)
  }

  static toPostResponse = LocalRelay.toPostResponse
}

/** Open or create a file-backed relay under `dataDir`. */
export async function createFileRelay(
  dataDir: string,
  opts?: FileRelayOptions,
): Promise<FileRelay> {
  return FileRelay.open(dataDir, opts)
}
