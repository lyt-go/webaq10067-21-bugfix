// 现场路线图册：点击「查看沿线剖面」时才动态加载 ./profile.js 分片。
// 同时按「实际响应证据」判定资源是否真的是 JavaScript 模块：
// 状态码 + Content-Type + 响应体 sniff + 原发行分片签名。
// 证据与复测/批准材料写入与工作台共享的 localStorage 键，供 /bundle#atlas-review 复核清单读取。

const STORE_KEY = 'perf-profile-desk:atlas-review:v1'
const RESOURCE_URL = './profile.js' // 相对 /desk.html 解析为原始 .js 地址 /profile.js
const ORIGINAL_SHA256 = 'f0170950e172e6bb0a1f117192ed3bba5be772b48ed0bf1220bc71a964239a00'
const HTML_FALLBACK_SHA256 = '606e56e015312e700dc059be940885c66366f9bc5b55228a17fc9d9029fdbe8b'
const SIGNATURES = ['北坡', '山脊', '东谷', 'renderProfile']
const MIME_ERROR_TEXT =
  'Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html". Strict MIME type checking is enforced for module scripts per HTML spec.'

const VERDICT_SHORT = {
  'html-fallback-200': '200·HTML 兜底',
  'mime-mismatch': 'MIME 错误',
  'network-error': '请求失败',
  'verified-js': 'JavaScript 响应',
  unknown: '证据不足',
}
const BODY_KIND_LABEL = { 'html-page': 'HTML 文档（整页）', 'js-module': 'JavaScript 模块', other: '其他响应体' }

