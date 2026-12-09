/**
 * 图册实际资源证据的判定与复测/批准流转规则。
 *
 * 核心判断：不能只看 HTTP 200。必须同时核对
 *   1) 状态码；2) Content-Type（模块 MIME）；3) 响应体 sniff（是否整页 HTML / 是否 JS 模块）；
 *   4) 与原发行分片的内容签名/指纹。
 * 原始失败证据只追加、不改写；后一笔 JavaScript 成功不会把旧的 200-HTML 记录变成「原已验证通过」。
 */
import {
  ATLAS_META,
  nextEvidenceId,
  nextRetestId,
  nowDisplay,
  type ApprovalRecord,
  type AtlasMeta,
  type AtlasReviewState,
  type BodyKind,
  type ResponseEvidence,
  type RetestApplication,
  type EvidenceVerdict,
} from '@/data/atlas-review'

export const VERDICT_LABELS: Record<EvidenceVerdict, string> = {
  'html-fallback-200': '失败：HTTP 200 返回整页 HTML（MIME 不匹配）',
  'mime-mismatch': '失败：响应 MIME 不是 JavaScript 模块',
  'network-error': '失败：请求未完成（网络/服务不可达）',
  'verified-js': '通过：真实 JavaScript 分片响应',
  unknown: '存疑：无法判定响应类型',
}

export const VERDICT_SHORT_LABELS: Record<EvidenceVerdict, string> = {
  'html-fallback-200': '200·HTML 兜底',
  'mime-mismatch': 'MIME 错误',
  'network-error': '请求失败',
  'verified-js': 'JavaScript 响应',
  unknown: '证据不足',
}

export const BODY_KIND_LABELS: Record<BodyKind, string> = {
  'html-page': 'HTML 文档（整页）',
  'js-module': 'JavaScript 模块',
  other: '其他响应体',
}

const HTML_SNIFF = /<!doctype\s+html|<html[\s>]|<title>[\s\S]*?<\/title>|<body[\s>]/i
const JS_SNIFF = /\bexport\s+(?:default\s+)?(?:function|const|let|var|class)|\bfunction\s+renderProfile\b|const\s+segments\s*=|import\s+[^;]+from\s+['"]/

export function shortFingerprint(fp: string | null): string {
  if (!fp) return '无指纹'
  return fp.length > 12 ? `${fp.slice(0, 8)}…${fp.slice(-4)}` : fp
}

export async function sha256Hex(text: string): Promise<string | null> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return null
    const bytes = new TextEncoder().encode(text)
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  } catch {
    return null
  }
}

export function isJsMime(contentType: string): boolean {
  return /(?:^|[\s;])(?:application|text|video|audio)\/(?:x-)?(?:javascript|ecmascript|js)\b/i.test(contentType)
    || /\btext\/js\b/i.test(contentType)
}

export interface ResponseClassification {
  verdict: EvidenceVerdict
  bodyKind: BodyKind
  isActualScript: boolean
  isOriginalShard: boolean
  reason: string
}

/** 按实际响应证据判定一笔 /profile.js 响应。 */
export function classifyResponse(input: {
  status: number | null
  contentType: string
  body: string
  atlas?: AtlasMeta
}): ResponseClassification {
  const atlas = input.atlas ?? ATLAS_META
  const contentType = input.contentType ?? ''
  const body = input.body ?? ''
  const head = body.slice(0, 4000)
  const looksHtml = HTML_SNIFF.test(head)
  const looksJs = JS_SNIFF.test(body.slice(0, 8000))
  const jsMime = isJsMime(contentType)

  const signatureHit = atlas.originalSignatures.every((sig) => body.includes(sig))
  const shardStructureHit =
    body.includes('北坡') && body.includes('山脊') && body.includes('东谷') && /renderProfile/.test(body)

  if (input.status !== null && input.status >= 200 && input.status < 300) {
    if (jsMime && !looksHtml) {
      const isOriginalShard = signatureHit || shardStructureHit
      return {
        verdict: 'verified-js',
        bodyKind: 'js-module',
        isActualScript: true,
        isOriginalShard,
        reason: isOriginalShard
          ? '状态码、JavaScript MIME 与响应体内容一致，且包含原发行分片的三段数据与 renderProfile 导出，判定为真实的原发行 JavaScript 分片。'
          : '响应是可执行的 JavaScript 模块，但内容签名与原发行分片不一致，不能据此认定为原分片。',
      }
    }
    if (contentType.toLowerCase().includes('html') || looksHtml) {
      return {
        verdict: 'html-fallback-200',
        bodyKind: 'html-page',
        isActualScript: false,
        isOriginalShard: false,
        reason: `状态码虽然是 ${input.status}，但 Content-Type 为「${contentType || '未提供'}」且响应体是整页 HTML，属于缺失分片时服务器/预览的 HTML 兜底；浏览器会按严格 MIME 校验拒绝把它当模块执行。`,
      }
    }
    return {
      verdict: 'mime-mismatch',
      bodyKind: looksJs ? 'js-module' : 'other',
      isActualScript: false,
      isOriginalShard: false,
      reason: `状态码 ${input.status} 但 Content-Type「${contentType || '未提供'}」不是 JavaScript 模块 MIME，响应不能作为 ES 分片加载。`,
    }
  }

  if (input.status === null) {
    return {
      verdict: 'network-error',
      bodyKind: 'other',
      isActualScript: false,
      isOriginalShard: false,
      reason: '请求未能拿到 HTTP 响应（网络中断、连接被拒或被拦截），没有可核对的资源证据。',
    }
  }

  return {
    verdict: 'unknown',
    bodyKind: looksHtml ? 'html-page' : looksJs ? 'js-module' : 'other',
    isActualScript: false,
    isOriginalShard: false,
    reason: `非 2xx 状态码 ${input.status}，且响应证据不足以认定为 JavaScript 分片。`,
  }
}

