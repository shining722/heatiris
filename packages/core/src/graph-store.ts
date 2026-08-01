/**
 * dc-agent/storage/graph-store.ts —— DcGraphStore 接口定义(CozoDB 图存储)。
 *
 * 驱动 BinTree(期权二叉树 backward induction + 双向 Dijkstra 水漫会合 + CRR 前向展开)
 * 的持久化与查询层。底层为 CozoDB(RocksDB 引擎),验证见 scripts/cozo-spike.mjs。
 *
 * 数据模型:
 *   - 节点属性袋(props)以 base64-encoded JSON 存储在 String 列(spike 已验证 round-trip)。
 *   - 前向根 = 资源快照(向右发散);后向根 = KPI 目标(向左发散);中间会合面(meetingFace)。
 *   - 节点 schema: state{accounts,inventory,slot,riskBudget} / action / p / cost{time,credits,labor,riskDraw}
 *                   / reward{exposure,leads,deals} / gamma / V / ROI / meetKey / earlyStop
 *
 * 存储隔离:
 *   - 独立 RocksDB 目录(<homeDir>/graph.cozo),与 sessions.sqlite / cao.sqlite 物理隔离。
 *   - DcSessionStore = 单父消息树(会话历史);DcGraphStore = 多父规划图(BinTree)。
 *
 * 设计约定:
 *   - 所有方法 async(CozoDB JS binding 的 db.run() 返回 Promise)。
 *   - props 编解码(base64 JSON)封装在 store 内部;调用方只操作原生对象。
 *   - 大批量写入走 bulkInsert(单 :put 事务)。
 *   - 递归 Datalog 查询(fixpoint)承载后向归纳与前向展开。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import type {
  DenseDataNodeProps,
  DenseCapabilityNodeProps,
  DensePlanNodeProps,
  SyncLevel,
} from '@heatiris/schema'

// CozoDb 类型(cozo-node 的运行时 binding;dynamic import 获取实例)
type CozoDbInstance = {
  run(query: string, params?: Record<string, unknown>): Promise<{ headers: string[]; rows: any[][] }>
  close?(): void
}

// ─────────────────────────────────── 节点/边 类型 ───────────────────────────────────

/** BinTree 节点的资源状态快照。 */
export interface GraphNodeState {
  /** 关联的运营账号 ID 列表。 */
  accounts: string[]
  /** 当前可用内容库存(待发布数、素材数等)。 */
  inventory: Record<string, number>
  /** 时间槽位标识(如 cron 调度周期、日期区间)。 */
  slot: string
  /** 风险预算余量(0-1 浮点;越接近 0 可用风险越小)。 */
  riskBudget: number
}

/** 节点的成本维度。 */
export interface GraphNodeCost {
  /** 耗时(小时)。 */
  time: number
  /** 消耗积分。 */
  credits: number
  /** 人力工时。 */
  labor: number
  /** 风险支出(0-1;从 riskBudget 中扣减的量)。 */
  riskDraw: number
}

/** 节点的回报维度。 */
export interface GraphNodeReward {
  /** 曝光量(预估/实际)。 */
  exposure: number
  /** 获得的潜客线索数。 */
  leads: number
  /** 成交/转化数。 */
  deals: number
}

/** BinTree 节点在图中的方向角色。 */
export type GraphNodeDirection =
  | 'forward'   // 前向根(资源快照)发散的节点
  | 'backward'  // 后向根(KPI 目标)发散的节点
  | 'meeting'   // 会合面节点(前后向收敛交汇)

/**
 * GraphNode — BinTree 的核心节点定义。
 *
 * 对应 CozoDB stored-relation:
 *   :create graph_nodes { id: String => direction: String, action: String, p: Float, gamma: Float, v: Float, roi: Float, meet_key: String, early_stop: Int, props: String }
 *
 * props 列存储 base64(JSON.stringify({ state, cost, reward, ...extra })),
 * 外层瘦列(id/direction/p/gamma/v/roi/meet_key/early_stop)供 Datalog 直接引用而无需解码。
 */
/**
 * 图节点业务类别(存于 extraProps.nodeKind;id 前缀与之对齐)。
 * file/folder = 工作区文件入图;person/asset = 人员/物品标的(预留,本轮不灌入)。
 */
export type GraphNodeKind =
  | 'plan'
  | 'cap'
  | 'data'
  | 'file'
  | 'folder'
  | 'person' // 预留:人员节点
  | 'asset'  // 预留:物品/资产标的
  | 'other'

export interface GraphNode {
  /** 全局唯一节点 ID(建议 nanoid 或 uuidv7)。 */
  id: string
  /** 节点在 BinTree 中的方向角色。 */
  direction: GraphNodeDirection
  /** 人类可读的动作标签(如 "发布抖音视频"、"提升曝光 30%")。 */
  action: string
  /** 转移概率(0-1);根节点为 1。 */
  p: number
  /** 资源/状态快照。 */
  state: GraphNodeState
  /** 成本维度。 */
  cost: GraphNodeCost
  /** 回报维度。 */
  reward: GraphNodeReward
  /** 折扣因子(0-1);用于后向归纳衰减。 */
  gamma: number
  /** 计算后的价值函数(backward induction 产出;初始为 0)。 */
  v: number
  /** 投入产出比(v / totalCost;辅助排序)。 */
  roi: number
  /** 会合键(前后向同 meetKey 的节点可配对收敛;空串表示非会合节点)。 */
  meetKey: string
  /** 是否为早停节点(1=是;到此分支不再展开)。 */
  earlyStop: boolean
  /** 创建时间 epoch ms。 */
  createdAt: number
  /** 最近更新时间 epoch ms。 */
  updatedAt: number
  /** HeatIris sync layer for this node (also mirrored into props.layer). */
  layer?: SyncLevel
  /** Alias of layer when carrying explicit sync policy on the node. */
  syncLayer?: SyncLevel
  /** 额外稠密属性(DensePlanNodeProps/DenseCapabilityNodeProps 等字段),合并到 props base64 列并供 extractThinColumns 提取瘦列。 */
  extraProps?: Record<string, unknown>
}

