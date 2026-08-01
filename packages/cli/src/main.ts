/**
 * HeatIris CLI runtime entry (loaded via tsx from bin/heatiris.mjs).
 * Wires real @heatiris/{schema,core,reward,points,identity} packages.
 */
import {
  CLI_VERSION,
  parseCliArgs,
  ensureAutoInit,
  runInit,
  runSync,
  runIngest,
  runStats,
  runLayers,
  runAnalyze,
  runPointsBalance,
  runPointsEarnDemo,
  runPointsRedeem,
  runFeedPack,
  runFeedVerify,
  runFeedPush,
  runFeedPull,
} from './cli'
import { configureDnsFallback } from './dns'
import { runPipelineFile } from './pipeline'
import { startServe } from './serve'
import { join } from 'node:path'
import { LAYER_WEIGHTS, REDEEM_RATE_TABLE } from '@heatiris/points'
import {
  createAccount,
  deleteAccount,
  exportPublicKey,
  readAccount,
  setAccountEmail,
  setAccountPhone,
  sign,
  toPublicView,
  verify,
} from '@heatiris/identity'
import { initLocale, localizeThrownMessage, t } from './i18n'
function printHelp(): void {
  console.log(t('help.body', { version: CLI_VERSION }))
}
function printPointsRates(): void {
  console.log(t('log.earnWeights'))
  for (const [layer, w] of Object.entries(LAYER_WEIGHTS)) {
    console.log(`  ${layer}=${w}`)
  }
  console.log(t('log.redeemTable'))
  for (const row of REDEEM_RATE_TABLE) {
    console.log(`  ${row.modelId}\t${row.pointsPerMillionTokens}${row.label ? `\t(${row.label})` : ''}`)
  }
}
export async function main(argv: string[] = process.argv): Promise<void> {
  configureDnsFallback()
  const {
    cmd,
    dataDir,
    dataDirExplicit,
    joinGlobal,
    ingestFile,
    startNodeId,
    pointsSub,
    modelId,
    pointsAmount,
    accountSub,
    accountValue,
    accountValue2,
    accountValue3,
    email,
    phone,
    pipelineFile,
    port,
    clientDir,
    force,
    yes,
    feedSub,
    feedFile,
    feedOut,
    feedSeq,
    feedPrevHash,
    feedGrantL3,
    feedGrantL4,
    feedLevels,
    feedRelayUrl,
    feedSince,
    feedInproc,
    lang,
  } = parseCliArgs(argv)
  initLocale(lang)
  switch (cmd) {
    case 'version':
      console.log(CLI_VERSION)
      return
    case 'init': {
      const settings = await runInit(dataDir)
      console.log(t('log.initOk', { dataDir }))
      console.log(t('log.syncSettings', { settings: JSON.stringify(settings) }))
      return
    }
    case 'sync': {
      const settings = await runSync(dataDir, joinGlobal)
      console.log(t('log.syncOk'))
      console.log(t('log.syncSettings', { settings: JSON.stringify(settings) }))
      console.log(t('log.syncNote'))
      return
    }
    case 'ingest': {
      if (!ingestFile) throw new Error('ingest requires <file.json> (NDJSON or JSON array)')
      await ensureAutoInit(dataDir)
      const result = await runIngest(dataDir, ingestFile)
      console.log(t('log.ingestOk', { file: ingestFile }))
      console.log(
        t('log.ingestStats', {
          accepted: result.accepted,
          byLayer: JSON.stringify(result.byLayer),
          store: result.store,
        }),
      )
      if (result.nodes != null || result.edges != null) {
        console.log(
          t('log.note', {
            note: `graph nodes=${result.nodes ?? 0} edges=${result.edges ?? 0}`,
          }),
        )
      }
      if (result.error) console.log(t('log.note', { note: result.error }))
      return
    }
    case 'stats': {
      await ensureAutoInit(dataDir)
      const out = await runStats(dataDir)
      console.log(t('log.stats', { dataDir }))
      console.log(JSON.stringify(out, null, 2))
      return
    }
    case 'layers': {
      console.log(t('log.layersHeader'))
      for (const row of runLayers()) {
        console.log(`  ${row.level}  ${row.title}`)
        console.log(`       ${row.summary}`)
      }
      console.log(t('log.layersSync'))
      return
    }
    case 'analyze': {
      await ensureAutoInit(dataDir)
      console.log(
        t('log.analyze', {
          dataDir,
          start: startNodeId ? ` start=${startNodeId}` : '',
        }),
      )
      const result = await runAnalyze(dataDir, startNodeId)
      console.log(t('log.prefixed', { message: result.message }))
      console.log(
        JSON.stringify(
          {
            status: result.status,
            paths: result.paths,
            nodesExplored: result.nodesExplored,
            package: '@heatiris/reward',
          },
          null,
          2,
        ),
      )
      return
    }
    case 'points': {
      if (!pointsSub) {
        console.log(t('log.pointsHelp'))
        printPointsRates()
        console.log('\nUsage:')
        console.log('  heatiris points balance [--data-dir ...]')
        console.log('  heatiris points earn-demo [--data-dir ...]')
        console.log('  heatiris points redeem --model <id> --points <n> [--data-dir ...]')
        return
      }
      if (pointsSub === 'balance') {
        const result = await runPointsBalance(dataDir)
        console.log(t('log.pointsBalance', { dataDir }))
        console.log(t('log.prefixed', { message: result.message }))
        console.log(JSON.stringify({ status: result.status, balance: result.balance, ...result.detail }, null, 2))
        return
      }
      if (pointsSub === 'earn-demo') {
        const result = await runPointsEarnDemo(dataDir)
        console.log(t('log.pointsEarnDemo', { dataDir }))
        console.log(t('log.prefixed', { message: result.message }))
        console.log(JSON.stringify({ status: result.status, ...result.detail }, null, 2))
        return
      }
      if (pointsSub === 'redeem') {
        const result = await runPointsRedeem(dataDir, modelId, pointsAmount)
        console.log(t('log.pointsRedeem', { dataDir }))
        console.log(t('log.prefixed', { message: result.message }))
        console.log(JSON.stringify({ status: result.status, ...result.detail }, null, 2))
        if (result.status === 'error') process.exitCode = 1
        return
      }
      printHelp()
      return
    }
    case 'account': {
      if (!accountSub) {
        console.log(t('log.accountHelp'))
        console.log(t('log.accountHelpCmds'))
        return
      }
      if (accountSub === 'new') {
        await ensureAutoInit(dataDir)
        let account
        try {
          account = await createAccount({
            dataDir,
            force: !!force,
            email,
            phone,
          })
        } catch (err) {
          if (err instanceof Error) {
            throw new Error(localizeThrownMessage(err.message))
          }
          throw err
        }
        console.log(t('log.accountNew', { publicKeyId: account.publicKeyId }))
        console.log(t('log.accountAlg', { wrap: account.encryptedPrivateKey.alg }))
        console.log(JSON.stringify(toPublicView(account), null, 2))
        return
      }
      if (accountSub === 'show') {
        await ensureAutoInit(dataDir)
        const account = await readAccount(dataDir)
        if (!account) {
          console.log(t('log.noAccount'))
          process.exitCode = 1
          return
        }
        const view = toPublicView(account)
        console.log(t('log.accountShow', { dataDir }))
        console.log(t('log.accountPublicKeyId', { publicKeyId: view.publicKeyId }))
        console.log(t('log.accountShowAlg', { alg: view.alg, wrap: view.wrap }))
        console.log(JSON.stringify(view, null, 2))
        return
      }
      if (accountSub === 'delete') {
        if (!yes) {
          throw new Error(t('err.accountDeleteNeedsYes'))
        }
        const removed = await deleteAccount(dataDir)
        if (!removed) {
          console.log(t('log.accountDeleteEmpty', { dataDir }))
          return
        }
        console.log(t('log.accountDeleteOk'))
        console.log(t('log.accountRecreate'))
        return
      }
      if (accountSub === 'set-email') {
        if (!accountValue) throw new Error('account set-email requires <email>')
        const account = await setAccountEmail(dataDir, accountValue)
        console.log(t('log.accountSetEmailOk'))
        console.log(JSON.stringify(toPublicView(account), null, 2))
        return
      }
      if (accountSub === 'set-phone') {
        if (!accountValue) throw new Error('account set-phone requires <phone>')
        const account = await setAccountPhone(dataDir, accountValue)
        console.log(t('log.accountSetPhoneOk'))
        console.log(JSON.stringify(toPublicView(account), null, 2))
        return
      }
      if (accountSub === 'export-pub') {
        const pub = await exportPublicKey(dataDir)
        console.log(pub)
        return
      }
      if (accountSub === 'sign') {
        if (!accountValue) throw new Error('account sign requires --message <text>')
        const out = await sign(dataDir, accountValue)
        console.log(JSON.stringify(out, null, 2))
        return
      }
      if (accountSub === 'verify') {
        if (!accountValue || !accountValue2 || !accountValue3) {
          throw new Error('account verify requires <pubkey> <message> <signatureHex>')
        }
        const ok = verify(accountValue, accountValue2, accountValue3)
        console.log(JSON.stringify({ ok }, null, 2))
        if (!ok) process.exitCode = 1
        return
      }
      printHelp()
      return
    }
    case 'feed': {
      if (!feedSub) {
        console.log(t('log.feedHelp'))
        console.log(t('log.feedHelpCmds'))
        return
      }
      if (feedSub === 'pack') {
        await ensureAutoInit(dataDir)
        const outPath =
          feedOut ?? join(dataDir, 'feed-batch.json')
        const result = await runFeedPack(dataDir, {
          outPath,
          levels: feedLevels,
          seq: feedSeq,
          prevBatchHash: feedPrevHash,
          grantL3: feedGrantL3,
          grantL4: feedGrantL4,
        })
        console.log(t('log.feedPack', { dataDir }))
        console.log(t('log.prefixed', { message: result.message }))
        console.log(
          JSON.stringify(
            {
              status: result.status,
              batchHash: result.batchHash,
              seq: result.seq,
              included: result.included,
              skippedSecret: result.skippedSecret,
              skippedLayer: result.skippedLayer,
              outPath: result.outPath,
            },
            null,
            2,
          ),
        )
        if (result.status === 'error') process.exitCode = 1
        return
      }
      if (feedSub === 'verify') {
        if (!feedFile) throw new Error('feed verify requires <batch.json>')
        await ensureAutoInit(dataDir)
        const result = await runFeedVerify(dataDir, feedFile)
        console.log(t('log.feedVerify', { file: feedFile }))
        console.log(t('log.prefixed', { message: result.message }))
        console.log(JSON.stringify({ status: result.status, detail: result.detail }, null, 2))
        if (result.status === 'error') process.exitCode = 1
        return
      }
      if (feedSub === 'push') {
        await ensureAutoInit(dataDir)
        if (!(await readAccount(dataDir))) {
          await createAccount({ dataDir })
          console.log(t('log.feedAutoAccount'))
        }
        const result = await runFeedPush(dataDir, {
          relayUrl: feedRelayUrl,
          inproc: feedInproc,
          batchFile: feedFile,
          outPath: feedOut ?? join(dataDir, 'feed-batch.json'),
          levels: feedLevels,
          seq: feedSeq,
          prevBatchHash: feedPrevHash,
          grantL3: feedGrantL3,
          grantL4: feedGrantL4,
        })
        console.log(
          t('log.feedPush', { relay: result.relayUrl ?? feedRelayUrl ?? 'default' }),
        )
        console.log(t('log.prefixed', { message: result.message }))
        console.log(
          JSON.stringify(
            {
              status: result.status,
              batchHash: result.batchHash,
              seq: result.seq,
              included: result.included,
              duplicate: result.duplicate,
              pointsCredited: result.pointsCredited,
              balance: result.balance,
            },
            null,
            2,
          ),
        )
        if (result.status === 'error') process.exitCode = 1
        return
      }
      if (feedSub === 'pull') {
        await ensureAutoInit(dataDir)
        const result = await runFeedPull(dataDir, {
          relayUrl: feedRelayUrl,
          inproc: feedInproc,
          since: feedSince,
        })
        console.log(t('log.feedPull', { message: result.message }))
        console.log(
          JSON.stringify(
            {
              status: result.status,
              count: result.batches?.length ?? 0,
              nextSince: result.nextSince,
              batches: result.batches,
            },
            null,
            2,
          ),
        )
        if (result.status === 'error') process.exitCode = 1
        return
      }
      printHelp()
      return
    }
    case 'run': {
      if (!pipelineFile) throw new Error('run requires <pipeline.yaml>')
      console.log(t('log.run', { file: pipelineFile }))
      const result = await runPipelineFile(
        pipelineFile,
        dataDirExplicit ? { dataDir } : undefined,
      )
      console.log(t('log.dataDir', { dataDir: result.dataDir }))
      for (const step of result.steps) {
        console.log(
          t('log.step', { step: step.step, status: step.ok ? 'ok' : 'FAIL' }),
        )
        console.log(JSON.stringify(step.detail, null, 2))
      }
      if (result.steps.some((s) => !s.ok)) process.exitCode = 1
      return
    }
    case 'serve': {
      const listenPort = port ?? 7788
      // startServe auto-inits; log once here for CLI parity
      await ensureAutoInit(dataDir)
      const srv = await startServe({ port: listenPort, dataDir, clientDir })
      console.log(t('log.serveListening', { url: srv.url }))
      console.log(t('log.dataDir', { dataDir }))
      console.log(t('log.clientDir', { clientDir: clientDir ?? '(auto)' }))
      console.log(t('log.serveApi'))
      console.log(t('log.serveLanding'))
      console.log(t('log.serveStop'))
      await new Promise<void>(() => {
        /* keep process alive until signal */
      })
      return
    }
    case 'help':
    default:
      printHelp()
  }
}