function previewBody(body: string, kind: BodyKind): string {
  const compact = body.replace(/\s+/g, ' ').trim()
  const limit = kind === 'html-page' ? 260 : 220
  return compact.length > limit ? `${compact.slice(0, limit)}…` : compact
}

/** 发起一次真实请求并把响应固化为证据（点击图册按钮或工作台探测时调用）。 */
export async function captureResourceEvidence(
  url: string,
  source: ResponseEvidence['source'],
  atlas: AtlasMeta = ATLAS_META,
  importError?: string,
): Promise<ResponseEvidence> {
  const requestedAt = nowDisplay()
  let status: number | null = null
  let statusText = ''
  let contentType = ''
  let body = ''
  let networkError = ''
  try {
    const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' })
    status = response.status
    statusText = response.statusText || ''
    contentType = response.headers.get('content-type') || ''
    body = await response.text()
  } catch (error) {
    networkError = error instanceof Error ? error.message : String(error)
  }

  const classification = classifyResponse({ status, contentType, body, atlas })
  const bodySha256 = body ? await sha256Hex(body) : null
  const fpForDedupe = bodySha256 ?? `fnv:${simpleFnv(body)}`
  const dedupeKey = `${url}|${status ?? 'net'}|${contentType.trim().toLowerCase()}|${fpForDedupe}`

  return {
    id: '',
    dedupeKey,
    atlasId: atlas.id,
    url,
    method: 'GET',
    requestedAt,
    lastObservedAt: requestedAt,
    occurrences: 1,
    status,
    statusText,
    contentType,
    bodyKind: classification.bodyKind,
    bodyBytes: new TextEncoder().encode(body).length,
    bodySha256,
    bodyPreview: previewBody(body, classification.bodyKind),
    verdict: classification.verdict,
    isActualScript: classification.isActualScript,
    isOriginalShard: classification.isOriginalShard,
    reason: networkError
      ? `请求异常：${networkError}`
      : classification.reason,
    importError: importError || (classification.verdict === 'html-fallback-200' || classification.verdict === 'mime-mismatch'
      ? '浏览器动态 import() 因 MIME/模块类型不符被拒绝（严格 MIME 检查）。'
      : undefined),
    source,
  }
}

