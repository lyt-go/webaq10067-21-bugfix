<template>
  <section
    id="atlas-review-checklist"
    class="atlas-review-panel"
    :class="{ 'is-focused': focused }"
    data-testid="atlas-review-panel"
  >
    <header class="arp-header">
      <div class="arp-heading">
        <h3>图册资源复核清单</h3>
        <p class="arp-sub">
          {{ state.atlas.title }}（{{ state.atlas.subtitle }}）· 原分片地址
          <code>{{ state.atlas.resourceUrl }}</code> · 关联资源捆包
          <code>{{ state.atlas.bundleRef }} {{ state.atlas.bundleName }}</code>
        </p>
        <p class="arp-parity" data-testid="atlas-sync-status">
          <span class="sync-dot" aria-hidden="true"></span>
          本清单与现场路线图册的「图册资源证据 / 失败面板」读取同一批实际响应证据，条目编号、判定与状态完全对得上。
        </p>
      </div>
      <div class="arp-tools">
        <button class="btn primary" type="button" data-testid="atlas-probe-profile" :disabled="probing" @click="probeCurrent">
          {{ probing ? '正在采集响应…' : '探测当前 /profile.js 实际响应' }}
        </button>
        <a class="btn" :href="state.atlas.pagePath" target="_blank" rel="noopener" data-testid="open-atlas-page">打开图册页（点击才传分片）</a>
        <button class="btn ghost" type="button" data-testid="atlas-review-reset" @click="resetReview">重置复核材料</button>
      </div>
    </header>

    <p v-if="notice" class="arp-notice" data-testid="atlas-review-notice">{{ notice }}</p>
    <p v-if="errorMessage" class="arp-error" data-testid="atlas-review-error">{{ errorMessage }}</p>

    <ul class="checklist-summary" data-testid="review-checklist-summary">
      <li>实际响应证据 <strong data-testid="summary-evidence-count">{{ state.evidence.length }}</strong> 笔</li>
      <li>失败证据（200 HTML / MIME 错误 / 网络） <strong class="text-bad" data-testid="summary-failure-count">{{ failureList.length }}</strong> 笔</li>
      <li>真实 JavaScript 响应 <strong class="text-ok" data-testid="summary-js-count">{{ jsList.length }}</strong> 笔</li>
      <li>复测申请 <strong data-testid="summary-retest-count">{{ state.retests.length }}</strong> 笔</li>
      <li>已批准 <strong class="text-ok">{{ approvedCount }}</strong> 笔</li>
    </ul>

    <h4 class="block-title">一、实际资源证据清单（按响应时间）</h4>
    <div class="evidence-list" data-testid="review-evidence-list">
      <article
        v-for="ev in sortedEvidence"
        :key="ev.id"
        class="evidence-card"
        :class="`verdict-${ev.verdict}`"
        :data-testid="`review-evidence-${ev.id}`"
        :data-evidence-id="ev.id"
        :data-verdict="ev.verdict"
      >
        <header class="ev-head">
          <span class="ev-id" data-testid="evidence-id">{{ ev.id }}</span>
          <span class="verdict-badge" :class="`badge-${ev.verdict}`" :data-testid="`review-verdict-${ev.id}`">
            {{ VERDICT_SHORT_LABELS[ev.verdict] }}
          </span>
          <span class="ev-time">{{ ev.requestedAt }}<em v-if="ev.occurrences > 1">（重复观测 {{ ev.occurrences }} 次）</em></span>
          <span class="ev-source">来源：{{ sourceLabel(ev.source) }}</span>
        </header>
        <dl class="ev-grid">
          <dt>请求地址</dt>
          <dd><code>{{ ev.url }}</code> <span class="method">GET</span></dd>
          <dt>HTTP 状态</dt>
          <dd data-testid="evidence-status">{{ ev.status === null ? '无响应（网络错误）' : `${ev.status} ${ev.statusText}` }}</dd>
          <dt>Content-Type</dt>
          <dd class="mono">{{ ev.contentType || '（响应未提供）' }}</dd>
          <dt>响应体判定</dt>
          <dd>{{ BODY_KIND_LABELS[ev.bodyKind] }} · {{ ev.bodyBytes }} 字节 · 指纹 {{ shortFingerprint(ev.bodySha256) }}</dd>
          <dt>原发行分片</dt>
          <dd>
            <span v-if="ev.isOriginalShard" class="text-ok">一致：含北坡 / 山脊 / 东谷三段与 renderProfile</span>
            <span v-else-if="ev.verdict === 'verified-js'" class="text-warn">是 JS 模块，但与原发行分片签名不一致</span>
            <span v-else class="text-bad">否：该响应不是原发行的 JavaScript 分片</span>
          </dd>
        </dl>
        <p class="ev-reason">{{ ev.reason }}</p>
        <pre v-if="ev.bodyPreview" class="body-preview" data-testid="evidence-body-preview">{{ ev.bodyPreview }}</pre>
        <p v-if="ev.importError" class="import-error" data-testid="evidence-mime-error">
          <strong>浏览器实际报错证据：</strong>{{ ev.importError }}
        </p>
        <p v-if="ev.note" class="ev-note">备注：{{ ev.note }}</p>
        <div class="ev-actions">
          <template v-if="linkedRetest(ev.id)">
            <span class="linked-rt" :data-testid="`review-linked-${ev.id}`">
              已在复测
              <button class="link" type="button" @click="scrollToRetest(linkedRetest(ev.id)!.id)">{{ linkedRetest(ev.id)!.id }}</button>
              中留档（{{ linkedRetest(ev.id)!.status }}）
            </span>
          </template>
          <button
            v-else-if="ev.verdict !== 'verified-js'"
            class="btn"
            type="button"
            :data-testid="`review-submit-retest-${ev.id}`"
            @click="submitFromEvidence(ev.id)"
          >
            从该失败记录提交复测
          </button>
          <button
            v-else
            class="btn ghost"
            type="button"
            :data-testid="`review-new-order-from-js-${ev.id}`"
            @click="newOrderFromEvidence(ev.id)"
          >
            以此真实 JavaScript 响应为真资源重新开单
          </button>
        </div>
      </article>
    </div>

    <h4 class="block-title">二、复测申请与批准范围（原记录与批准范围分别可见）</h4>
    <div class="retest-list" data-testid="retest-list">
      <article
        v-for="rt in sortedRetests"
        :key="rt.id"
        class="retest-card"
        :class="{ 'rt-highlight': highlightRtId === rt.id }"
        :id="`retest-${rt.id}`"
        :data-testid="`review-retest-card-${rt.id}`"
        :data-status="rt.status"
      >
        <header class="rt-head">
          <h5>复测申请 {{ rt.id }}</h5>
          <span class="rt-status-badge" :class="`rt-status-${rt.status}`" data-testid="retest-status">{{ rt.status }}</span>
          <span class="eligibility" :class="`elig-${rt.eligibility}`" :data-testid="`retest-eligibility-${rt.id}`">
            {{ eligibilityLabel(rt) }}
          </span>
        </header>
        <p class="rt-meta">
          关联捆包：<code>{{ rt.bundleRef }} {{ rt.bundleName }}</code> ·
          发布人：<strong data-testid="retest-submitter">{{ rt.submittedBy }}（{{ state.atlas.publisherRole }}）</strong> ·
          提交时间：{{ rt.submittedAt }} · 幂等键：<code>{{ rt.idempotencyKey }}</code>
        </p>

        <!-- 原申请记录：永久钉住先前的失败响应，独立成块 -->
        <section class="scope-block original-block" data-testid="review-original-application-block">
          <h6>① 原申请记录 —— 采用的仍是先前的失败响应</h6>
          <AtlasEvidenceMini :ev="evidenceByIdSafe(rt.originalEvidenceId)" role-label="原请求 / 失败响应" />
          <p class="immutable-note" data-testid="original-immutable-note">
            原 <strong>HTTP 200 + 整页 HTML</strong> 判定为失败并永久留档；后一笔实际 JavaScript 成功
            <strong>不会</strong>把这笔 200 HTML 自动变成「原来就验证通过」。
          </p>
        </section>

        <!-- 同一次复测跨的多个响应 -->
        <section class="span-block" data-testid="review-retest-span">
          <h6>② 同一次复测跨的响应（{{ rt.responseEvidenceIds.length }} 笔，重复提交不新增原请求）</h6>
          <ul class="span-list">
            <li v-for="eid in rt.responseEvidenceIds" :key="eid">
              <button class="link" type="button" @click="scrollToEvidence(eid)">
                {{ eid }} · {{ VERDICT_SHORT_LABELS[evidenceByIdSafe(eid)?.verdict ?? 'unknown'] }}
                <template v-if="eid === rt.originalEvidenceId">（原申请依据）</template>
                <template v-else-if="rt.approval?.approvedEvidenceId === eid">（批准范围）</template>
              </button>
            </li>
          </ul>
        </section>

        <!-- 批准范围：必须与原记录分别看得见 -->
        <section v-if="rt.approval" class="scope-block approval-block" data-testid="review-approval-scope-block">
          <h6>③ 批准范围 —— 捆包复核人批准用这笔 JavaScript 响应复测</h6>
          <AtlasEvidenceMini :ev="evidenceByIdSafe(rt.approval.approvedEvidenceId)" role-label="批准使用的真实 JavaScript 响应" />
          <dl class="approval-meta" data-testid="review-approval-meta">
            <dt>批准人（重开后仍可辨认）</dt>
            <dd data-testid="review-approval-approver">
              <strong>{{ rt.approval.approver }}</strong>（{{ rt.approval.approverRole }}）
            </dd>
            <dt>批准时间</dt>
            <dd>{{ rt.approval.approvedAt }}</dd>
            <dt>原发行分片核对</dt>
            <dd :data-testid="`approval-original-check-${rt.id}`">
              {{ rt.approval.confirmedOriginalShard ? '已确认实际恢复的是原发行的分片' : '复核人未确认与原发行分片一致' }}
            </dd>
            <dt>批准范围说明</dt>
            <dd class="scope-text" data-testid="review-approval-scope-text">{{ rt.approval.scope }}</dd>
            <dt v-if="rt.approval.comment">复核意见</dt>
            <dd v-if="rt.approval.comment">{{ rt.approval.comment }}</dd>
          </dl>
        </section>

        <!-- 待批准：复核人操作区 -->
        <section v-else class="approval-form" data-testid="review-approval-form" :data-retest-id="rt.id">
          <h6>③ 捆包复核人批准（选择本次批准范围对应的真实 JavaScript 响应）</h6>
          <div class="approval-form-row">
            <label>
              复核人账号
              <input v-model="approverDraft" data-testid="review-approver-input" placeholder="wangwu" />
            </label>
            <label>
              复核角色
              <input v-model="approverRoleDraft" data-testid="review-approver-role-input" placeholder="捆包复核人" />
            </label>
            <label class="grow">
              批准的 JavaScript 响应
              <select v-model="targetDraft[rt.id]" data-testid="review-approval-evidence-select">
                <option v-for="ev in jsList" :key="ev.id" :value="ev.id">
                  {{ ev.id }} · {{ ev.status }} · {{ ev.contentType }} · {{ ev.isOriginalShard ? '原发行分片' : '非原分片' }}
                </option>
              </select>
            </label>
          </div>
          <label class="confirm-check">
            <input type="checkbox" v-model="confirmOriginalDraft" data-testid="review-confirm-original" />
            我已确认实际恢复的就是原发行的分片，并批准用这笔 JavaScript 响应做复测
          </label>
          <div class="approval-form-actions">
            <button class="btn primary" type="button" :data-testid="`review-approve-button-${rt.id}`" @click="approve(rt.id)">
              批准用该 JavaScript 响应复测
            </button>
            <button class="btn ghost" type="button" :data-testid="`review-disqualify-button-${rt.id}`" @click="disqualify(rt.id)">
              判定原申请已失去资格
            </button>
          </div>
        </section>

        <!-- 失效 / 重新开单分支 -->
        <section v-if="rt.eligibility === 'disqualified'" class="disqualified-block" data-testid="review-disqualified-block">
          <p>
            原 MIME 错误的那一次复测所依据的是先前失败响应；重新打开后，
            {{ rt.approval ? `仍可辨认批准人 ${rt.approval.approver} 对 ${rt.approval.approvedEvidenceId} 的批准` : '该申请没有覆盖当前已恢复真资源的批准' }}。
            若原申请不能继续，<strong>原申请已失去资格，须给这次真资源重新开单</strong>。
          </p>
          <label v-if="jsList.length" class="new-order-row">
            为真实资源选择依据：
            <select v-model="newOrderTarget[rt.id]" data-testid="review-new-order-evidence-select">
              <option v-for="ev in jsList" :key="ev.id" :value="ev.id">{{ ev.id }} · {{ ev.url }}（{{ VERDICT_SHORT_LABELS[ev.verdict] }}）</option>
            </select>
            <button class="btn primary" type="button" :data-testid="`review-new-order-button-${rt.id}`" @click="newOrder(rt.id)">
              为这次真资源重新开单
            </button>
          </label>
          <p v-else class="text-warn">当前还没有采集到真实 JavaScript 响应；请先在图册页点击「查看沿线剖面」或使用上方探测按钮。</p>
        </section>

        <details class="rt-history" data-testid="review-retest-history">
          <summary>流转记录（{{ rt.history.length }}）</summary>
          <ul>
            <li v-for="(item, idx) in rt.history" :key="idx">
              <span class="hist-at">{{ item.at }}</span>
              <strong>{{ item.action }}</strong>
              <span class="hist-actor">{{ item.actor }}</span>
              <span class="hist-detail">{{ item.detail }}</span>
            </li>
          </ul>
        </details>
      </article>
    </div>

    <p class="arp-footnote">
      证据与流转记录保存在浏览器 localStorage（<code>perf-profile-desk:atlas-review:v1</code>），刷新或重开工作台仍在；
      图册页与本清单同源共享。恢复后新打开的图册仍只在点击「查看沿线剖面」时才请求并传输 profile.js 分片。
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import AtlasEvidenceMini from '@/views/AtlasEvidenceMini.vue'
import {
  loadReviewState,
  reloadReviewState,
  resetReviewState,
  saveReviewState,
  type ResponseEvidence,
  type AtlasReviewState,
} from '@/data/atlas-review'
import {
  BODY_KIND_LABELS,
  VERDICT_SHORT_LABELS,
  approveRetest,
  captureResourceEvidence,
  disqualifyRetest,
  eligibilityLabel,
  evidenceById,
  jsEvidence,
  openNewOrder,
  reconcileReviewState,
  shortFingerprint,
  submitRetest,
  upsertEvidence,
  type WorkflowResult,
} from '@/domain/atlas'