function pad2(n) { return String(n).padStart(2, '0') }
function nowDisplay() {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

async function sha256Hex(text) {
  try {
    if (!globalThis.crypto?.subtle) return null
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return null
  }
}

function fnv1a(text) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function isJsMime(contentType) {
  return /(?:^|[\s;])(?:application|text|video|audio)\/(?:x-)?(?:javascript|ecmascript|js)\b/i.test(contentType || '')
    || /\btext\/js\b/i.test(contentType || '')
}

function classify({ status, contentType, body }) {
  const ct = contentType || ''
  const head = (body || '').slice(0, 4000)
  const looksHtml = /<!doctype\s+html|<html[\s>]|<title>[\s\S]*?<\/title>|<body[\s>]/i.test(head)
  const looksJs = /\bexport\s+(?:default\s+)?(?:function|const|let|var|class)|\bfunction\s+renderProfile\b|const\s+segments\s*=/.test((body || '').slice(0, 8000))
  const jsMime = isJsMime(ct)
  const signatureHit = SIGNATURES.every((sig) => (body || '').includes(sig))
  const shardStructureHit = (body || '').includes('北坡') && (body || '').includes('山脊') && (body || '').includes('东谷') && /renderProfile/.test(body || '')
  const isOriginalShard = signatureHit || shardStructureHit

  if (status !== null && status >= 200 && status < 300) {
    if (jsMime && !looksHtml) {
      return {
        verdict: 'verified-js', bodyKind: 'js-module', isActualScript: true, isOriginalShard,
        reason: isOriginalShard
          ? '状态码、JavaScript MIME 与响应体一致，且包含原发行分片的北坡/山脊/东谷三段与 renderProfile 导出，判定为真实原发行 JavaScript 分片。'
          : '响应是可执行的 JavaScript 模块，但内容签名与原发行分片不一致。',
      }
    }
    if (ct.toLowerCase().includes('html') || looksHtml) {
      return {
        verdict: 'html-fallback-200', bodyKind: 'html-page', isActualScript: false, isOriginalShard: false,
        reason: `状态码虽然是 ${status}，但 Content-Type 为「${ct || '未提供'}」且响应体是整页 HTML，属于漏分片时的 HTML 兜底；浏览器严格 MIME 校验拒绝执行，沿线剖面无法展开。`,
      }
    }
    return {
      verdict: 'mime-mismatch', bodyKind: looksJs ? 'js-module' : 'other', isActualScript: false, isOriginalShard: false,
      reason: `状态码 ${status} 但 Content-Type「${ct || '未提供'}」不是 JavaScript 模块 MIME，不能作为分片加载。`,
    }
  }
  if (status === null) {
    return { verdict: 'network-error', bodyKind: 'other', isActualScript: false, isOriginalShard: false, reason: '请求未拿到 HTTP 响应（网络错误或被拦截）。' }
  }
  return { verdict: 'unknown', bodyKind: looksHtml ? 'html-page' : looksJs ? 'js-module' : 'other', isActualScript: false, isOriginalShard: false, reason: `非 2xx 状态码 ${status}，证据不足以判定。` }
}

function previewBody(body, kind) {
  const compact = (body || '').replace(/\s+/g, ' ').trim()
  const limit = kind === 'html-page' ? 260 : 220
  return compact.length > limit ? `${compact.slice(0, limit)}…` : compact
}

// ---- 与 src/data/atlas-review.ts 一致的播种现场（保证先开图册也能看到旧失败面板）----
function seedState() {
  return {
    version: 1,
    atlas: {
      id: 'atlas-route-map', title: '现场路线图册', subtitle: '北岭步道 · 三段观察路线',
      pagePath: '/desk.html', resourceUrl: '/profile.js', resourceLabel: '沿线剖面分片 profile.js',
      bundleRef: 'BUND-0005', bundleName: 'route-atlas-profile',
      originalSha256: ORIGINAL_SHA256, originalSignatures: [...SIGNATURES],
      publisher: 'zhangsan', publisherRole: '发布人员', reviewer: 'wangwu', reviewerRole: '捆包复核人',
    },
    evidence: [
      {
        id: 'EV-0001',
        dedupeKey: `/profile.js|200|text/html; charset=utf-8|${HTML_FALLBACK_SHA256}`,
        atlasId: 'atlas-route-map', url: '/profile.js', method: 'GET',
        requestedAt: '2026-12-08 21:14:03', lastObservedAt: '2026-12-08 21:14:03', occurrences: 1,
        status: 200, statusText: 'OK', contentType: 'text/html; charset=utf-8', bodyKind: 'html-page',
        bodyBytes: 459, bodySha256: HTML_FALLBACK_SHA256,
        bodyPreview: '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>现场路线图册</title></head><body><nav><a href="/">返回工作台</a></nav><main><h1>现场路线图册</h1><p>北岭步道 · 三段观察路线</p><button id="open">查看沿线剖面</button>…',
        verdict: 'html-fallback-200', isActualScript: false, isOriginalShard: false,
        reason: 'HTTP 200 但 Content-Type 为 text/html，响应体是整页《现场路线图册》HTML（生产预览的 SPA 兜底），不是 profile.js 模块；浏览器严格 MIME 校验拒绝执行，点「查看沿线剖面」无法展开。',
        importError: MIME_ERROR_TEXT, source: 'seed',
        note: '旧图册失败记录所依据的那次实际响应；该证据永久保持失败判定。',
      },
      {
        id: 'EV-0002',
        dedupeKey: `/profile.js|200|text/javascript; charset=utf-8|${ORIGINAL_SHA256}`,
        atlasId: 'atlas-route-map', url: '/profile.js', method: 'GET',
        requestedAt: '2026-12-09 09:05:41', lastObservedAt: '2026-12-09 09:05:41', occurrences: 1,
        status: 200, statusText: 'OK', contentType: 'text/javascript; charset=utf-8', bodyKind: 'js-module',
        bodyBytes: 394, bodySha256: ORIGINAL_SHA256,
        bodyPreview: "const segments = [['北坡', 116, 238], ['山脊', 238, 351], ['东谷', 351, 127]];\nexport function renderProfile(container) {\n  const list = document.createElement('ol');\n  for (const [name, start, finish] of segments) { … }\n  container.replaceChildren(list);\n}",
        verdict: 'verified-js', isActualScript: true, isOriginalShard: true,
        reason: 'HTTP 200 且 Content-Type 为 JavaScript MIME，响应体为导出 renderProfile 的 ES 模块，包含北坡/山脊/东谷三段原发行数据；指纹与仓库原 profile.js 一致。',
        source: 'seed', note: '新发布恢复缺失文件后，重新打开图册点击采集到的真实 JavaScript 响应。',
      },
    ],
    retests: [
      {
        id: 'RT-0001', atlasId: 'atlas-route-map', bundleRef: 'BUND-0005', bundleName: 'route-atlas-profile',
        originalEvidenceId: 'EV-0001', submittedBy: 'zhangsan', submittedAt: '2026-12-08 21:20:15',
        idempotencyKey: 'retest:EV-0001', status: '已批准', eligibility: 'active',
        responseEvidenceIds: ['EV-0001', 'EV-0002'],
        approval: {
          approver: 'wangwu', approverRole: '捆包复核人', approvedEvidenceId: 'EV-0002',
          approvedAt: '2026-12-09 09:32:08', confirmedOriginalShard: true,
          scope: '批准以 EV-0002 这笔 JavaScript 响应（实际恢复的原发行 profile.js 分片）作为 RT-0001 复测依据；批准范围仅及于 EV-0002，不改变 EV-0001 的失败记录。',
          comment: '已核对恢复文件与原发行分片内容一致，同意用这笔 JavaScript 响应完成复测。',
        },
        history: [
          { at: '2026-12-08 21:20:15', action: '提交复测', actor: 'zhangsan（发布人员）', detail: '从旧失败记录 EV-0001 提交复测。' },
          { at: '2026-12-09 09:32:08', action: '批准复测', actor: 'wangwu（捆包复核人）', detail: '确认恢复的是原发行分片，批准用 EV-0002 做复测。' },
        ],
      },
    ],
    updatedAt: '2026-12-09 09:32:08',
  }
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && Array.isArray(parsed.evidence) && Array.isArray(parsed.retests) && parsed.atlas) return parsed
    }
  } catch { /* 损坏则重新播种 */ }
  const seed = seedState()
  saveStore(seed)
  return seed
}