// ─────────────────────────────────── 边/关系类型 ───────────────────────────────────

/** 图中边的类型(节点间关系语义)。 */
export type GraphEdgeType =
  | 'expands_to'     // 前向展开:父 → 子(资源快照向右发散)
  | 'requires'       // 后向依赖:目标 ← 前置条件(KPI 向左发散)
  | 'meets'          // 会合边:前向节点 ↔ 后向节点 meetKey 配对
  | 'sequence'       // 时序约束:必须在前序节点完成后才可执行
  | 'alternative'    // 互斥分支:同层候选动作(选一)
  | 'implements'     // 计划节点 → 能力节点(该计划由此能力实现)
  | 'triggers'       // 数据节点 → 能力节点(该数据由此能力产生)
  | 'validates'      // 数据节点 → 计划节点(该数据验证此计划进展)
  | 'correlates'     // 相关性边:数据节点之间的统计相关性
  | 'morphs_to'      // 动态转化:数据节点满足条件时转化为能力节点
  | 'contains'       // 包含:文件夹 → 子文件/子文件夹(工作区文件入图)

/**
 * GraphEdge — 有向边定义。
 *
 * 对应 CozoDB stored-relation:
 *   :create graph_edges { from_id: String, to_id: String, edge_type: String => weight: Float, props: String }
 *
 * 复合主键 (from_id, to_id, edge_type) 允许同对节点存在多种关系。
 */
export interface GraphEdge {
  /** 起始节点 ID。 */
  fromId: string
  /** 目标节点 ID。 */
  toId: string
  /** 边类型。 */
  type: GraphEdgeType
  /** 边权重(默认 1.0;用于路径搜索的代价/概率加权)。 */
  weight: number
  /** HeatIris sync layer for this edge (also mirrored into props.layer / syncLayer). */
  layer?: SyncLevel
  /** Alias of layer when carrying explicit sync policy on the edge. */
  syncLayer?: SyncLevel
  /** 可选附加属性(转为 base64 JSON 存储)。 */
  props?: Record<string, unknown>
}

// ─────────────────────────────────── 查询结果类型 ───────────────────────────────────

/** 子图片段(getSubgraph / runForwardExpansion 的返回)。 */
export interface Subgraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

/** 后向归纳计算结果(单节点)。 */
export interface InductionResult {
  nodeId: string
  /** 计算得到的价值(discount 衰减后向叶子方向累积)。 */
  computedV: number
  /** 归纳路径深度(从叶到该节点的跳数)。 */
  depth: number
}

/** 会合面查询结果。 */
export interface MeetingFaceResult {
  /** 前向侧收敛到的节点。 */
  forwardNode: GraphNode
  /** 后向侧收敛到的节点。 */
  backwardNode: GraphNode
  /** 配对的 meetKey。 */
  meetKey: string
  /** 会合路径的综合得分(前向 V + 后向 V)。 */
  combinedScore: number
}

// ─────────────────────────────────── DcGraphStore 接口 ───────────────────────────────────

/**
 * DcGraphStore — BinTree 规划图的 CozoDB 持久化存储。
 *
 * 生命周期:应用启动时 open(),退出时 close()。
 * 与 DcSessionStore(单父消息树)物理隔离;本 store 承载多父 DAG(BinTree 规划图)。
 *
 * CozoDB 引擎:RocksDB(持久化,spike 验证通过)。
 * 查询语言:CozoScript(Datalog 超集,支持递归 fixpoint、聚合、stored-relation CRUD)。
 */
export class DcGraphStore {
  private db: CozoDbInstance | null = null

  // ── 生命周期 ──────────────────────────────────────────────────────

  /**
   * 打开(或创建)图数据库。
   *
   * 内部执行:
   *   - new CozoDb('rocksdb', dbPath)
   *   - 幂等建表(:create if not exists graph_nodes / graph_edges)
   *
   * @param dbPath RocksDB 目录路径(建议 <homeDir>/graph.cozo)
   */
  async open(dbPath: string): Promise<void> {
    const { CozoDb } = await import('cozo-node')
    this.db = new CozoDb('rocksdb', dbPath) as CozoDbInstance

    // 幂等建表 — CozoDB :create 在表已存在时会抛错,需 try/catch 吞掉
    // 若表已存在则尝试 :replace 升级 schema(CozoDB :replace 保留数据、追加新列)
    const createNodes = `
      :create graph_nodes {
        id: String =>
        direction: String,
        action: String,
        p: Float,
        gamma: Float,
        v: Float,
        roi: Float,
        meet_key: String,
        early_stop: Int,
        props: String,
        created_at: Int,
        updated_at: Int,
        platform: String default "",
        account_id: String default "",
        option_value: Float default 0.0,
        sharpe_ratio: Float default 0.0,
        volatility: Float default 0.0,
        plan_power: Float default 0.0,
        k_factor: Float default 0.0,
        freshness: Float default 1.0,
        schema_version: Int default 1
      }
    `
    const replaceNodes = `
      :replace graph_nodes {
        id: String =>
        direction: String,
        action: String,
        p: Float,
        gamma: Float,
        v: Float,
        roi: Float,
        meet_key: String,
        early_stop: Int,
        props: String,
        created_at: Int,
        updated_at: Int,
        platform: String default "",
        account_id: String default "",
        option_value: Float default 0.0,
        sharpe_ratio: Float default 0.0,
        volatility: Float default 0.0,
        plan_power: Float default 0.0,
        k_factor: Float default 0.0,
        freshness: Float default 1.0,
        schema_version: Int default 1
      }
    `
    const createEdges = `
      :create graph_edges {
        from_id: String,
        to_id: String,
        edge_type: String =>
        weight: Float,
        props: String,
        throttle_ms: Int default 0,
        debounce_ms: Int default 0
      }
    `
    const replaceEdges = `
      :replace graph_edges {
        from_id: String,
        to_id: String,
        edge_type: String =>
        weight: Float,
        props: String,
        throttle_ms: Int default 0,
        debounce_ms: Int default 0
      }
    `
    try { await this.db.run(createNodes) } catch {
      // 表已存在,尝试 :replace 升级 schema(追加新列,保留已有数据)
      try { await this.db.run(replaceNodes) } catch { /* schema 已为最新,忽略 */ }
    }
    try { await this.db.run(createEdges) } catch {
      try { await this.db.run(replaceEdges) } catch { /* schema 已为最新,忽略 */ }
    }

    // 创建瘦列索引(幂等:已存在则忽略)
    const indexes = [
      '::index create graph_nodes:platform_idx { platform }',
      '::index create graph_nodes:option_idx { option_value }',
      '::index create graph_nodes:roi_idx { roi }',
      '::index create graph_nodes:freshness_idx { freshness }',
      '::index create graph_nodes:schema_ver_idx { schema_version }',
      '::index create graph_edges:from_idx { from_id }',
      '::index create graph_edges:to_idx { to_id }',
    ]
    for (const idx of indexes) {
      try { await this.db.run(idx) } catch { /* 索引已存在,忽略 */ }
    }
  }