const route = useRoute()

const state = ref<AtlasReviewState>(loadReviewState())
const notice = ref('')
const errorMessage = ref('')
const probing = ref(false)
const focused = ref(false)
const highlightRtId = ref<string | null>(null)

const approverDraft = ref(state.value.atlas.reviewer)
const approverRoleDraft = ref(state.value.atlas.reviewerRole)
const confirmOriginalDraft = ref(true)
const targetDraft = reactive<Record<string, string>>({})
const newOrderTarget = reactive<Record<string, string>>({})

const sortedEvidence = computed(() =>
  [...state.value.evidence].sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)),
)
const sortedRetests = computed(() =>
  [...state.value.retests].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)),
)
const failureList = computed(() => state.value.evidence.filter((ev) => ev.verdict !== 'verified-js'))
const jsList = computed(() => jsEvidence(state.value))
const approvedCount = computed(() => state.value.retests.filter((rt) => rt.approval).length)

function evidenceByIdSafe(id: string): ResponseEvidence | undefined {
  return evidenceById(state.value, id)
}

function linkedRetest(evidenceId: string) {
  return state.value.retests.find(
    (rt) => rt.originalEvidenceId === evidenceId || rt.responseEvidenceIds.includes(evidenceId),
  )
}

function sourceLabel(source: ResponseEvidence['source']): string {
  if (source === 'atlas-click') return '图册点击采集'
  if (source === 'workbench-probe') return '工作台探测'
  return '历史播种材料'
}