function saveStore(store) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)) } catch { /* 隐私模式等场景下仅内存展示 */ }
}

function nextId(store, prefix) {
  let max = 0
  for (const item of store.evidence.concat(store.retests)) {
    const m = new RegExp(`^${prefix}-(\\d+)$`).exec(item.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `${prefix}-${String(max + 1).padStart(4, '0')}`
}

function upsertEvidence(store, incoming) {
  const existing = store.evidence.find((ev) => ev.dedupeKey === incoming.dedupeKey)
  if (existing) {
    existing.occurrences = (existing.occurrences || 1) + 1
    existing.lastObservedAt = incoming.requestedAt
    if (incoming.importError && !existing.importError) existing.importError = incoming.importError
    return { evidence: existing, duplicated: true }
  }
  const evidence = { ...incoming, id: nextId(store, 'EV'), occurrences: 1 }
  store.evidence.push(evidence)
  // 新的真实 JS 响应挂到同图册尚未批准的复测跨度。
  if (evidence.verdict === 'verified-js') {
    for (const rt of store.retests) {
      if (rt.atlasId !== store.atlas.id || rt.approval) continue
      if (rt.status !== '已提交' && rt.status !== '待复核') continue
      if (!rt.responseEvidenceIds.includes(evidence.id)) rt.responseEvidenceIds.push(evidence.id)
    }
  }
  return { evidence, duplicated: false }
}

// ---- 面板渲染（全部用 textContent，避免把响应体当作 HTML 注入）----
function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function renderPanel(store) {
  const list = document.querySelector('#atlas-evidence-list')
  const summary = document.querySelector('#atlas-evidence-summary')
  const retestBox = document.querySelector('#atlas-retest-summary')
  if (!list) return

  const failureCount = store.evidence.filter((ev) => ev.verdict !== 'verified-js').length
  const jsCount = store.evidence.filter((ev) => ev.verdict === 'verified-js').length
  summary.textContent = `共 ${store.evidence.length} 笔实际响应证据：失败 ${failureCount} 笔（含 HTTP 200 却返回 HTML / MIME 错误），真实 JavaScript 响应 ${jsCount} 笔；复测申请 ${store.retests.length} 笔。以下条目与资源捆包复核清单一一对应。`

  list.replaceChildren()
  const sorted = [...store.evidence].sort((a, b) => String(a.requestedAt).localeCompare(String(b.requestedAt)))
  for (const ev of sorted) {
    const isOk = ev.verdict === 'verified-js'
    const card = el('article', `ev-card ${isOk ? 'is-success' : 'is-failure'}`)
    card.dataset.testid = `atlas-evidence-card-${ev.id}`
    card.dataset.evidenceId = ev.id
    card.dataset.verdict = ev.verdict

    const head = el('div', 'ev-card-head')
    head.append(el('span', 'ev-id', ev.id))
    const badge = el('span', `ev-badge ${isOk ? 'ok' : ev.verdict === 'unknown' ? 'unknown' : 'bad'}`, VERDICT_SHORT[ev.verdict] || ev.verdict)
    badge.dataset.testid = `atlas-evidence-verdict-${ev.id}`
    head.append(badge)
    head.append(el('span', 'ev-time', `${ev.requestedAt}${ev.occurrences > 1 ? `（重复观测 ${ev.occurrences} 次）` : ''}`))
    card.append(head)

    const grid = el('dl', 'ev-grid')
    const rows = [
      ['请求地址', `${ev.url}（GET）`],
      ['HTTP 状态', ev.status === null ? '无响应（网络错误）' : `${ev.status} ${ev.statusText || ''}`],
      ['Content-Type', ev.contentType || '（响应未提供）'],
      ['响应体判定', `${BODY_KIND_LABEL[ev.bodyKind] || ev.bodyKind} · ${ev.bodyBytes} 字节 · 指纹 ${ev.bodySha256 ? `${ev.bodySha256.slice(0, 8)}…${ev.bodySha256.slice(-4)}` : '无'}`],
      ['原发行分片', ev.isOriginalShard ? '一致：含北坡 / 山脊 / 东谷与 renderProfile' : isOk ? '是 JS 模块，但与原发行分片签名不一致' : '否：不是原发行的 JavaScript 分片'],
    ]
    for (const [k, v] of rows) {
      grid.append(el('dt', null, k), el('dd', null, v))
    }
    card.append(grid)
    card.append(el('p', 'ev-reason', ev.reason))
    if (ev.bodyPreview) {
      const pre = el('pre', 'ev-preview', ev.bodyPreview)
      pre.dataset.testid = `atlas-evidence-preview-${ev.id}`
      card.append(pre)
    }
    if (ev.importError) card.append(el('p', 'ev-mime', `浏览器实际报错证据：${ev.importError}`))
    if (ev.note) card.append(el('p', 'ev-reason', `备注：${ev.note}`))
    list.append(card)
  }
  if (!sorted.length) list.append(el('p', 'empty-evidence', '还没有采集到响应证据。点击上方按钮后会在这里留下实际响应证据。'))

  retestBox.replaceChildren()
  for (const rt of store.retests) {
    const line = el('div', 'rt-line')
    line.dataset.testid = `atlas-retest-${rt.id}`
    const parts = [
      el('span', 'rt-id', `复测 ${rt.id}　`),
      document.createTextNode(`状态：${rt.status}　|　原申请依据：${rt.originalEvidenceId}（先前失败响应，保持失败判定）`),
    ]
    line.append(...parts)
    if (rt.approval) {
      line.append(el('br'))
      line.append(document.createTextNode(`批准范围：${rt.approval.approvedEvidenceId}（真实 JavaScript 响应）　|　批准人：${rt.approval.approver}（${rt.approval.approverRole}）　|　批准时间：${rt.approval.approvedAt}　|　确认原发行分片：${rt.approval.confirmedOriginalShard ? '是' : '否'}`))
    } else {
      line.append(el('br'))
      line.append(document.createTextNode('等待捆包复核人选定真实 JavaScript 响应并批准。'))
    }
    retestBox.append(line)
  }
}

function showProfileMessage(container, text, isError) {
  container.replaceChildren(el('p', isError ? 'profile-error' : '', text))
}

let loading = false
async function handleOpen(button, profile) {
  if (loading) return
  loading = true
  button.disabled = true
  const originalLabel = button.textContent
  button.textContent = '正在请求沿线剖面分片…'

  // 生产构建（vite build + preview）下，分片已被打包为 /assets/profile-[hash].js，
  // 字面 /profile.js 不再是模块入口；保持最初的「点击才动态导入并展开」行为即可，
  // 证据面板仍展示与工作台共享的复核材料。
  const isBuiltBundle = typeof import.meta !== 'undefined' && String(import.meta.url || '').includes('/assets/')
  if (isBuiltBundle) {
    profile.replaceChildren(el('p', null, '正在加载沿线剖面分片…'))
    try {
      const module = await import('./profile.js')
      module.renderProfile(profile)
    } catch (error) {
      showProfileMessage(profile, `沿线剖面分片加载失败：${error instanceof Error ? error.message : String(error)}`, true)
    }
    renderPanel(loadStore())
    loading = false
    button.disabled = false
    button.textContent = originalLabel
    return
  }

  profile.replaceChildren(el('p', null, '正在按点击加载 ./profile.js，并采集实际响应证据…'))

  const store = loadStore()
  const requestedAt = nowDisplay()
  let status = null
  let statusText = ''
  let contentType = ''
  let body = ''
  let fetchError = ''
  try {
    const response = await fetch(RESOURCE_URL, { cache: 'no-store', credentials: 'same-origin' })
    status = response.status
    statusText = response.statusText || ''
    contentType = response.headers.get('content-type') || ''
    body = await response.text()
  } catch (error) {
    fetchError = error instanceof Error ? error.message : String(error)
  }

  const classification = classify({ status, contentType, body })
  const bodySha256 = body ? await sha256Hex(body) : null
  const dedupeKey = `${RESOURCE_URL.startsWith('./') ? '/profile.js' : RESOURCE_URL}|${status === null ? 'net' : status}|${contentType.trim().toLowerCase()}|${bodySha256 ?? `fnv:${fnv1a(body)}`}`

  const incoming = {
    dedupeKey,
    atlasId: store.atlas.id,
    url: '/profile.js',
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
    reason: fetchError ? `请求异常：${fetchError}` : classification.reason,
    importError: undefined,
    source: 'atlas-click',
  }
  const { evidence } = upsertEvidence(store, incoming)

  // 成功路径：优先走浏览器原生模块加载（保持「点击时由模块加载器请求原 .js 地址」的原始行为）；
  // 若同文档此前的 MIME 失败导致该 URL 的模块记录被缓存为拒入，则用本次实际采集到的
  // JavaScript 响应体经 Blob 模块执行，保证恢复后点击即可展开。
  let nativeError = ''
  if (classification.verdict === 'verified-js') {
    let rendered = false
    try {
      const module = await import('./profile.js')
      if (typeof module.renderProfile === 'function') {
        module.renderProfile(profile)
        rendered = true
      } else {
        throw new Error('profile.js 未导出 renderProfile')
      }
    } catch (error) {
      nativeError = error instanceof Error ? error.message : String(error)
    }
    if (!rendered) {
      try {
        const blobUrl = URL.createObjectURL(new Blob([body], { type: 'text/javascript;charset=utf-8' }))
        try {
          const blobModule = await import(/* @vite-ignore */ blobUrl)
          if (typeof blobModule.renderProfile === 'function') {
            blobModule.renderProfile(profile)
            rendered = true
          } else {
            throw new Error('Blob 分片未导出 renderProfile')
          }
        } finally {
          setTimeout(() => URL.revokeObjectURL(blobUrl), 10000)
        }
      } catch (blobError) {
        nativeError = `${nativeError}；用实际响应体兜底执行也失败：${blobError instanceof Error ? blobError.message : String(blobError)}`
      }
    }
    if (!rendered) {
      evidence.importError = nativeError
      showProfileMessage(profile, `分片模块加载/执行失败：${nativeError}（证据 ${evidence.id} 已记录）。`, true)
    }
  } else {
    try {
      await import('./profile.js')
      // 分类判定为非 JS 却 import 成功（理论上不应发生）：以实际加载结果为准补记。
      nativeError = '动态 import 未抛出错误，但响应证据判定不是 JavaScript 模块。'
    } catch (error) {
      nativeError = error instanceof Error ? error.message : String(error)
    }
    evidence.importError = nativeError || MIME_ERROR_TEXT
    showProfileMessage(
      profile,
      `沿线剖面无法展开：请求 /profile.js 得到 ${status === null ? '无响应' : `HTTP ${status}`}，`
        + `Content-Type 为「${contentType || '未提供'}」，实际返回${BODY_KIND_LABEL[classification.bodyKind] || '非脚本内容'}。`
        + `该笔 200-HTML/MIME 错误已作为证据 ${evidence.id} 同步到资源捆包复核清单；原始失败记录不会被后续成功自动改写。`,
      true,
    )
  }

  saveStore(store)
  renderPanel(store)

  loading = false
  button.disabled = false
  button.textContent = originalLabel
}

const openButton = document.querySelector('#open')
const profileBox = document.querySelector('#profile')
if (openButton && profileBox) {
  // 打开页面只渲染已存证据面板，绝不发起 profile.js 请求（分片仍到点击才传输）。
  renderPanel(loadStore())
  openButton.addEventListener('click', () => { void handleOpen(openButton, profileBox) })
}
