/**
 * 图册实际资源证据 / 资源捆包复核清单 / 复测与批准流转的本地数据层。
 *
 * 两个运行面共用同一个 localStorage 键与同一份状态结构：
 *  - Vue 工作台的「资源捆包」页（src/views/AtlasReviewPanel.vue）
 *  - 现场路线图册独立页（frontend/desk.js，原生脚本）
 *
 * 关键约束：
 *  - ResponseEvidence 是按「实际响应」追加/去重的证据，HTTP 200 不等于资源正确；
 *  - RetestApplication 钉住一笔原始失败响应（originalEvidenceId），
 *    同一次复测可以跨多笔响应（responseEvidenceIds）；
 *  - ApprovalRecord 的批准范围指向另一笔真实 JavaScript 响应（approvedEvidenceId），
 *    绝不回写或覆盖原始失败证据。
 */

export const ATLAS_REVIEW_STORAGE_KEY = 'perf-profile-desk:atlas-review:v1'

export type EvidenceVerdict =
  | 'html-fallback-200'
  | 'mime-mismatch'
  | 'network-error'
  | 'verified-js'
  | 'unknown'

export type BodyKind = 'html-page' | 'js-module' | 'other'

export type EvidenceSource = 'atlas-click' | 'workbench-probe' | 'seed'

export interface ResponseEvidence {
  id: string
  /** 去重键：同一地址、同一状态、同一 MIME、同一响应体指纹视为同一笔实际响应 */
  dedupeKey: string
  atlasId: string
  /** 浏览器实际请求的原始 .js 地址，例如 /profile.js */
  url: string
  method: 'GET'
  /** 首次观测时间（展示用，YYYY-MM-DD HH:mm:ss） */
  requestedAt: string
  lastObservedAt?: string
  /** 同一笔响应被重复观测的次数（重复点击/重复探测不新增证据行） */
  occurrences: number
  status: number | null
  statusText: string
  contentType: string
  bodyKind: BodyKind
  bodyBytes: number
  bodySha256: string | null
  bodyPreview: string
  verdict: EvidenceVerdict
  /** 按实际证据判定：响应体是不是可执行的 JavaScript 模块 */
  isActualScript: boolean
  /** 是不是原发行的那一分片（指纹或内容签名一致） */
  isOriginalShard: boolean
  /** 判定理由（面向发布/复核人员的人话） */
  reason: string
  /** 浏览器原生模块加载抛出的错误（如严格 MIME 校验错误），作为旁证 */
  importError?: string
  source: EvidenceSource
  note?: string
}

export type RetestStatus = '已提交' | '待复核' | '已批准' | '已驳回' | '已失效' | '已重新开单'
export type RetestEligibility = 'active' | 'pending' | 'disqualified'

export interface ApprovalRecord {
  /** 捆包复核人身份（账号/姓名），重开后仍可辨认是谁批准 */
  approver: string
  approverRole: string
  /** 批准范围：明确指向那笔真实 JavaScript 响应证据 */
  approvedEvidenceId: string
  approvedAt: string
  /** 复核人是否确认实际恢复的就是原发行分片 */
  confirmedOriginalShard: boolean
  scope: string
  comment?: string
}

export interface ReviewHistoryItem {
  at: string
  action: string
  actor: string
  detail: string
}

export interface RetestApplication {
  id: string
  atlasId: string
  /** 关联资源捆包的登记编号，例如 BUND-0005 */
  bundleRef: string
  bundleName: string
  /** 原申请采用的仍是先前的失败响应 —— 该字段永久钉住原始失败证据 */
  originalEvidenceId: string
  submittedBy: string
  submittedAt: string
  /** 幂等键：同一笔原始失败记录重复提交只返回同一申请 */
  idempotencyKey: string
  status: RetestStatus
  eligibility: RetestEligibility
  /** 同一次复测跨的多个响应（原始失败响应 + 恢复后的 JavaScript 响应等） */
  responseEvidenceIds: string[]
  approval: ApprovalRecord | null
  /** 由失效旧申请「为真资源重新开单」时指向新申请 */
  supersededBy?: string
  history: ReviewHistoryItem[]
}

export interface AtlasMeta {
  id: string
  title: string
  subtitle: string
  pagePath: string
  /** 原 .js 分片地址（图册页相对解析为 /profile.js） */
  resourceUrl: string
  resourceLabel: string
  bundleRef: string
  bundleName: string
  /** 仓库中原始 profile.js 分片的 SHA-256（见 frontend/profile.js） */
  originalSha256: string
  /** 原发行分片的内容签名（不依赖哈希算法的语义比对） */
  originalSignatures: string[]
  publisher: string
  publisherRole: string
  reviewer: string
  reviewerRole: string
}