function flash(message: string, isError = false) {
  if (isError) {
    errorMessage.value = message
    notice.value = ''
  } else {
    notice.value = message
    errorMessage.value = ''
  }
}

function persist(): void {
  saveReviewState(state.value)
  syncDrafts()
}

function syncDrafts(): void {
  approverDraft.value = state.value.atlas.reviewer
  approverRoleDraft.value = state.value.atlas.reviewerRole
  for (const rt of state.value.retests) {
    if (rt.approval) continue
    if (!targetDraft[rt.id]) {
      const candidates = rt.responseEvidenceIds
        .map((id) => evidenceById(state.value, id))
        .filter((ev): ev is ResponseEvidence => !!ev && ev.verdict === 'verified-js')
      const preferred = candidates.find((ev) => ev.isOriginalShard) ?? candidates[candidates.length - 1] ?? jsList.value.find((ev) => ev.isOriginalShard) ?? jsList.value[jsList.value.length - 1]
      if (preferred) targetDraft[rt.id] = preferred.id
    }
    if (!newOrderTarget[rt.id] && jsList.value.length) {
      newOrderTarget[rt.id] = (jsList.value.find((ev) => ev.isOriginalShard) ?? jsList.value[jsList.value.length - 1]).id
    }
  }
}

function submitFromEvidence(evidenceId: string): void {
  const result = submitRetest(state.value, evidenceId, state.value.atlas.publisher)
  if (!result.ok) {
    flash(result.message, true)
    return
  }
  persist()
  flash(result.message)
  if (result.retest) scrollToRetest(result.retest.id)
}