  /**
   * 关闭数据库连接,释放 RocksDB 锁。
   * 应用退出(before-quit)时调用。
   */
  async close(): Promise<void> {
    if (this.db && typeof this.db.close === 'function') {
      this.db.close()
    }
    this.db = null
  }

  // ── 节点 CRUD ─────────────────────────────────────────────────────

  /**
   * 插入或更新节点(upsert 语义)。
   *
   * Datalog 策略:
   *   ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props] <- [[$values]]
   *   :put graph_nodes { id => direction, action, p, gamma, v, roi, meet_key, early_stop, props }
   *
   * props 列 = base64(JSON.stringify({ state, cost, reward }))。
   * 瘦列(p/gamma/v/roi/meet_key/early_stop)同步写入,供 Datalog 递归查询直接引用而无需解码。
   */
  async upsertNode(node: GraphNode): Promise<void> {
    const db = this.ensureDb()
    const propsObj = { state: node.state, cost: node.cost, reward: node.reward, ...node.extraProps } as Record<string, any>
    const propsB64 = encodeProps(propsObj)
    const now = Date.now()
    const createdAt = node.createdAt || now
    const updatedAt = now

    // 从 props 中提取瘦列值
    const thin = this.extractThinColumns(propsObj)

    const query = `
      ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at,
        platform, account_id, option_value, sharpe_ratio, volatility, plan_power, k_factor, freshness, schema_version] <- [[
        "${esc(node.id)}",
        "${esc(node.direction)}",
        "${esc(node.action)}",
        ${node.p},
        ${node.gamma},
        ${node.v},
        ${node.roi},
        "${esc(node.meetKey)}",
        ${node.earlyStop ? 1 : 0},
        "${propsB64}",
        ${createdAt},
        ${updatedAt},
        "${esc(thin.platform)}",
        "${esc(thin.account_id)}",
        ${thin.option_value},
        ${thin.sharpe_ratio},
        ${thin.volatility},
        ${thin.plan_power},
        ${thin.k_factor},
        ${thin.freshness},
        ${thin.schema_version}
      ]]
      :put graph_nodes {
        id =>
        direction,
        action,
        p,
        gamma,
        v,
        roi,
        meet_key,
        early_stop,
        props,
        created_at,
        updated_at,
        platform,
        account_id,
        option_value,
        sharpe_ratio,
        volatility,
        plan_power,
        k_factor,
        freshness,
        schema_version
      }
    `
    await db.run(query)
  }

  /**
   * 按 ID 读取单节点(含 props 解码)。
   *
   * Datalog 策略:
   *   ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props] :=
   *     *graph_nodes[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props], id == $targetId
   *
   * @returns 节点对象;不存在返回 null。
   */
  async getNode(id: string): Promise<GraphNode | null> {
    const db = this.ensureDb()
    try {
      const result = await db.run(`
        ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at] :=
          *graph_nodes[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at, _, _, _, _, _, _, _, _, _],
          id == "${esc(id)}"
      `)
      if (!result.rows.length) return null
      return rowToNode(result.rows[0])
    } catch {
      return null
    }
  }

  /**
   * 删除节点及其所有关联边。
   *
   * Datalog 策略(两步事务):
   *   :rm graph_edges { from_id, to_id, edge_type } where from_id == $id or to_id == $id
   *   :rm graph_nodes { id } where id == $id
   */
  async removeNode(id: string): Promise<void> {
    const db = this.ensureDb()
    // 先删关联边(出边)
    try {
      await db.run(`
        ?[from_id, to_id, edge_type] :=
          *graph_edges[from_id, to_id, edge_type, _, _, _, _],
          from_id == "${esc(id)}"
        :rm graph_edges { from_id, to_id, edge_type }
      `)
    } catch { /* 无出边,忽略 */ }
    // 删关联边(入边)
    try {
      await db.run(`
        ?[from_id, to_id, edge_type] :=
          *graph_edges[from_id, to_id, edge_type, _, _, _, _],
          to_id == "${esc(id)}"
        :rm graph_edges { from_id, to_id, edge_type }
      `)
    } catch { /* 无入边,忽略 */ }
    // 删节点
    try {
      await db.run(`
        ?[id] <- [["${esc(id)}"]]
        :rm graph_nodes { id }
      `)
    } catch { /* 节点不存在,忽略 */ }
  }

  // ── 边 CRUD ───────────────────────────────────────────────────────

