import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    // 图册复核深链兼容：旧链接 /atlas-review 统一落到资源捆包页的复核清单锚点。
    { path: '/atlas-review', redirect: { path: '/bundle', hash: '#atlas-review' } },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