function approve(retestId: string): void {
  const evidenceId = targetDraft[retestId]
  if (!evidenceId) {
    flash('请先选择批准范围对应的 JavaScript 响应证据。', true)
    return
  }
  const result: WorkflowResult = approveRetest(state.value, retestId, {
    approver: approverDraft.value,
    approverRole: approverRoleDraft.value,
    approvedEvidenceId: evidenceId,
    confirmedOriginalShard: confirmOriginalDraft.value,
  })
  if (!result.ok) {
    flash(result.message, true)
    return
  }
  persist()
  flash(result.message)
}

function disqualify(retestId: string): void {
  if (!window.confirm('确认将该原复测申请判定为失去资格？旧记录会保留，可随后为真实资源重新开单。')) return
  const result = disqualifyRetest(state.value, retestId, approverDraft.value || state.value.atlas.reviewer)
  if (!result.ok) {
    flash(result.message, true)
    return
  }
  persist()
  flash(result.message)
}

function newOrder(retestId: string): void {
  const jsId = newOrderTarget[retestId]
  if (!jsId) {
    flash('请选择一笔真实 JavaScript 响应作为新单依据。', true)
    return
  }
  const result = openNewOrder(state.value, retestId, jsId, state.value.atlas.publisher)
  if (!result.ok) {
    flash(result.message, true)
    return
  }
  persist()
  flash(result.message)
  if (result.retest) scrollToRetest(result.retest.id)
}