export interface AtlasReviewState {
  version: 1
  atlas: AtlasMeta
  evidence: ResponseEvidence[]
  retests: RetestApplication[]
  updatedAt: string
}

/** 与 frontend/desk.js 中保持一致的 localStorage 键。 */
export const ATLAS_META: AtlasMeta = {
  id: 'atlas-route-map',
  title: '现场路线图册',
  subtitle: '北岭步道 · 三段观察路线',
  pagePath: '/desk.html',
  resourceUrl: '/profile.js',
  resourceLabel: '沿线剖面分片 profile.js',
  bundleRef: 'BUND-0005',
  bundleName: 'route-atlas-profile',
  originalSha256: 'f0170950e172e6bb0a1f117192ed3bba5be772b48ed0bf1220bc71a964239a00',
  originalSignatures: ['北坡', '山脊', '东谷', 'renderProfile'],
  publisher: 'zhangsan',
  publisherRole: '发布人员',
  reviewer: 'wangwu',
  reviewerRole: '捆包复核人',
}

const ORIGINAL_HTML_PREVIEW =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>现场路线图册</title></head><body><nav><a href="/">返回工作台</a></nav><main><h1>现场路线图册</h1><p>北岭步道 · 三段观察路线</p><button id="open">查看沿线剖面</button>…'

const ORIGINAL_JS_PREVIEW =
  "const segments = [['北坡', 116, 238], ['山脊', 238, 351], ['东谷', 351, 127]];\nexport function renderProfile(container) {\n  const list = document.createElement('ol');\n  for (const [name, start, finish] of segments) { … }\n  container.replaceChildren(list);\n}"

const MIME_ERROR_TEXT =
  'Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html". Strict MIME type checking is enforced for module scripts per HTML spec.'