  /**
   * 插入或更新边(复合主键 from_id + to_id + edge_type)。
   *
   * Datalog 策略:
   *   ?[from_id, to_id, edge_type, weight, props] <- [[$values]]
   *   :put graph_edges { from_id, to_id, edge_type => weight, props }
   */
  async upsertEdge(edge: GraphEdge): Promise<void> {
    const db = this.ensureDb()
    const propsB64 = edge.props ? encodeProps(edge.props) : ''

    // 从 props 中提取瘦列值(throttle/debounce 用于 triggers 边防事件风暴)
    const throttleMs = (edge.props?.throttle_ms as number) || (edge.props?.throttleMs as number) || 0
    const debounceMs = (edge.props?.debounce_ms as number) || (edge.props?.debounceMs as number) || 0

    const query = `
      ?[from_id, to_id, edge_type, weight, props, throttle_ms, debounce_ms] <- [[
        "${esc(edge.fromId)}",
        "${esc(edge.toId)}",
        "${esc(edge.type)}",
        ${edge.weight},
        "${propsB64}",
        ${throttleMs},
        ${debounceMs}
      ]]
      :put graph_edges { from_id, to_id, edge_type => weight, props, throttle_ms, debounce_ms }
    `
    await db.run(query)
  }

  /**
   * 删除指定边。
   */
  async removeEdge(fromId: string, toId: string, type: GraphEdgeType): Promise<void> {
    const db = this.ensureDb()
    try {
      await db.run(`
        ?[from_id, to_id, edge_type] <- [["${esc(fromId)}", "${esc(toId)}", "${esc(type)}"]]
        :rm graph_edges { from_id, to_id, edge_type }
      `)
    } catch { /* 边不存在,忽略 */ }
  }

  // ── 图遍历 ────────────────────────────────────────────────────────

  /**
   * 获取节点的所有子节点(出边目标)。
   *
   * Datalog 策略:
   *   ?[child_id, edge_type, weight] :=
   *     *graph_edges[from_id, child_id, edge_type, weight, _], from_id == $nodeId
   *
   * @returns 子节点列表(含完整 GraphNode + 连接边信息)。
   */
  async getChildren(nodeId: string): Promise<Array<{ node: GraphNode; edge: GraphEdge }>> {
    const db = this.ensureDb()
    try {
      // 先获取出边
      const edgeResult = await db.run(`
        ?[from_id, to_id, edge_type, weight, edge_props] :=
          *graph_edges[from_id, to_id, edge_type, weight, edge_props, _, _],
          from_id == "${esc(nodeId)}"
      `)
      if (!edgeResult.rows.length) return []

      // 获取子节点
      const childIds = edgeResult.rows.map(r => `"${esc(r[1])}"`)
      const nodeResult = await db.run(`
        ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at] :=
          *graph_nodes[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at, _, _, _, _, _, _, _, _, _],
          id in [${childIds.join(', ')}]
      `)

      const nodeMap = new Map<string, GraphNode>()
      for (const row of nodeResult.rows) {
        const node = rowToNode(row)
        nodeMap.set(node.id, node)
      }

      const results: Array<{ node: GraphNode; edge: GraphEdge }> = []
      for (const edgeRow of edgeResult.rows) {
        const childNode = nodeMap.get(edgeRow[1])
        if (!childNode) continue
        results.push({
          node: childNode,
          edge: rowToEdge(edgeRow),
        })
      }
      return results
    } catch {
      return []
    }
  }

  /**
   * 获取节点的所有父节点(入边来源)。
   *
   * Datalog 策略:
   *   ?[parent_id, edge_type, weight] :=
   *     *graph_edges[parent_id, to_id, edge_type, weight, _], to_id == $nodeId
   */
  async getParents(nodeId: string): Promise<Array<{ node: GraphNode; edge: GraphEdge }>> {
    const db = this.ensureDb()
    try {
      const edgeResult = await db.run(`
        ?[from_id, to_id, edge_type, weight, edge_props] :=
          *graph_edges[from_id, to_id, edge_type, weight, edge_props, _, _],
          to_id == "${esc(nodeId)}"
      `)
      if (!edgeResult.rows.length) return []

      const parentIds = edgeResult.rows.map(r => `"${esc(r[0])}"`)
      const nodeResult = await db.run(`
        ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at] :=
          *graph_nodes[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at, _, _, _, _, _, _, _, _, _],
          id in [${parentIds.join(', ')}]
      `)

      const nodeMap = new Map<string, GraphNode>()
      for (const row of nodeResult.rows) {
        const node = rowToNode(row)
        nodeMap.set(node.id, node)
      }

      const results: Array<{ node: GraphNode; edge: GraphEdge }> = []
      for (const edgeRow of edgeResult.rows) {
        const parentNode = nodeMap.get(edgeRow[0])
        if (!parentNode) continue
        results.push({
          node: parentNode,
          edge: rowToEdge(edgeRow),
        })
      }
      return results
    } catch {
      return []
    }
  }

  // ── 核心算法查询 ──────────────────────────────────────────────────