function newOrderFromEvidence(evidenceId: string): void {
  // 从一笔 JS 证据直接为最近一个失效/旧申请开新单；没有旧申请时提示走提交链路。
  const old = [...state.value.retests].reverse().find((rt) => rt.eligibility === 'disqualified')
  if (!old) {
    flash('该 JavaScript 证据已是真实资源；如需开复测单，请在对应失败记录上点「从该失败记录提交复测」后由复核人批准。', true)
    return
  }
  newOrderTarget[old.id] = evidenceId
  newOrder(old.id)
}

async function probeCurrent(): Promise<void> {
  probing.value = true
  flash('正在按实际请求采集 /profile.js 的状态码、MIME 与响应体…')
  try {
    const evidence = await captureResourceEvidence(state.value.atlas.resourceUrl, 'workbench-probe', state.value.atlas)
    const result = upsertEvidence(state.value, evidence)
    reconcileReviewState(state.value)
    persist()
    flash(
      result.duplicated
        ? `该实际响应与已有证据 ${result.evidence.id} 一致，已累加观测次数，没有新增证据行或原请求。判定：${VERDICT_SHORT_LABELS[result.evidence.verdict]}。`
        : `已采集新的实际响应证据 ${result.evidence.id}：${VERDICT_SHORT_LABELS[result.evidence.verdict]}。${result.evidence.reason}`,
    )
  } catch (error) {
    flash(error instanceof Error ? error.message : '探测当前资源响应失败', true)
  } finally {
    probing.value = false
  }
}

