/**
 * dage-ingest.ts — DataIngestion 统一事件模型（DAGE 数据接入层契约）。
 *
 * 设计:docs/design/2607290210-DataIngestion事件闭环设计.md
 *
 * 六类业务动作(发布/评论/私信/素材/热点/账号状态)统一归一为 IngestEvent,
 * 由 main/cockpit/ingest-collect.ts 采集、ingest-mapper.ts 映射为图节点/边。
 *
 * 幂等约定:sourceId 是同 kind 内的唯一键;节点 ID 由 (kind, sourceId) 决定性派生,
 * 重复灌入走 CozoDB :put upsert,不产生重复节点/边。
 */

import type { DagePlatform } from './dage-schema-v2'

/** 事件类别 —— 与六类业务动作一一对应。 */
export type IngestEventKind =
  | 'publish'        // 发布记录(publish_records)
  | 'comment'        // 评论回复(comment_replies)
  | 'dm'             // 私信会话(dm_threads)
  | 'asset'          // 素材入库(content_items)
  | 'trend'          // 热点候选(KV hot::items)
  | 'account_state'  // 账号运营状态(KV accounts::items + publish_records 派生)

/**
 * 统一灌入事件。
 *
 * ts 是【业务发生时间】而非采集时间——游标按 ts 推进,故上游必须给稳定值
 * (缺失时采集器兜底为 0 并被过滤,不允许用 Date.now() 顶替,否则游标会跳过真实新数据)。
 */
export interface IngestEvent {
  kind: IngestEventKind
  /** 幂等键(同 kind 内唯一;进入节点 ID)。 */
  sourceId: string
  /** 业务发生时间 epoch ms。 */
  ts: number
  /** 关联运营账号 ID(无则空串)。 */
  accountId: string
  /** 原始平台码(dy/xhs/wechat/...;映射时归一到 DagePlatform)。 */
  platform: string
  /** 类别特有载荷(mapper 按 kind 解析)。 */
  payload: Record<string, unknown>
}

/** 采集游标:各 kind 已处理到的最大业务时间戳(epoch ms)。 */
export type IngestCursor = Partial<Record<IngestEventKind, number>>

/** 一轮灌入的分类计数。 */
export type IngestCounts = Record<IngestEventKind, number>

/** 空计数(所有 kind 归零)。 */
export function emptyIngestCounts(): IngestCounts {
  return { publish: 0, comment: 0, dm: 0, asset: 0, trend: 0, account_state: 0 }
}

/** 原始平台码 → DagePlatform 归一(未知回 'cross-platform')。 */
export function normalizeDagePlatform(raw: string): DagePlatform {
  const s = (raw || '').trim().toLowerCase()
  switch (s) {
    case 'dy':
    case 'douyin':
      return 'douyin'
    case 'xhs':
    case 'xiaohongshu':
      return 'xiaohongshu'
    case 'bili':
    case 'bilibili':
      return 'bilibili'
    case 'ks':
    case 'kuaishou':
      return 'kuaishou'
    case 'wb':
    case 'weibo':
      return 'weibo'
    case 'wechat':
    case 'weixin':
    case 'wx':
      return 'wechat'
    default:
      return 'cross-platform'
  }
}

/** 灌入调度器配置。 */
export interface IngestSchedulerConfig {
  /** 轮询间隔 ms(下限 5000)。 */
  intervalMs: number
  /** 是否启用 demo 图兜底(默认 false;真实数据为空时不静默回退)。 */
  useDemoGraph: boolean
}

/** 调度器默认值。 */
export const DEFAULT_INGEST_SCHEDULER_CONFIG: IngestSchedulerConfig = {
  intervalMs: 60_000,
  useDemoGraph: false,
}

/** 轮询间隔下限(防误配成 1ms 打满 CPU / CozoDB 写锁)。 */
export const MIN_INGEST_INTERVAL_MS = 5_000

/** KV 命名空间(游标 / 配置共用同一 ns,便于整体重置)。 */
export const INGEST_KV_NS = 'dage:ingest'
/** 游标 KV key。 */
export const INGEST_CURSOR_KEY = 'cursor'