  /**
   * 后向归纳:从叶节点向根方向逐层计算 V 值。
   *
   * 算法:V(parent) = max(V(children)) * discount (CRR 二叉树定价模型简化)。
   * 计算完毕后自动持久化各节点的 v 列。
   *
   * Datalog 策略(递归 fixpoint,spike 已验证):
   *   leaf_v[id, v] := *graph_nodes[id, ..., v, ...], v > 0.0, <id in leafNodeIds>
   *   child_of[child, parent] := *graph_edges[parent, child, 'expands_to', _, _]
   *   child_v[parent, cv] := child_of[child, parent], computed_v[child, cv]
   *   computed_v[id, v] := leaf_v[id, v]
   *   computed_v[parent, max(cv) * $discount] := child_v[parent, cv]
   *   ?[id, computed_value] := computed_v[id, computed_value]
   *
   * @param leafNodeIds 叶节点 ID 列表(其 v 值作为归纳基准)。
   * @param discount 折扣因子(0-1),每层衰减一次。
   * @returns 所有被更新节点的归纳结果。
   */
  async runBackwardInduction(
    leafNodeIds: string[],
    discount: number,
  ): Promise<InductionResult[]> {
    const db = this.ensureDb()
    if (!leafNodeIds.length) return []

    try {
      // 构造叶节点 ID 过滤条件
      const leafIdList = leafNodeIds.map(id => `"${esc(id)}"`).join(', ')

      const query = `
        leaf_v[id, v] :=
          *graph_nodes[id, _, _, _, _, v, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _],
          v > 0.0,
          id in [${leafIdList}]

        child_of[child, parent] :=
          *graph_edges[parent, child, "expands_to", _, _, _, _]

        child_v[parent, cv] :=
          child_of[child, parent], computed_v[child, cv]

        computed_v[id, v] := leaf_v[id, v]
        computed_v[parent, max(cv) * ${discount}] := child_v[parent, cv]

        ?[id, computed_value] := computed_v[id, computed_value]
      `

      const result = await db.run(query)
      const inductionResults: InductionResult[] = []

      // 计算深度并持久化 V 值
      for (const row of result.rows) {
        const nodeId = row[0] as string
        const computedV = row[1] as number

        inductionResults.push({
          nodeId,
          computedV,
          depth: 0, // 深度在后面计算
        })

        // 持久化:更新节点的 v 值(只更新非叶节点,叶节点已有值)
        if (!leafNodeIds.includes(nodeId)) {
          try {
            await db.run(`
              ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at,
                platform, account_id, option_value, sharpe_ratio, volatility, plan_power, k_factor, freshness, schema_version] :=
                *graph_nodes[id, direction, action, p, gamma, _, roi, meet_key, early_stop, props, created_at, _,
                  platform, account_id, option_value, sharpe_ratio, volatility, plan_power, k_factor, freshness, schema_version],
                id == "${esc(nodeId)}",
                v = ${computedV},
                updated_at = ${Date.now()}
              :put graph_nodes {
                id => direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at,
                platform, account_id, option_value, sharpe_ratio, volatility, plan_power, k_factor, freshness, schema_version
              }
            `)
          } catch { /* 更新失败不影响返回 */ }
        }
      }

      // 计算各节点到叶子的深度(通过递归边关系)
      try {
        const depthQuery = `
          depth_of[id, 0] := id in [${leafIdList}]
          depth_of[parent, d + 1] :=
            *graph_edges[parent, child, "expands_to", _, _, _, _],
            depth_of[child, d]
          max_depth[id, max(d)] := depth_of[id, d]
          ?[id, depth] := max_depth[id, depth]
        `
        const depthResult = await db.run(depthQuery)
        const depthMap = new Map<string, number>()
        for (const row of depthResult.rows) {
          depthMap.set(row[0] as string, row[1] as number)
        }
        for (const r of inductionResults) {
          r.depth = depthMap.get(r.nodeId) ?? 0
        }
      } catch { /* 深度计算失败不影响主结果 */ }

      return inductionResults
    } catch {
      return []
    }
  }

  /**
   * 前向展开:从根节点向外 BFS/DFS 展开到指定深度,返回子图。
   *
   * Datalog 策略(有界递归):
   *   reachable[id, 0] := id == $rootId
   *   reachable[child, d + 1] := reachable[parent, d], d < $depth,
   *     *graph_edges[parent, child, _, _, _]
   *   ?[id, direction, action, ...] := reachable[id, _], *graph_nodes[id, ...]
   *
   * @param rootId 展开起点节点 ID。
   * @param depth 最大展开深度(层数)。
   */
  async runForwardExpansion(rootId: string, depth: number): Promise<Subgraph> {
    const db = this.ensureDb()
    try {
      // 获取可达节点
      const nodeQuery = `
        reachable[id, 0] := id == "${esc(rootId)}"
        reachable[child, d + 1] :=
          reachable[parent, d], d < ${depth},
          *graph_edges[parent, child, _, _, _, _, _]

        ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at] :=
          reachable[id, _],
          *graph_nodes[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at, _, _, _, _, _, _, _, _, _]
      `
      const nodeResult = await db.run(nodeQuery)
      const nodes = nodeResult.rows.map(rowToNode)
      const nodeIds = new Set(nodes.map(n => n.id))

      // 获取这些节点之间的边
      const edgeQuery = `
        reachable[id, 0] := id == "${esc(rootId)}"
        reachable[child, d + 1] :=
          reachable[parent, d], d < ${depth},
          *graph_edges[parent, child, _, _, _, _, _]

        ?[from_id, to_id, edge_type, weight, props] :=
          reachable[from_id, _],
          reachable[to_id, _],
          *graph_edges[from_id, to_id, edge_type, weight, props, _, _]
      `
      const edgeResult = await db.run(edgeQuery)
      const edges = edgeResult.rows
        .map(rowToEdge)
        .filter(e => nodeIds.has(e.fromId) && nodeIds.has(e.toId))

      return { nodes, edges }
    } catch {
      return { nodes: [], edges: [] }
    }
  }

