<template>
  <div
    class="mini-evidence"
    :class="ev ? `verdict-${ev.verdict}` : 'missing'"
    :data-testid="ev ? `evidence-mini-${ev.id}` : 'evidence-mini-missing'"
  >
    <div class="mini-head">
      <span v-if="ev" class="ev-id">{{ ev.id }}</span>
      <span v-if="ev" class="verdict-badge" :class="`badge-${ev.verdict}`">
        {{ VERDICT_SHORT_LABELS[ev.verdict] }}
      </span>
      <span class="mini-role">{{ roleLabel }}</span>
    </div>
    <dl v-if="ev" class="mini-grid">
      <dt>请求地址</dt>
      <dd class="mono">{{ ev.url }}（GET）</dd>
      <dt>HTTP 状态</dt>
      <dd>{{ ev.status === null ? '无响应（网络错误）' : `${ev.status} ${ev.statusText}` }}</dd>
      <dt>Content-Type</dt>
      <dd class="mono">{{ ev.contentType || '（响应未提供）' }}</dd>
      <dt>响应体</dt>
      <dd>{{ BODY_KIND_LABELS[ev.bodyKind] }} · {{ ev.bodyBytes }} 字节 · 指纹 {{ shortFingerprint(ev.bodySha256) }}</dd>
      <dt>采集时间</dt>
      <dd>{{ ev.requestedAt }}</dd>
      <dt>原发行分片</dt>
      <dd>
        <span v-if="ev.isOriginalShard" class="text-ok">一致（北坡 / 山脊 / 东谷 + renderProfile）</span>
        <span v-else-if="ev.verdict === 'verified-js'" class="text-warn">是 JS 模块，但签名不一致</span>
        <span v-else class="text-bad">否：不是原发行 JavaScript 分片</span>
      </dd>
    </dl>
    <p v-if="ev" class="ev-reason">{{ ev.reason }}</p>
    <p v-if="ev?.importError" class="import-error">
      <strong>浏览器实际报错：</strong>{{ ev.importError }}
    </p>
    <p v-if="!ev" class="missing-text">关联的响应证据缺失，请检查复核数据。</p>
  </div>
</template>

<script setup lang="ts">
import type { ResponseEvidence } from '@/data/atlas-review'
import { BODY_KIND_LABELS, VERDICT_SHORT_LABELS, shortFingerprint } from '@/domain/atlas'

defineProps<{
  ev: ResponseEvidence | undefined
  roleLabel: string
}>()
</script>

<style scoped>
.mini-evidence {
  border: 1px solid #cfdbd5;
  border-radius: 8px;
  padding: 10px 12px;
  background: #fff;
}
.mini-evidence.verdict-html-fallback-200,
.mini-evidence.verdict-mime-mismatch,
.mini-evidence.verdict-network-error {
  border-left: 4px solid #d92d20;
  background: #fffafa;
}
.mini-evidence.verdict-verified-js {
  border-left: 4px solid #1f9d6b;
  background: #f7fdf9;
}
.mini-head {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.ev-id {
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-weight: 700;
  color: #163e32;
  font-size: 13px;
}
.verdict-badge {
  display: inline-block;
  font-size: 12px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
}
.badge-html-fallback-200,
.badge-mime-mismatch,
.badge-network-error {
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
.mini-role {
  font-size: 12px;
  color: #50665e;
}
.mini-grid {
  display: grid;
  grid-template-columns: 96px 1fr;
  gap: 4px 12px;
  margin: 0 0 6px;
}
.mini-grid dt {
  font-size: 12px;
  color: #50665e;
  padding-top: 2px;
}
.mini-grid dd {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  word-break: break-all;
}
.mono {
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 12px;
}
.ev-reason {
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.7;
  color: #344e40;
}
.import-error {
  margin: 8px 0 0;
  padding: 8px 10px;
  background: #fef3f2;
  border: 1px dashed #e08a80;
  border-radius: 8px;
  color: #912018;
  font-size: 12px;
  line-height: 1.6;
}
.text-bad { color: #b42318; }
.text-ok { color: #157347; }
.text-warn { color: #9a6700; }
.missing-text { font-size: 12.5px; color: #b42318; margin: 4px 0 0; }
</style>
