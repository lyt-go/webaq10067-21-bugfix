# 性能剖析分析台

登记性能剖析剖面，核对操作前后的资源传输时间序列及脚本加载差异。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 剖析剖面 | `profile` | 剖析剖面 | 剖面名称、采集时刻、页面URL |
| 资源捆包 | `bundle` | 资源捆包 | 捆包名称、文件数量、总体积 |
| 拆包分片 | `chunk` | 拆包分片 | 分片编号、所属捆包、分片尺寸 |
| 加载时序 | `waterfall` | 加载时序 | 请求编号、资源路径、耗时毫秒 |
| 脚本开销 | `scriptcost` | 脚本开销 | 脚本路径、解析耗时、执行耗时 |
| 布局偏移 | `layout` | 布局偏移 | 偏移分数、触发元素、记录时刻 |
| 绘制事件 | `paint` | 绘制事件 | 事件类型、涉及元素、发生时刻 |
| 缓存策略 | `cache` | 缓存策略 | 资源路径、缓存命中、过期策略 |
| 预加载项 | `prefetch` | 预加载项 | 目标路径、预载策略、触发时机 |
| 字体加载 | `font` | 字体加载 | 字体名称、文件格式、加载耗时 |
| 图片加载 | `image` | 图片加载 | 图片路径、原始尺寸、压缩比 |
| 三方脚本 | `thirdparty` | 三方脚本 | 脚本来源、注入方式、加载后果 |
| DOM节点 | `dom` | DOM节点 | 节点标签、子节点数、渲染时刻 |
| 懒加载项 | `lazy` | 懒加载项 | 组件路径、可见阈值、触发滚动 |
| 摇树结果 | `tree` | 摇树结果 | 入口模块、移除导出、回收体积 |
| 性能报告 | `report` | 性能报告 | 报告标题、覆盖版本、生成时刻 |
| 性能基线 | `baseline` | 性能基线 | 基线版本、测量指标、基线数值 |
| 对比分析 | `compare` | 对比分析 | 基准剖面、目标剖面、差异比率 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `perf-profile-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 现场路线图册与资源复核链路

- `frontend/desk.html` 是独立的「现场路线图册」页（Vite 多页入口之一），
  `frontend/desk.js` 只在点击「查看沿线剖面」时才动态加载根目录的真实分片
  `frontend/profile.js`；打开图册本身不传输分片。
- 图册按**实际响应证据**判定资源：HTTP 状态码 + `Content-Type`（模块 MIME）+
  响应体 sniff（整页 HTML / JS 模块）+ 原发行分片签名。HTTP 200 但返回整页 HTML
  的预览兜底会被判为失败，并保留浏览器原生 MIME 错误作为旁证。
- 证据与复测/批准材料写在与工作台共享的 localStorage 键
  `perf-profile-desk:atlas-review:v1`（结构见 `frontend/src/data/atlas-review.ts`，
  规则见 `frontend/src/domain/atlas.ts`）。
- 工作台「资源捆包」页（`/bundle#atlas-review`，侧栏「图册复核清单」，
  兼容深链 `/atlas-review`）渲染「图册资源复核清单」：
  - 清单与图册失败面板读取同一批证据，编号与判定一致；
  - 复测申请从旧失败记录提交，按 `retest:<证据id>` 幂等，重复提交不新增申请或原请求；
    同一次复测可跨多笔响应；
  - 原申请永久钉住先前失败响应（`originalEvidenceId`），复核人批准范围单独指向一笔
    真实 JavaScript 响应（`approval.approvedEvidenceId` + 批准人身份），两块分别可见；
    后一笔 JS 成功不会把旧的 200-HTML 记录改写为「原已验证通过」；
  - 刷新/重开后批准人与批准范围仍在；原申请失效时可「为这次真资源重新开单」，
    旧单保留可查。
- `vite.config.ts` 中的深链守卫把 `/profile` 等已登记工作台路径在 dev 中间件层
  改写为 `/index.html`，避免根目录 `profile.js` 被 Vite 的无扩展名 JS 解析抢占
  `/profile` 深链；`/profile.js` 原地址不受影响。