  /**
   * 会合面查询:找到前向树与后向树中 meetKey 匹配的节点对。
   *
   * 算法:双向 Dijkstra 水漫会合——从前向根向右 BFS,从后向根向左 BFS,
   * 找到 meetKey 相同的节点对作为收敛点,综合得分 = forwardV + backwardV。
   *
   * Datalog 策略:
   *   forward_reach[id, meet_key, v] :=
   *     *graph_nodes[id, 'forward', _, _, _, v, _, meet_key, _, _],
   *     <reachable from $forwardRootId via expands_to>
   *   backward_reach[id, meet_key, v] :=
   *     *graph_nodes[id, 'backward', _, _, _, v, _, meet_key, _, _],
   *     <reachable from $backwardRootId via requires>
   *   ?[fwd_id, bwd_id, meet_key, fwd_v + bwd_v] :=
   *     forward_reach[fwd_id, meet_key, fwd_v],
   *     backward_reach[bwd_id, meet_key, bwd_v],
   *     meet_key != ''
   *   :order -combined_score
   *
   * @param forwardRootId 前向树根节点(资源快照)。
   * @param backwardRootId 后向树根节点(KPI 目标)。
   * @returns 会合面节点对列表(按 combinedScore 降序)。
   */
  async queryMeetingFace(
    forwardRootId: string,
    backwardRootId: string,
  ): Promise<MeetingFaceResult[]> {
    const db = this.ensureDb()
    try {
      const query = `
        forward_reach[id, 0] := id == "${esc(forwardRootId)}"
        forward_reach[child, d + 1] :=
          forward_reach[parent, d], d < 20,
          *graph_edges[parent, child, "expands_to", _, _, _, _]

        backward_reach[id, 0] := id == "${esc(backwardRootId)}"
        backward_reach[child, d + 1] :=
          backward_reach[parent, d], d < 20,
          *graph_edges[parent, child, "requires", _, _, _, _]

        forward_node[id, meet_key, v] :=
          forward_reach[id, _],
          *graph_nodes[id, "forward", _, _, _, v, _, meet_key, _, _, _, _, _, _, _, _, _, _, _, _, _],
          meet_key != ""

        backward_node[id, meet_key, v] :=
          backward_reach[id, _],
          *graph_nodes[id, "backward", _, _, _, v, _, meet_key, _, _, _, _, _, _, _, _, _, _, _, _, _],
          meet_key != ""

        ?[fwd_id, bwd_id, meet_key, combined_score] :=
          forward_node[fwd_id, meet_key, fwd_v],
          backward_node[bwd_id, meet_key, bwd_v],
          combined_score = fwd_v + bwd_v

        :order -combined_score
      `
      const result = await db.run(query)
      const meetingResults: MeetingFaceResult[] = []

      for (const row of result.rows) {
        const fwdId = row[0] as string
        const bwdId = row[1] as string
        const meetKey = row[2] as string
        const combinedScore = row[3] as number

        const fwdNode = await this.getNode(fwdId)
        const bwdNode = await this.getNode(bwdId)
        if (!fwdNode || !bwdNode) continue

        meetingResults.push({
          forwardNode: fwdNode,
          backwardNode: bwdNode,
          meetKey,
          combinedScore,
        })
      }
      return meetingResults
    } catch {
      return []
    }
  }

  // ── 批量操作 ──────────────────────────────────────────────────────

  /**
   * 批量写入节点和边(单事务)。
   *
   * 适用于初始化 BinTree 骨架或从外部导入整棵规划树。
   * 内部将 nodes + edges 组装为单条 CozoScript(:put 两张表),保证原子性。
   *
   * Datalog 策略:
   *   ?[id, ...] <- [[$node1], [$node2], ...]
   *   :put graph_nodes { id => ... }
   *   ?[from_id, to_id, edge_type, weight, props] <- [[$edge1], [$edge2], ...]
   *   :put graph_edges { from_id, to_id, edge_type => weight, props }
   *
   * @param nodes 要写入的节点数组。
   * @param edges 要写入的边数组。
   */
  async bulkInsert(nodes: GraphNode[], edges: GraphEdge[]): Promise<void> {
    const db = this.ensureDb()
    const now = Date.now()

    // 批量写入节点
    if (nodes.length > 0) {
      const nodeRows = nodes.map(node => {
        // extraProps 必须并入:瘦列(platform/volatility/k_factor/freshness)由 extractThinColumns
        // 从 props 里提取,遗漏会让所有批量写入的数据节点瘦列恒为 0(见 issue 2607290215)。
        const layer = node.layer ?? node.syncLayer
        const propsObj = {
          state: node.state,
          cost: node.cost,
          reward: node.reward,
          ...node.extraProps,
          ...(layer ? { layer, syncLayer: node.syncLayer ?? layer } : {}),
        } as Record<string, any>
        const propsB64 = encodeProps(propsObj)
        const createdAt = node.createdAt || now
        const updatedAt = now
        const thin = this.extractThinColumns(propsObj)
        return `["${esc(node.id)}", "${esc(node.direction)}", "${esc(node.action)}", ${node.p}, ${node.gamma}, ${node.v}, ${node.roi}, "${esc(node.meetKey)}", ${node.earlyStop ? 1 : 0}, "${propsB64}", ${createdAt}, ${updatedAt}, "${esc(thin.platform)}", "${esc(thin.account_id)}", ${thin.option_value}, ${thin.sharpe_ratio}, ${thin.volatility}, ${thin.plan_power}, ${thin.k_factor}, ${thin.freshness}, ${thin.schema_version}]`
      })

      const nodeQuery = `
        ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at,
          platform, account_id, option_value, sharpe_ratio, volatility, plan_power, k_factor, freshness, schema_version] <- [
          ${nodeRows.join(',\n          ')}
        ]
        :put graph_nodes {
          id => direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at,
          platform, account_id, option_value, sharpe_ratio, volatility, plan_power, k_factor, freshness, schema_version
        }
      `
      await db.run(nodeQuery)
    }

    // 批量写入边
    if (edges.length > 0) {
      const edgeRows = edges.map(edge => {
        const layer = edge.layer ?? edge.syncLayer
        const mergedProps: Record<string, unknown> = {
          ...edge.props,
          ...(layer ? { layer, syncLayer: edge.syncLayer ?? layer } : {}),
        }
        const hasProps = Object.keys(mergedProps).length > 0
        const propsB64 = hasProps ? encodeProps(mergedProps) : ''
        const throttleMs = (mergedProps.throttle_ms as number) || (mergedProps.throttleMs as number) || 0
        const debounceMs = (mergedProps.debounce_ms as number) || (mergedProps.debounceMs as number) || 0
        return `["${esc(edge.fromId)}", "${esc(edge.toId)}", "${esc(edge.type)}", ${edge.weight}, "${propsB64}", ${throttleMs}, ${debounceMs}]`
      })

      const edgeQuery = `
        ?[from_id, to_id, edge_type, weight, props, throttle_ms, debounce_ms] <- [
          ${edgeRows.join(',\n          ')}
        ]
        :put graph_edges { from_id, to_id, edge_type => weight, props, throttle_ms, debounce_ms }
      `
      await db.run(edgeQuery)
    }
  }