function simpleFnv(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export interface IngestResult {
  state: AtlasReviewState
  evidence: ResponseEvidence
  duplicated: boolean
}

/**
 * 写入一笔响应证据。相同 dedupeKey 的实际响应合并为同一条证据（累加观测次数），
 * 保证重复点击/重复采集不会多出一笔「原请求」记录。
 * 新的真实 JavaScript 响应会挂到同图册待复核复测的响应跨度上。
 */
export function upsertEvidence(state: AtlasReviewState, incoming: ResponseEvidence): IngestResult {
  const existing = state.evidence.find((ev) => ev.dedupeKey === incoming.dedupeKey)
  if (existing) {
    existing.occurrences += 1
    existing.lastObservedAt = incoming.requestedAt
    // 后采集到的原生模块错误信息可以补全证据，但不改变 verdict。
    if (incoming.importError && !existing.importError) existing.importError = incoming.importError
    if (incoming.bodyPreview && !existing.bodyPreview) existing.bodyPreview = incoming.bodyPreview
    state.updatedAt = nowDisplay()
    return { state, evidence: existing, duplicated: true }
  }

  const evidence: ResponseEvidence = { ...incoming, id: nextEvidenceId(state) }
  state.evidence = [...state.evidence, evidence]
  linkEvidenceToPendingRetests(state, evidence)
  state.updatedAt = nowDisplay()
  return { state, evidence, duplicated: false }
}

/** 把新出现的真实 JS 响应加入尚未批准的同图册复测跨度，供复核人选择批准范围。 */
function linkEvidenceToPendingRetests(state: AtlasReviewState, evidence: ResponseEvidence): void {
  if (evidence.verdict !== 'verified-js') return
  for (const rt of state.retests) {
    if (rt.atlasId !== evidence.atlasId) continue
    if (rt.approval) continue
    if (rt.status !== '已提交' && rt.status !== '待复核') continue
    if (!rt.responseEvidenceIds.includes(evidence.id)) {
      rt.responseEvidenceIds = [...rt.responseEvidenceIds, evidence.id]
      rt.history.push({
        at: nowDisplay(),
        action: '响应入卷',
        actor: 'system',
        detail: `恢复后的 JavaScript 响应 ${evidence.id} 进入复测 ${rt.id} 的响应跨度（批准范围仍需复核人显式选定）。`,
      })
    }
  }
}

export function evidenceById(state: AtlasReviewState, id: string): ResponseEvidence | undefined {
  return state.evidence.find((ev) => ev.id === id)
}

export function retestForEvidence(state: AtlasReviewState, evidenceId: string): RetestApplication | undefined {
  return state.retests.find((rt) => rt.originalEvidenceId === evidenceId || rt.responseEvidenceIds.includes(evidenceId))
}

export function failureEvidence(state: AtlasReviewState): ResponseEvidence[] {
  return state.evidence.filter((ev) => ev.verdict !== 'verified-js' && ev.verdict !== 'unknown')
}

export function jsEvidence(state: AtlasReviewState): ResponseEvidence[] {
  return state.evidence.filter((ev) => ev.verdict === 'verified-js')
}

export interface WorkflowResult {
  ok: boolean
  message: string
  retest?: RetestApplication
  duplicated?: boolean
}

/**
 * 从旧失败记录提交复测。幂等：同一笔原始失败证据已有申请时直接返回原申请，
 * 不新建复测、不新增原请求证据。
 */
export function submitRetest(
  state: AtlasReviewState,
  originalEvidenceId: string,
  actor: string,
): WorkflowResult {
  const original = evidenceById(state, originalEvidenceId)
  if (!original) {
    return { ok: false, message: `找不到原始响应证据 ${originalEvidenceId}` }
  }
  const existing = state.retests.find((rt) => rt.originalEvidenceId === originalEvidenceId)
  if (existing) {
    return {
      ok: true,
      duplicated: true,
      retest: existing,
      message: `该失败记录已提交复测 ${existing.id}（${existing.status}）。重复提交已忽略：同一笔原请求只保留一条申请，未新增证据。`,
    }
  }

  const idempotencyKey = `retest:${originalEvidenceId}`
  const rt: RetestApplication = {
    id: nextRetestId(state),
    atlasId: state.atlas.id,
    bundleRef: state.atlas.bundleRef,
    bundleName: state.atlas.bundleName,
    originalEvidenceId,
    submittedBy: actor,
    submittedAt: nowDisplay(),
    idempotencyKey,
    status: '已提交',
    eligibility: 'pending',
    responseEvidenceIds: [originalEvidenceId],
    approval: null,
    history: [
      {
        at: nowDisplay(),
        action: '提交复测',
        actor: `${actor}（${state.atlas.publisherRole}）`,
        detail: `从旧失败记录 ${originalEvidenceId}（${VERDICT_SHORT_LABELS[original.verdict]}）提交复测；幂等键 ${idempotencyKey}。`,
      },
    ],
  }
  state.retests = [...state.retests, rt]
  state.updatedAt = nowDisplay()
  return {
    ok: true,
    retest: rt,
    message: `已从失败记录 ${originalEvidenceId} 提交复测 ${rt.id}；同一次复测可跨多笔响应，重复提交不会多出原请求。`,
  }
}

export interface ApprovePayload {
  approver: string
  approverRole?: string
  approvedEvidenceId: string
  confirmedOriginalShard: boolean
  comment?: string
}

/**
 * 捆包复核人批准：批准范围显式绑定到某一笔真实 JavaScript 响应。
 * 原申请的 originalEvidenceId 保持不变，原始失败证据也不被改写。
 */
export function approveRetest(state: AtlasReviewState, retestId: string, payload: ApprovePayload): WorkflowResult {
  const rt = state.retests.find((item) => item.id === retestId)
  if (!rt) return { ok: false, message: `找不到复测申请 ${retestId}` }
  if (rt.approval) {
    return {
      ok: true,
      duplicated: true,
      retest: rt,
      message: `复测 ${rt.id} 已由 ${rt.approval.approver} 批准（范围：${rt.approval.approvedEvidenceId}），重复批准不改变批准范围。`,
    }
  }
  const target = evidenceById(state, payload.approvedEvidenceId)
  if (!target) return { ok: false, message: `批准范围指向的响应证据 ${payload.approvedEvidenceId} 不存在` }
  if (target.verdict !== 'verified-js' || !target.isActualScript) {
    return { ok: false, message: `只能批准真实 JavaScript 响应；${payload.approvedEvidenceId} 的判定是「${VERDICT_LABELS[target.verdict]}」` }
  }

  const approver = payload.approver.trim() || state.atlas.reviewer
  const approverRole = payload.approverRole?.trim() || state.atlas.reviewerRole
  const scope = `批准范围仅及于 ${target.id} 这笔 JavaScript 响应（${target.url}，${target.contentType || '未知 MIME'}）；`
    + `${payload.confirmedOriginalShard ? '复核人已确认实际恢复的是原发行分片' : '复核人未确认与原发行分片一致'}。`
    + `原申请 ${rt.id} 依据的仍是 ${rt.originalEvidenceId} 先前失败响应，两者分别留存。`

  const approval: ApprovalRecord = {
    approver,
    approverRole,
    approvedEvidenceId: target.id,
    approvedAt: nowDisplay(),
    confirmedOriginalShard: payload.confirmedOriginalShard,
    scope,
    comment: payload.comment?.trim() || undefined,
  }
  rt.approval = approval
  rt.status = '已批准'
  rt.eligibility = payload.confirmedOriginalShard ? 'active' : 'pending'
  if (!rt.responseEvidenceIds.includes(target.id)) rt.responseEvidenceIds = [...rt.responseEvidenceIds, target.id]
  rt.history.push({
    at: approval.approvedAt,
    action: '批准复测',
    actor: `${approver}（${approverRole}）`,
    detail: `确认恢复文件为原发行分片=${payload.confirmedOriginalShard}；批准用 ${target.id} 这笔 JavaScript 响应做复测。`,
  })
  state.updatedAt = nowDisplay()
  return { ok: true, retest: rt, message: `复测 ${rt.id} 已批准：批准人 ${approver}，批准范围 ${target.id}（与原失败记录 ${rt.originalEvidenceId} 分别可见）。` }
}

/** 复核人判定原申请失去资格（其依据始终是失败响应，批准范围又未覆盖当前真资源）。 */
export function disqualifyRetest(state: AtlasReviewState, retestId: string, actor: string): WorkflowResult {
  const rt = state.retests.find((item) => item.id === retestId)
  if (!rt) return { ok: false, message: `找不到复测申请 ${retestId}` }
  if (rt.status === '已重新开单') return { ok: true, retest: rt, message: `复测 ${rt.id} 已重新开单。` }
  rt.status = '已失效'
  rt.eligibility = 'disqualified'
  rt.history.push({
    at: nowDisplay(),
    action: '判定原申请失去资格',
    actor: `${actor}（${state.atlas.reviewerRole}）`,
    detail: `原申请依据 ${rt.originalEvidenceId} 为 MIME/HTML 失败响应，不能用后恢复的真资源自动补正；须为这次真实资源重新开单。`,
  })
  state.updatedAt = nowDisplay()
  return { ok: true, retest: rt, message: `原申请 ${rt.id} 已标记失去资格，可凭真实 JavaScript 响应重新开单。` }
}

/**
 * 为这次真资源重新开一笔单：新申请钉住真实 JavaScript 证据，
 * 旧申请保留为「已重新开单/已失效」，两条记录分别看得见。
 */
export function openNewOrder(state: AtlasReviewState, oldRetestId: string, jsEvidenceId: string, actor: string): WorkflowResult {
  const old = state.retests.find((item) => item.id === oldRetestId)
  if (!old) return { ok: false, message: `找不到原复测申请 ${oldRetestId}` }
  const target = evidenceById(state, jsEvidenceId)
  if (!target || target.verdict !== 'verified-js') {
    return { ok: false, message: '重新开单必须选择一笔真实 JavaScript 响应作为新申请依据。' }
  }
  const newId = nextRetestId(state)
  const idempotencyKey = `new-order:${target.id}:${old.id}`
  const existingNew = state.retests.find((rt) => rt.id !== old.id && rt.idempotencyKey === idempotencyKey)
  if (existingNew) {
    return { ok: true, duplicated: true, retest: existingNew, message: `已为真资源 ${target.id} 开过新单 ${existingNew.id}，重复开单不新增记录。` }
  }
  const fresh: RetestApplication = {
    id: newId,
    atlasId: state.atlas.id,
    bundleRef: state.atlas.bundleRef,
    bundleName: state.atlas.bundleName,
    originalEvidenceId: target.id,
    submittedBy: actor,
    submittedAt: nowDisplay(),
    idempotencyKey,
    status: '已提交',
    eligibility: 'pending',
    responseEvidenceIds: [target.id],
    approval: null,
    supersededBy: undefined,
    history: [
      {
        at: nowDisplay(),
        action: '为真资源重新开单',
        actor: `${actor}（${state.atlas.publisherRole}）`,
        detail: `旧申请 ${old.id} 依据失败响应 ${old.originalEvidenceId} 已失去资格；新单 ${newId} 以真实 JavaScript 响应 ${target.id} 为依据。`,
      },
    ],
  }
  old.status = '已重新开单'
  old.eligibility = 'disqualified'
  old.supersededBy = newId
  old.history.push({
    at: nowDisplay(),
    action: '已被新单取代',
    actor: 'system',
    detail: `为真资源 ${target.id} 重新开单 ${newId}；旧记录与失败证据原样保留。`,
  })
  state.retests = [...state.retests, fresh]
  state.updatedAt = nowDisplay()
  return { ok: true, retest: fresh, message: `已为真实资源 ${target.id} 新开复测单 ${newId}；旧申请 ${old.id} 保留可查。` }
}

/**
 * 加载后对账：补齐引用、按批准状态重算资格，保证刷新/重开后展示一致。
 * 返回是否发生了需要落盘的变更。
 */
export function reconcileReviewState(state: AtlasReviewState): boolean {
  let changed = false
  const ids = new Set(state.evidence.map((ev) => ev.id))
  for (const rt of state.retests) {
    for (const eid of [...rt.responseEvidenceIds]) {
      if (!ids.has(eid)) {
        rt.responseEvidenceIds = rt.responseEvidenceIds.filter((item) => item !== eid)
        changed = true
      }
    }
    if (!rt.responseEvidenceIds.includes(rt.originalEvidenceId) && ids.has(rt.originalEvidenceId)) {
      rt.responseEvidenceIds = [rt.originalEvidenceId, ...rt.responseEvidenceIds]
      changed = true
    }
    if (rt.approval) {
      const approved = evidenceById(state, rt.approval.approvedEvidenceId)
      if (approved && approved.verdict === 'verified-js') {
        if (rt.status !== '已批准') {
          rt.status = '已批准'
          changed = true
        }
        const nextEligibility = rt.approval.confirmedOriginalShard ? 'active' : 'pending'
        if (rt.eligibility !== nextEligibility) {
          rt.eligibility = nextEligibility
          changed = true
        }
      }
    } else if (rt.status === '已失效' || rt.status === '已重新开单') {
      if (rt.eligibility !== 'disqualified') {
        rt.eligibility = 'disqualified'
        changed = true
      }
    } else if (rt.eligibility !== 'pending') {
      rt.eligibility = 'pending'
      changed = true
    }
  }
  return changed
}

export function eligibilityLabel(rt: RetestApplication): string {
  if (rt.eligibility === 'active' && rt.approval) {
    return `有效：${rt.approval.approver}（${rt.approval.approverRole}）已批准用当前恢复的分片继续复测`
  }
  if (rt.eligibility === 'disqualified') {
    return '原申请已失去资格：须为这次真实资源重新开单'
  }
  return '待捆包复核：等待复核人选定真实 JavaScript 响应并批准'
}
