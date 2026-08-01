#!/usr/bin/env node
/**
 * Download SNAP facebook_combined, trim to ~2000 edges, emit HeatIris NDJSON.
 *
 * Usage (from opensource/heatiris):
 *   node scripts/fetch-social-sample.mjs
 *   node scripts/fetch-social-sample.mjs --edges 2000
 */
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, writeFile, access } from 'node:fs/promises'
import { createGunzip } from 'node:zlib'
import { pipeline } from 'node:stream/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const OUT_DIR = join(ROOT, 'examples', 'social')
const SNAP_URL = 'https://snap.stanford.edu/data/facebook_combined.txt.gz'
const EDGE_LIMIT = (() => {
  const i = process.argv.indexOf('--edges')
  if (i >= 0 && process.argv[i + 1]) return Math.max(1, Number(process.argv[i + 1]) || 2000)
  return 2000
})()

async function downloadGz(dest) {
  console.log(`[fetch-social] GET ${SNAP_URL}`)
  const res = await fetch(SNAP_URL, { redirect: 'follow' })
  if (!res.ok || !res.body) {
    throw new Error(`download failed: HTTP ${res.status} ${res.statusText}`)
  }
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest))
  const st = await readFile(dest)
  console.log(`[fetch-social] wrote ${dest} (${st.length} bytes)`)
}

async function gunzipToText(gzPath) {
  const { createReadStream } = await import('node:fs')
  const { Writable } = await import('node:stream')
  const chunks = []
  const sink = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(chunk)
      cb()
    },
  })
  await pipeline(createReadStream(gzPath), createGunzip(), sink)
  return Buffer.concat(chunks).toString('utf8')
}

function parseEdgeLines(text, limit) {
  const edges = []
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const parts = t.split(/\s+/)
    if (parts.length < 2) continue
    edges.push([parts[0], parts[1]])
    if (edges.length >= limit) break
  }
  return edges
}

function toNdjson(edges, baseTs = 1_710_000_000_000) {
  return edges
    .map(([u, v], i) =>
      JSON.stringify({
        id: `fb-edge-${i}`,
        kind: 'social.edge',
        layer: 'L2',
        ts: baseTs + i,
        payload: {
          from: u,
          to: v,
          source: 'snap-facebook',
          dataset: 'facebook_combined',
          undirected: true,
        },
      }),
    )
    .join('\n') + '\n'
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true })
  const gzPath = join(OUT_DIR, 'facebook_combined.txt.gz')
  const txt2k = join(OUT_DIR, 'facebook_combined.2k.txt')
  const ndjson = join(OUT_DIR, 'facebook.2k.ndjson')

  let haveGz = false
  try {
    await access(gzPath)
    haveGz = true
    console.log(`[fetch-social] reusing cached ${gzPath}`)
  } catch {
    /* download */
  }

  if (!haveGz) {
    try {
      await downloadGz(gzPath)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error(`[fetch-social] download failed: ${msg}`)
      console.error(`[fetch-social] URL: ${SNAP_URL}`)
      // Minimal synthetic fallback so smoke paths still work offline
      const synth = []
      for (let i = 0; i < Math.min(EDGE_LIMIT, 50); i++) {
        synth.push([String(i), String(i + 1)])
      }
      const edgeText = synth.map(([a, b]) => `${a} ${b}`).join('\n') + '\n'
      await writeFile(txt2k, edgeText, 'utf8')
      await writeFile(ndjson, toNdjson(synth), 'utf8')
      await writeFile(
        join(OUT_DIR, 'SYNTHETIC_NOTE.md'),
        [
          '# Synthetic fallback',
          '',
          `Real SNAP download failed (${msg}).`,
          `URL: ${SNAP_URL}`,
          `Created a tiny synthetic edge list (${synth.length} edges) for local smoke only.`,
          '',
        ].join('\n'),
        'utf8',
      )
      console.log(`[fetch-social] wrote synthetic ${txt2k} + ${ndjson}`)
      process.exitCode = 2
      return
    }
  }

  const text = await gunzipToText(gzPath)
  const edges = parseEdgeLines(text, EDGE_LIMIT)
  if (edges.length === 0) throw new Error('no edges parsed from SNAP file')

  const edgeText = edges.map(([a, b]) => `${a} ${b}`).join('\n') + '\n'
  await writeFile(txt2k, edgeText, 'utf8')
  await writeFile(ndjson, toNdjson(edges), 'utf8')

  const nodes = new Set()
  for (const [u, v] of edges) {
    nodes.add(u)
    nodes.add(v)
  }
  console.log(`[fetch-social] edges=${edges.length} unique_nodes=${nodes.size}`)
  console.log(`[fetch-social] wrote ${txt2k}`)
  console.log(`[fetch-social] wrote ${ndjson}`)
}

main().catch((err) => {
  console.error('[fetch-social]', err)
  process.exitCode = 1
})