  // ── 可视化 / 子图提取 ─────────────────────────────────────────────

  /**
   * 提取以 rootId 为起点、maxDepth 层内的完整子图(节点+边)。
   *
   * 用途:前端 BinTree 三维可视化(three.js)的数据源。
   * 与 runForwardExpansion 的区别:本方法不限方向(双向遍历所有边类型)。
   *
   * Datalog 策略(无向有界 BFS):
   *   reachable[id, 0] := id == $rootId
   *   reachable[next, d + 1] := reachable[cur, d], d < $maxDepth,
   *     (*graph_edges[cur, next, _, _, _] or *graph_edges[next, cur, _, _, _])
   *   ?[...] := reachable[id, _], *graph_nodes[id, ...]
   *
   * @param rootId 子图中心节点。
   * @param maxDepth 最大遍历深度(推荐 ≤ 8 以控制规模)。
   */
  async getSubgraph(rootId: string, maxDepth: number): Promise<Subgraph> {
    const db = this.ensureDb()
    try {
      // 无向 BFS:同时走出边和入边
      const nodeQuery = `
        reachable[id, 0] := id == "${esc(rootId)}"
        reachable[next, d + 1] :=
          reachable[cur, d], d < ${maxDepth},
          *graph_edges[cur, next, _, _, _, _, _]
        reachable[next, d + 1] :=
          reachable[cur, d], d < ${maxDepth},
          *graph_edges[next, cur, _, _, _, _, _]

        ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at] :=
          reachable[id, _],
          *graph_nodes[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at, _, _, _, _, _, _, _, _, _]
      `
      const nodeResult = await db.run(nodeQuery)
      const nodes = nodeResult.rows.map(rowToNode)
      const nodeIds = new Set(nodes.map(n => n.id))

      // 获取子图中节点之间的所有边
      const nodeIdList = nodes.map(n => `"${esc(n.id)}"`).join(', ')
      let edges: GraphEdge[] = []
      if (nodes.length > 0) {
        const edgeQuery = `
          ?[from_id, to_id, edge_type, weight, props] :=
            *graph_edges[from_id, to_id, edge_type, weight, props, _, _],
            from_id in [${nodeIdList}],
            to_id in [${nodeIdList}]
        `
        const edgeResult = await db.run(edgeQuery)
        edges = edgeResult.rows
          .map(rowToEdge)
          .filter(e => nodeIds.has(e.fromId) && nodeIds.has(e.toId))
      }

      return { nodes, edges }
    } catch {
      return { nodes: [], edges: [] }
    }
  }

  /**
   * 按 direction 过滤所有节点(用于分别获取前向树/后向树全量)。
   *
   * Datalog 策略:
   *   ?[id, ...] := *graph_nodes[id, direction, ...], direction == $dir
   */
  async getNodesByDirection(direction: GraphNodeDirection): Promise<GraphNode[]> {
    const db = this.ensureDb()
    try {
      const result = await db.run(`
        ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at] :=
          *graph_nodes[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at, _, _, _, _, _, _, _, _, _],
          direction == "${esc(direction)}"
      `)
      return result.rows.map(rowToNode)
    } catch {
      return []
    }
  }

  /**
   * Dump all graph nodes (viewer / serve `/api/graph`).
   */
  async listAllNodes(): Promise<GraphNode[]> {
    const db = this.ensureDb()
    try {
      const result = await db.run(`
        ?[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at] :=
          *graph_nodes[id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at, _, _, _, _, _, _, _, _, _]
      `)
      return result.rows.map(rowToNode)
    } catch {
      return []
    }
  }

  /**
   * Dump all graph edges (viewer / serve `/api/graph`).
   */
  async listAllEdges(): Promise<GraphEdge[]> {
    const db = this.ensureDb()
    try {
      const result = await db.run(`
        ?[from_id, to_id, edge_type, weight, props] :=
          *graph_edges[from_id, to_id, edge_type, weight, props, _, _]
      `)
      return result.rows.map(rowToEdge)
    } catch {
      return []
    }
  }

  /**
   * 统计图规模(节点数、边数、各方向节点分布)。
   * 用于驾驶舱面板健康指示。
   */
  async getStats(): Promise<GraphStats> {
    const db = this.ensureDb()
    try {
      const nodeCount = await db.run(
        '?[count(id)] := *graph_nodes[id, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _]',
      )
      const edgeCount = await db.run(
        '?[count(from_id)] := *graph_edges[from_id, _, _, _, _, _, _]',
      )
      const dirCounts = await db.run(`
        ?[direction, count(id)] :=
          *graph_nodes[id, direction, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _]
      `)

      const totalNodes = nodeCount.rows[0]?.[0] as number ?? 0
      const totalEdges = edgeCount.rows[0]?.[0] as number ?? 0

      let forwardNodes = 0
      let backwardNodes = 0
      let meetingNodes = 0
      for (const row of dirCounts.rows) {
        switch (row[0]) {
          case 'forward': forwardNodes = row[1] as number; break
          case 'backward': backwardNodes = row[1] as number; break
          case 'meeting': meetingNodes = row[1] as number; break
        }
      }

      return { totalNodes, totalEdges, forwardNodes, backwardNodes, meetingNodes }
    } catch {
      return { totalNodes: 0, totalEdges: 0, forwardNodes: 0, backwardNodes: 0, meetingNodes: 0 }
    }
  }

  // ── 内部工具 ──────────────────────────────────────────────────────