function resetReview(): void {
  if (!window.confirm('确认重置图册复核材料为初始业务现场？你在本机产生的证据与流转会被清除。')) return
  state.value = resetReviewState()
  syncDrafts()
  flash('复核材料已重置为初始业务现场（EV-0001 失败记录 / EV-0002 恢复响应 / RT-0001 已批准）。')
}

function scrollToEvidence(evidenceId: string): void {
  const el = document.querySelector(`[data-evidence-id="${CSS.escape(evidenceId)}"]`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

function scrollToRetest(retestId: string): void {
  highlightRtId.value = retestId
  requestAnimationFrame(() => {
    document.getElementById(`retest-${retestId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
  window.setTimeout(() => {
    if (highlightRtId.value === retestId) highlightRtId.value = null
  }, 2400)
}

function focusFromRoute(): void {
  const wantsFocus = route.hash === '#atlas-review' || route.query.focus === 'atlas-review'
  const retestId = typeof route.query.retest === 'string' ? route.query.retest : null
  if (!wantsFocus && !retestId) return
  focused.value = true
  requestAnimationFrame(() => {
    document.getElementById('atlas-review-checklist')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    if (retestId) scrollToRetest(retestId)
  })
  window.setTimeout(() => { focused.value = false }, 3000)
}

function onStorage(event: StorageEvent): void {
  if (event.key !== 'perf-profile-desk:atlas-review:v1') return
  state.value = reloadReviewState()
  syncDrafts()
}

onMounted(() => {
  const changed = reconcileReviewState(state.value)
  if (changed) saveReviewState(state.value)
  syncDrafts()
  window.addEventListener('storage', onStorage)
  focusFromRoute()
})

onUnmounted(() => {
  window.removeEventListener('storage', onStorage)
})

watch(
  () => [route.hash, route.query.focus, route.query.retest],
  () => focusFromRoute(),
)
</script>

<style scoped>
.atlas-review-panel {
  background: #fff;
  border: 1px solid #cfdbd5;
  border-radius: 12px;
  padding: 18px 20px;
  margin: 16px 0 22px;
  box-shadow: 0 1px 3px rgb(23 60 50 / 8%);
  scroll-margin-top: 12px;
}
.atlas-review-panel.is-focused {
  outline: 3px solid #ab6e29;
  outline-offset: 4px;
}
.arp-header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  align-items: flex-start;
}
.arp-heading h3 {
  margin: 0 0 6px;
  font-size: 19px;
  color: #163e32;
}
.arp-sub {
  margin: 0 0 6px;
  font-size: 13px;
  color: #50665e;
  line-height: 1.7;
}
.arp-parity {
  margin: 0;
  font-size: 12.5px;
  color: #163e32;
  background: #e6ede7;
  border-radius: 6px;
  padding: 8px 10px;
  display: inline-flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.sync-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #1f9d6b;
  display: inline-block;
  flex: none;
}
.arp-tools {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.arp-tools .btn {
  min-height: 38px;
  font-size: 13px;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
}
.arp-notice {
  margin: 12px 0 0;
  padding: 9px 12px;
  background: #eef6ff;
  border: 1px solid #b9d6f5;
  border-radius: 8px;
  color: #14487a;
  font-size: 13px;
  line-height: 1.6;
}
.arp-error {
  margin: 12px 0 0;
  padding: 9px 12px;
  background: #fef3f2;
  border: 1px solid #f3c2bd;
  border-radius: 8px;
  color: #b42318;
  font-size: 13px;
  line-height: 1.6;
}
.checklist-summary {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 14px 0 6px;
  padding: 0;
}
.checklist-summary li {
  background: #f2f5f0;
  border: 1px solid #cfdbd5;
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 13px;
  color: #344e40;
}
.checklist-summary strong {
  font-size: 15px;
  margin-left: 4px;
}
.text-bad { color: #b42318; }
.text-ok { color: #157347; }
.text-warn { color: #9a6700; }
.block-title {
  font-size: 15px;
  color: #163e32;
  margin: 20px 0 10px;
  padding-left: 10px;
  border-left: 4px solid #708c70;
}
.evidence-list, .retest-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.evidence-card, .retest-card {
  border: 1px solid #cfdbd5;
  border-radius: 10px;
  padding: 14px 16px;
  background: #fcfdfc;
}
.evidence-card.verdict-html-fallback-200,
.evidence-card.verdict-mime-mismatch,
.evidence-card.verdict-network-error {
  border-left: 5px solid #d92d20;
  background: #fffafa;
}
.evidence-card.verdict-verified-js {
  border-left: 5px solid #1f9d6b;
  background: #f7fdf9;
}
.ev-head, .rt-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.ev-id {
  font-family: 'IBM Plex Mono', monospace;
  font-weight: 700;
  color: #163e32;
  font-size: 13px;
}
.ev-time, .ev-source {
  font-size: 12px;
  color: #50665e;
}
.verdict-badge, .rt-status-badge {
  display: inline-block;
  font-size: 12px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
  white-space: nowrap;
}
.badge-html-fallback-200, .badge-mime-mismatch, .badge-network-error {
  background: #fee4e2;
  color: #b42318;
}
.badge-verified-js {
  background: #d1fadf;
  color: #067647;
}
.badge-unknown {
  background: #e4e7ec;
  color: #475467;
}
.rt-status-badge.rt-status-已批准 { background: #d1fadf; color: #067647; }
.rt-status-badge.rt-status-已提交, .rt-status-badge.rt-status-待复核 { background: #fef0c7; color: #9a6700; }
.rt-status-badge.rt-status-已失效, .rt-status-badge.rt-status-已重新开单 { background: #fee4e2; color: #b42318; }
.rt-status-badge.rt-status-已驳回 { background: #fee4e2; color: #b42318; }
.eligibility {
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 6px;
}
.elig-active { background: #e6f4ea; color: #157347; border: 1px solid #aedcc0; }
.elig-pending { background: #fff7e6; color: #9a6700; border: 1px solid #f0d9a8; }
.elig-disqualified { background: #fdecea; color: #b42318; border: 1px solid #f3c2bd; }
.ev-grid, .mini-grid, .approval-meta {
  display: grid;
  grid-template-columns: 130px 1fr;
  gap: 4px 12px;
  margin: 0 0 8px;
}
.ev-grid dt, .mini-grid dt, .approval-meta dt {
  font-size: 12px;
  color: #50665e;
  padding-top: 2px;
}
.ev-grid dd, .mini-grid dd, .approval-meta dd {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  word-break: break-all;
}
.mono, code {
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 12.5px;
}
.method {
  font-size: 11px;
  background: #e6ede7;
  border-radius: 4px;
  padding: 1px 6px;
  margin-left: 6px;
  color: #344e40;
}
.ev-reason {
  margin: 6px 0;
  font-size: 13px;
  line-height: 1.7;
  color: #344e40;
}
.body-preview {
  background: #1e293b;
  color: #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 11.5px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 150px;
  overflow: auto;
  margin: 8px 0;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
}
.import-error {
  margin: 8px 0;
  padding: 8px 10px;
  background: #fef3f2;
  border: 1px dashed #e08a80;
  border-radius: 8px;
  color: #912018;
  font-size: 12.5px;
  line-height: 1.6;
}
.ev-note { margin: 6px 0 0; font-size: 12.5px; color: #50665e; }
.ev-actions { margin-top: 10px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.linked-rt { font-size: 12.5px; color: #50665e; }
.retest-card.rt-highlight {
  box-shadow: 0 0 0 3px #ab6e29;
}
.rt-head h5 { margin: 0; font-size: 16px; color: #163e32; }
.rt-meta { font-size: 12.5px; color: #50665e; line-height: 1.8; margin: 4px 0 12px; }
.scope-block, .span-block, .approval-form, .disqualified-block {
  border-radius: 10px;
  padding: 12px 14px;
  margin: 10px 0;
}
.original-block {
  background: #fff7f6;
  border: 1px solid #f3c2bd;
}
.approval-block {
  background: #f4fbf7;
  border: 1px solid #aedcc0;
}
.span-block {
  background: #f8fafc;
  border: 1px solid #cfdbd5;
}
.scope-block h6, .span-block h6, .approval-form h6 {
  margin: 0 0 10px;
  font-size: 13.5px;
  color: #163e32;
}
.immutable-note {
  margin: 10px 0 0;
  font-size: 12.5px;
  color: #912018;
  line-height: 1.7;
}
.span-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
.span-list .link { font-size: 12.5px; text-align: left; }
.mini-evidence {
  border: 1px solid #cfdbd5;
  border-radius: 8px;
  padding: 10px 12px;
  background: #fff;
}
.mini-evidence.verdict-html-fallback-200,
.mini-evidence.verdict-mime-mismatch { border-left: 4px solid #d92d20; }
.mini-evidence.verdict-verified-js { border-left: 4px solid #1f9d6b; }
.mini-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 6px; }
.mini-role { font-size: 12px; color: #50665e; }
.mini-grid { grid-template-columns: 96px 1fr; margin-bottom: 6px; }
.scope-text { line-height: 1.7; }
.approval-form {
  background: #f2f5f0;
  border: 1px dashed #708c70;
}
.approval-form-row {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  align-items: flex-end;
}
.approval-form-row label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: #50665e;
}
.approval-form-row label.grow { flex: 1; min-width: 260px; }
.approval-form-row input, .approval-form-row select, .new-order-row select {
  min-height: 38px;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 6px 10px;
  font: inherit;
  background: #fff;
}
.confirm-check {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin: 12px 0;
  font-size: 13px;
  color: #344e40;
  line-height: 1.6;
}
.confirm-check input { margin-top: 3px; }
.approval-form-actions { display: flex; gap: 10px; flex-wrap: wrap; }
.disqualified-block {
  background: #fdecea;
  border: 1px solid #f3c2bd;
}
.disqualified-block p { margin: 0 0 10px; font-size: 13px; color: #912018; line-height: 1.7; }
.new-order-row {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  font-size: 13px;
  color: #912018;
}
.rt-history {
  margin-top: 10px;
  border-top: 1px dashed #cfdbd5;
  padding-top: 8px;
  font-size: 12.5px;
}
.rt-history summary { cursor: pointer; color: #344e40; font-weight: 600; }
.rt-history ul { list-style: none; padding: 8px 0 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
.rt-history li { line-height: 1.7; color: #50665e; }
.hist-at { font-family: monospace; margin-right: 8px; color: #7a8a82; }
.hist-actor { margin: 0 8px; color: #163e32; }
.hist-detail { display: block; }
.arp-footnote {
  margin: 16px 0 0;
  font-size: 12px;
  color: #50665e;
  line-height: 1.7;
}
@media (max-width: 720px) {
  .ev-grid, .mini-grid, .approval-meta { grid-template-columns: 1fr; gap: 0; }
  .ev-grid dt, .mini-grid dt, .approval-meta dt { margin-top: 6px; }
}
</style>