function nowDisplay(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

/** 首次打开时播种的完整业务现场：旧失败证据、恢复后的 JS 证据、已提交并已批准的复测。 */
export function createSeedState(): AtlasReviewState {
  const failureEvidence: ResponseEvidence = {
    id: 'EV-0001',
    dedupeKey: '/profile.js|200|text/html; charset=utf-8|606e56e015312e700dc059be940885c66366f9bc5b55228a17fc9d9029fdbe8b',
    atlasId: ATLAS_META.id,
    url: ATLAS_META.resourceUrl,
    method: 'GET',
    requestedAt: '2026-12-08 21:14:03',
    lastObservedAt: '2026-12-08 21:14:03',
    occurrences: 1,
    status: 200,
    statusText: 'OK',
    contentType: 'text/html; charset=utf-8',
    bodyKind: 'html-page',
    bodyBytes: 459,
    bodySha256: '606e56e015312e700dc059be940885c66366f9bc5b55228a17fc9d9029fdbe8b',
    bodyPreview: ORIGINAL_HTML_PREVIEW,
    verdict: 'html-fallback-200',
    isActualScript: false,
    isOriginalShard: false,
    reason: 'HTTP 200 但 Content-Type 为 text/html，响应体是整页《现场路线图册》HTML（生产预览的 SPA 兜底），不是 profile.js 模块；浏览器严格 MIME 校验拒绝执行，点「查看沿线剖面」无法展开。',
    importError: MIME_ERROR_TEXT,
    source: 'seed',
    note: '旧图册失败记录所依据的那次实际响应；该证据永久保持失败判定。',
  }

  const restoredJsEvidence: ResponseEvidence = {
    id: 'EV-0002',
    dedupeKey: '/profile.js|200|text/javascript; charset=utf-8|f0170950e172e6bb0a1f117192ed3bba5be772b48ed0bf1220bc71a964239a00',
    atlasId: ATLAS_META.id,
    url: ATLAS_META.resourceUrl,
    method: 'GET',
    requestedAt: '2026-12-09 09:05:41',
    lastObservedAt: '2026-12-09 09:05:41',
    occurrences: 1,
    status: 200,
    statusText: 'OK',
    contentType: 'text/javascript; charset=utf-8',
    bodyKind: 'js-module',
    bodyBytes: 394,
    bodySha256: ATLAS_META.originalSha256,
    bodyPreview: ORIGINAL_JS_PREVIEW,
    verdict: 'verified-js',
    isActualScript: true,
    isOriginalShard: true,
    reason: 'HTTP 200 且 Content-Type 为 JavaScript MIME，响应体为导出 renderProfile 的 ES 模块，包含北坡/山脊/东谷三段原发行数据；指纹与仓库原 profile.js 一致。',
    source: 'seed',
    note: '新发布恢复缺失文件后，重新打开图册点击采集到的真实 JavaScript 响应。',
  }

  const retest: RetestApplication = {
    id: 'RT-0001',
    atlasId: ATLAS_META.id,
    bundleRef: ATLAS_META.bundleRef,
    bundleName: ATLAS_META.bundleName,
    originalEvidenceId: 'EV-0001',
    submittedBy: ATLAS_META.publisher,
    submittedAt: '2026-12-08 21:20:15',
    idempotencyKey: 'retest:EV-0001',
    status: '已批准',
    eligibility: 'active',
    responseEvidenceIds: ['EV-0001', 'EV-0002'],
    approval: {
      approver: ATLAS_META.reviewer,
      approverRole: ATLAS_META.reviewerRole,
      approvedEvidenceId: 'EV-0002',
      approvedAt: '2026-12-09 09:32:08',
      confirmedOriginalShard: true,
      scope: '批准以 EV-0002 这笔 JavaScript 响应（实际恢复的原发行 profile.js 分片）作为 RT-0001 复测依据；批准范围仅及于 EV-0002，不改变 EV-0001 的失败记录。',
      comment: '已核对恢复文件与原发行分片内容一致，同意用这笔 JavaScript 响应完成复测。',
    },
    history: [
      { at: '2026-12-08 21:20:15', action: '提交复测', actor: 'zhangsan（发布人员）', detail: '从旧失败记录 EV-0001（200 HTML / MIME 错误）提交复测，幂等键 retest:EV-0001。' },
      { at: '2026-12-09 09:05:41', action: '恢复响应入卷', actor: 'system（新发布）', detail: '缺失分片恢复后采集到真实 JavaScript 响应 EV-0002，并入同一次复测的响应跨度。' },
      { at: '2026-12-09 09:32:08', action: '批准复测', actor: 'wangwu（捆包复核人）', detail: '确认实际恢复的是原发行分片，批准用 EV-0002 这笔 JavaScript 响应做复测；原申请依据仍为 EV-0001。' },
    ],
  }

  return {
    version: 1,
    atlas: { ...ATLAS_META, originalSignatures: [...ATLAS_META.originalSignatures] },
    evidence: [failureEvidence, restoredJsEvidence],
    retests: [retest],
    updatedAt: '2026-12-09 09:32:08',
  }
}

let cache: AtlasReviewState | null = null

function cloneSeed(): AtlasReviewState {
  return JSON.parse(JSON.stringify(createSeedState())) as AtlasReviewState
}

function isValidState(raw: unknown): raw is AtlasReviewState {
  if (!raw || typeof raw !== 'object') return false
  const state = raw as Partial<AtlasReviewState>
  return Array.isArray(state.evidence) && Array.isArray(state.retests) && !!state.atlas
}

/** 读取复核状态；首次访问播种完整业务现场。 */
export function loadReviewState(): AtlasReviewState {
  if (cache) return cache
  const seed = cloneSeed()
  if (typeof window === 'undefined' || !window.localStorage) {
    cache = seed
    return cache
  }
  const raw = window.localStorage.getItem(ATLAS_REVIEW_STORAGE_KEY)
  if (!raw) {
    cache = seed
    saveReviewState(cache)
    return cache
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (isValidState(parsed)) {
      cache = parsed
      return cache
    }
  } catch {
    /* 损坏数据回退播种 */
  }
  cache = seed
  saveReviewState(cache)
  return cache
}

/** 绕过内存缓存，从 localStorage 重新读取（跨标签页/整页跳转后使用）。 */
export function reloadReviewState(): AtlasReviewState {
  cache = null
  return loadReviewState()
}

export function saveReviewState(state: AtlasReviewState): void {
  state.updatedAt = nowDisplay()
  cache = state
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(ATLAS_REVIEW_STORAGE_KEY, JSON.stringify(state))
    window.dispatchEvent(new CustomEvent('atlas-review-changed'))
  }
}

/** 恢复到播种的业务现场（面板上的「重置复核材料」使用）。 */
export function resetReviewState(): AtlasReviewState {
  const seed = cloneSeed()
  saveReviewState(seed)
  return seed
}

export function nextEvidenceId(state: AtlasReviewState): string {
  let max = 0
  for (const ev of state.evidence) {
    const match = /^EV-(\d+)$/.exec(ev.id)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `EV-${String(max + 1).padStart(4, '0')}`
}

export function nextRetestId(state: AtlasReviewState): string {
  let max = 0
  for (const rt of state.retests) {
    const match = /^RT-(\d+)$/.exec(rt.id)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `RT-${String(max + 1).padStart(4, '0')}`
}

export { nowDisplay }
