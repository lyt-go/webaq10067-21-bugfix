import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

// 各页面从本地数据服务读取记录，入口位于 src/api/local-service.ts。

// 既有工作台深链（src/data/modules.ts 中登记的全部模块键 + 图册复核兼容入口）。
// 现场图册的真实分片恰好位于工程根目录 profile.js：Vite dev 会把无扩展名的 /profile
// 当作 JS 请求并解析到 profile.js（isJSRequest 对无扩展名 URL 一律放行），
// 从而抢占工作台 /profile 深链。这里在 Vite 内部中间件之前把这些深链显式改写到
// /index.html，保证工作台路由正常挂载；而 /profile.js 原 .js 地址仍由图册点击加载。
const WORKBENCH_DEEP_LINK_PATHS = new Set([
  '/',
  '/atlas-review',
  '/overview',
  '/profile',
  '/bundle',
  '/chunk',
  '/waterfall',
  '/scriptcost',
  '/layout',
  '/paint',
  '/cache',
  '/prefetch',
  '/font',
  '/image',
  '/thirdparty',
  '/dom',
  '/lazy',
  '/tree',
  '/report',
  '/baseline',
  '/compare',
])

function workbenchDeepLinkPlugin(): Plugin {
  const guard = (server: { middlewares: { use: (fn: unknown) => void } }) => {
    server.middlewares.use((req: { method?: string; url?: string }, res: unknown, next: () => void) => {
      try {
        if (req.method === 'GET' || req.method === 'HEAD') {
          const parsed = new URL(req.url || '/', 'http://workbench.local')
          const pathname = decodeURIComponent(parsed.pathname)
          if (WORKBENCH_DEEP_LINK_PATHS.has(pathname)) {
            req.url = `/index.html${parsed.search || ''}`
          }
        }
      } catch {
        // 解析失败时交给后续中间件处理
      }
      next()
    })
  }
  return {
    name: 'workbench-deep-link-compat',
    configureServer: guard as Plugin['configureServer'],
    configurePreviewServer: guard as Plugin['configurePreviewServer'],
  }
}

export default defineConfig({
  plugins: [vue(), workbenchDeepLinkPlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // 关掉自动打开页面：起服务时只打印地址，不拉起浏览器
    open: false,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    rollupOptions: { input: { app: 'index.html', desk: 'desk.html' } },
    sourcemap: false,
  },
})