  /**
   * 从 props 中提取瘦列值,写入顶层字段供索引使用。
   * 向后兼容:v1 节点 props 可能不符合 v2 类型,所有访问均用 ?. 安全取值。
   *
   * 字段路径对齐 dage-schema-v2.ts:
   *   数据节点: props.financialInputs.volatilitySigma → volatility
   *             props.metrics.kFactor → k_factor
   *             props.platform → platform
   *             props.freshness → freshness
   *   能力节点: props.planPower.intrinsicROI → plan_power
   *             props.rewardMatrix.variance → volatility
   *             props.platform → platform
   *   方案节点: props.optionValuation.bopmTreeValue || blackScholesValue → option_value
   *             props.evaluation.sharpeRatio → sharpe_ratio
   */
  private extractThinColumns(
    props: Partial<DenseDataNodeProps> | Partial<DenseCapabilityNodeProps> | Partial<DensePlanNodeProps> | Record<string, any>,
  ): Record<string, any> {
    // 安全引用:v1 节点 props 结构可能缺失 v2 字段
    const p = props as Record<string, any> | undefined

    const result: Record<string, any> = {
      platform: p?.platform || p?.state?.platform || '',
      account_id: p?.accountId || p?.state?.accountId || '',
      option_value: 0,
      sharpe_ratio: 0,
      volatility: 0,
      plan_power: 0,
      k_factor: 0,
      freshness: p?.freshness ?? 1.0,
      schema_version: 2,
    }

    // 数据节点提取 (DenseDataNodeProps)
    if (p?.financialInputs) {
      result.volatility = p.financialInputs.volatilitySigma ?? 0
    }
    if (p?.metrics) {
      result.k_factor = p.metrics.kFactor ?? 0
    }

    // 能力节点提取 (DenseCapabilityNodeProps)
    if (p?.planPower) {
      result.plan_power = p.planPower.intrinsicROI ?? 0
    }
    if (p?.rewardMatrix) {
      result.volatility = p.rewardMatrix.variance ?? 0
    }

    // 方案节点提取 (DensePlanNodeProps)
    if (p?.optionValuation) {
      result.option_value = p.optionValuation.bopmTreeValue || p.optionValuation.blackScholesValue || 0
    }
    if (p?.evaluation) {
      result.sharpe_ratio = p.evaluation.sharpeRatio ?? 0
    }

    return result
  }

  private ensureDb(): CozoDbInstance {
    if (!this.db) throw new Error('DcGraphStore not opened. Call open() first.')
    return this.db
  }
}

// ─────────────────────────────────── 内部工具函数 ───────────────────────────────────

/** 转义字符串中的双引号(CozoDB 字符串字面量使用双引号包裹)。 */
function esc(s: string): string {
  // CozoDB 不支持反斜杠转义;双引号用两个双引号表示
  return s.replace(/"/g, '""')
}

/** 将对象编码为 base64 JSON(避免 CozoDB 字符串字面量转义问题)。 */
function encodeProps(obj: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(obj)).toString('base64')
}

/** 将 base64 JSON 解码为对象。 */
function decodeProps(b64: string): Record<string, unknown> {
  if (!b64) return {}
  try {
    return JSON.parse(Buffer.from(b64, 'base64').toString('utf-8'))
  } catch {
    return {}
  }
}

/** 将 CozoDB 查询行转为 GraphNode 对象。 */
function rowToNode(row: any[]): GraphNode {
  // 列顺序: id, direction, action, p, gamma, v, roi, meet_key, early_stop, props, created_at, updated_at
  const props = decodeProps(row[9] as string)
  // state/cost/reward 之外的键即写入时的 extraProps(v2 稠密属性)。
  // 同时平铺到节点顶层:beam-search scoreNode / detectMorphs 直接读 node.metrics / node.planPower。
  const { state: _s, cost: _c, reward: _r, ...extra } = props
  const hasExtra = Object.keys(extra).length > 0
  return {
    ...(hasExtra ? { ...extra, extraProps: extra } : {}),
    id: row[0] as string,
    direction: row[1] as GraphNodeDirection,
    action: row[2] as string,
    p: row[3] as number,
    gamma: row[4] as number,
    v: row[5] as number,
    roi: row[6] as number,
    meetKey: row[7] as string,
    earlyStop: (row[8] as number) === 1,
    state: (props.state as GraphNodeState | undefined) ?? { accounts: [], inventory: {}, slot: '', riskBudget: 1 },
    cost: (props.cost as GraphNodeCost | undefined) ?? { time: 0, credits: 0, labor: 0, riskDraw: 0 },
    reward: (props.reward as GraphNodeReward | undefined) ?? { exposure: 0, leads: 0, deals: 0 },
    createdAt: (row[10] as number) ?? Date.now(),
    updatedAt: (row[11] as number) ?? Date.now(),
  }
}

/** 将 CozoDB 查询行转为 GraphEdge 对象。 */
function rowToEdge(row: any[]): GraphEdge {
  // 列顺序: from_id, to_id, edge_type, weight, props
  const propsB64 = row[4] as string
  const props = propsB64 ? decodeProps(propsB64) : undefined
  return {
    fromId: row[0] as string,
    toId: row[1] as string,
    type: row[2] as GraphEdgeType,
    weight: row[3] as number,
    ...(props && Object.keys(props).length > 0 ? { props } : {}),
  }
}

// ─────────────────────────────────── 辅助导出类型 ───────────────────────────────────

/** 图规模统计。 */
export interface GraphStats {
  totalNodes: number
  totalEdges: number
  forwardNodes: number
  backwardNodes: number
  meetingNodes: number
}

/**
 * 便捷类型别名:供 cockpit panel / renderer 消费。
 * renderer 不直接 import DcGraphStore 实例,通过 IPC 获取序列化结果。
 */
export type {
  GraphNode as BinTreeNode,
  GraphEdge as BinTreeEdge,
  GraphNodeState as BinTreeNodeState,
  GraphNodeCost as BinTreeNodeCost,
  GraphNodeReward as BinTreeNodeReward,
  Subgraph as BinTreeSubgraph,
  MeetingFaceResult as BinTreeMeetingFace,
  InductionResult as BinTreeInductionResult,
}
