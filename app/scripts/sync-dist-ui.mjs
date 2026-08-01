#!/usr/bin/env node
/** Sync boot splash into dist-ui (Tauri frontendDist). */
import { copyFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist-ui')
mkdirSync(join(dist, 'src'), { recursive: true })
mkdirSync(join(dist, 'assets'), { recursive: true })
copyFileSync(join(root, 'index.html'), join(dist, 'index.html'))
copyFileSync(join(root, 'src/boot.js'), join(dist, 'src/boot.js'))
const markSrc = join(root, 'assets/heatiris-mark.png')
if (existsSync(markSrc)) {
  copyFileSync(markSrc, join(dist, 'assets/heatiris-mark.png'))
}
console.log('[HeatIris app] dist-ui synced')
