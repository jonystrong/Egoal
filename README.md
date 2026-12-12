<<<<<<< HEAD
# Eagoal-EMS 前端开发手册

> 本文档基于当前工作区源码逐文件分析编写，面向新加入项目的开发者，说明工程结构、各目录/模块的职责、页面与路由的映射关系、公共基础设施的使用方式，以及当前已知的待办与问题。
>
> 分析时间：2026-12-01

---

## 1. 项目概览

### 1.1 项目定位

Eagoal-EMS 是一套**能源管理系统（Energy Management System）大屏前端**，采用 Vue 3 + TypeScript + Vite 的单页应用（SPA），由 create-vue 模板演进而来。整体视觉为"工业互联网指挥中心"风格：深墨蓝底 + 青绿能量流 + 琥珀告警，全局支持亮/暗主题和中英文切换。

### 1.2 技术栈

| 分类 | 技术 | 版本 | 用途 |
| --- | --- | --- | --- |
| 框架 | Vue 3 | ^3.5.42 | `<script setup lang="ts">` 组合式 API |
| 构建 | Vite | ^8.2.2 | 开发服务器、代理、构建 |
| 语言 | TypeScript | ~6.0.0 | `vue-tsc --build` 类型检查 |
| 路由 | vue-router | ^5.3.1 | History 模式，4 个业务路由 |
| 状态 | Pinia | ^4.0.3 | setup-store 语法 |
| UI 库 | Element Plus | ^2.14.8 | 按需自动引入 + 全局暗色皮肤 |
| 图表 | ECharts | ^6.1.0 | 统一由 `EChart.vue` 封装 |
| 国际化 | vue-i18n | ^11.4.23 | 中文/英文，注册表驱动扩展 |
| HTTP | axios | ^1.21.1 | `utils/request.ts` 企业级封装 |
| 实时 | 原生 WebSocket | — | `utils/websocket.ts` 连接管理器（已就绪，待接线） |
| 样式 | SCSS (sass-embedded) | ^1.108.2 | 全局令牌 + 命名空间样式 |
| 测试 | Vitest + @vue/test-utils | ^4.1.11 | jsdom 环境，7 个测试文件 |
| 规范 | ESLint + oxlint + Prettier | — | 无分号、单引号、行宽 100 |
| 包管理 | pnpm | — | Node `^22.18.0 \|\| >=24.12.0` |

### 1.3 快速开始

```bash
pnpm install          # 安装依赖
pnpm dev              # 启动开发服务器（端口 5173，自动打开浏览器）
pnpm type-check       # vue-tsc 类型检查
pnpm build            # 类型检查 + 生产构建（并行）
pnpm test:unit        # 单元测试（watch 模式）
pnpm lint             # oxlint --fix → eslint --fix --cache
pnpm format           # prettier 格式化 src/
```

**后端联调**：`vite.config.ts` 将 `/api` 代理到 `http://172.16.60.243:8082`（可在 `vite.config.ts:7` 的 `baseUrl` 修改）。`.env.development` 定义 `VITE_API_BASEURL = /api`；`.env.production` 目前只定义 `VITE_APP_ENV`，接口路径等需按部署情况补充。

**环境切换**：`.env.[mode]` 的 `VITE_APP_ENV`（`development` / `production`，统一读取于 `utils/env.ts`）决定 EMS 点击能量柜进入 ESS 的方式——生产环境按柜体 IP 整页重载，开发环境走 SPA 路由跳转。本地联调生产逻辑：把 `.env.development` 的值改为 `production` 后重启 dev server。

---

## 2. 工程目录结构总览

```
Eagoal-EMS/
├── index.html                    # HTML 入口：首屏主题预置（防闪烁）、挂载点 #app
├── package.json                  # 依赖与脚本
├── vite.config.ts                # Vite 主配置：端口/代理/别名/插件聚合
├── tsconfig*.json                # TS 配置（app / node / vitest），@ → src 别名
├── .env.development              # 开发环境变量：VITE_API_BASEURL=/api、VITE_APP_ENV=development
├── .env.production               # 生产环境变量：VITE_APP_ENV=production
├── auto-imports.d.ts             # 自动导入 API 的声明文件（自动生成）
├── components.d.ts               # 自动注册组件的声明文件（自动生成）
├── CLAUDE.md / README.md         # 工程说明（CLAUDE.md 部分内容已过时，见 §11）
├── public/
│   └── favicon.ico               # 站点图标
├── dist/                         # 构建产物（提交忽略）
├── vite/                         # ★ Vite 插件按模块拆分
│   └── plugins/
│       ├── index.ts              # 插件聚合入口，vite.config.ts 只调此函数
│       ├── vue.ts                # @vitejs/plugin-vue + vue-jsx
│       ├── auto-import.ts        # Element Plus API（ElMessage 等）自动导入
│       ├── components.ts         # Element Plus 组件按需自动注册
│       ├── setup-extend.ts       # 支持 <script setup name="...">
│       ├── svg-icon.ts           # SVG 雪碧图：src/assets/icons/svg → icon-[dir]-[name]
│       ├── dev-tools.ts          # Vue DevTools（仅开发环境）
│       └── compression.ts        # gzip/brotli 构建压缩（VITE_BUILD_COMPRESS 控制）
└── src/
    ├── main.ts                   # ★ 应用入口：全局样式、Pinia、Router、i18n、主题
    ├── App.vue                   # 根组件：仅 <RouterView />
    ├── api/                      # ★ 接口层：按业务模块组织，统一经 utils/request
    │   ├── test.ts               # 演示设备接口 + MOCK_DEVICES（8 台）
    │   ├── trend.ts              # 趋势数据源契约：模拟源 / WebSocket 源
    │   ├── deviceSetting/
    │   │   └── index.ts          # GET /findDeviceMsg + DeviceMsg/Task/Point 类型
    │   └── __tests__/trend.spec.ts
    ├── assets/
    │   ├── img/                  # SVG 背景素材（kpi-bg.svg / panel.svg）+ logo.png
    │   └── styles/               # ★ 全局样式层（index.scss 统一 @use 聚合）
    │       ├── index.scss        # 聚合入口 + 通用工具类
    │       ├── theme.scss        # "石墨机柜"设计令牌 --ui-*（亮/暗两套）
    │       ├── smart.scss        # EMS 大屏令牌（--cyan/--surface-* 等，亮/暗两套）
    │       ├── smart-ess.scss    # ESS 详情页命名空间样式 .ess-root
    │       ├── element-plus.scss # Element Plus 全局皮肤（最后加载）
    │       ├── transition.scss   # 全局过渡动画
    │       ├── ruoyi.scss        # 通用工具类（历史遗留）
    │       └── base.css          # create-vue 模板默认变量（基本未用）
    ├── components/               # ★ 全局可复用组件（components.d.ts 自动注册）
    │   ├── EChart.vue            # ECharts 通用封装（生命周期/更新/resize/dispose）
    │   ├── PanelCard.vue         # 看板钢板面板容器（EMS/ESS 共用）
    │   ├── smart/
    │   │   ├── types.ts          # Cabinet/CabinetState 类型 + 状态色 + 列数算法
    │   │   ├── CabinetCard.vue   # 能源控制柜卡片（LED/功率屏/百叶窗）
    │   │   └── Sparkline.vue     # 纯 SVG 迷你折线（KPI 卡/柜屏）
    │   ├── Password/
    │   │   ├── PasswordGate.vue  # 6 位数字密码验证门（前端写死比对）
    │   │   └── NumKeyboard.vue   # 3×4 数字键盘弹层
    │   └── icons/                # create-vue 模板图标（IconSetting 用于顶栏）
    ├── layout/                   # ★ 全局布局壳
    │   ├── index.vue             # Header + AppMain
    │   └── components/
    │       ├── AppMain.vue       # <router-view> + keep-alive + fade 过渡 + 滚动重置
    │       ├── Header/index.vue  # 顶栏：标题/状态/语言/时钟/主题/设置入口
    │       └── Copyright/index.vue # 底部版权（showCopyright=false，默认不显示）
    ├── locales/                  # ★ 国际化
    │   ├── index.ts              # i18n 实例、LOCALES 注册表、setLocale()
    │   ├── zh-CN.json            # 中文语言包（18 个命名空间）
    │   └── en-US.json            # 英文语言包
    ├── router/
    │   └── index.ts              # ★ 路由表（1 个布局父路由 + 4 个子路由）
    ├── stores/                   # ★ Pinia 状态
    │   ├── index.ts              # 导出的 store 实例（main.ts 未使用，实际自行 createPinia）
    │   └── modules/
    │       ├── device.ts         # 当前选中设备（EMS→ESS 传递）
    │       ├── user.ts           # token 状态（Cookie 持久）
    │       └── counter.ts        # 模板计数器示例（未使用）
    ├── utils/                    # ★ 工具层
    │   ├── request.ts            # axios 封装：信封/token/dedupe/重试/下载/错误归一化
    │   ├── websocket.ts          # SocketClient：心跳/重连/请求匹配/轮询
    │   ├── trend-buffer.ts       # 趋势环形缓冲：秒级 1h + 分钟桶 24h
    │   ├── station-sim.ts        # 储能站仿真：谷充峰放，生成历史与实时点
    │   ├── chart-theme.ts        # ECharts 画布配色（亮/暗两套，随主题重算）
    │   ├── theme.ts              # 亮/暗主题切换（html.dark + localStorage）
    │   ├── deviceStatus.ts       # 设备状态 → i18n 文案 / 语义化 class
    │   ├── auth.ts               # Cookie token 读写（Admin-Token）
    │   ├── pxToRem.ts            # rem 基准换算（当前调用已注释）
    │   └── __tests__/            # websocket / trend-buffer / station-sim 测试
    └── views/                    # ★ 业务页面（每个模块一个目录 + index.vue）
        ├── EMS/
        │   ├── index.vue         # 能源管理大屏（路由 /ems）
        │   └── components/
        │       ├── EnergyFlowDiagram.vue  # 站级 SVG 单线图 + 柜体阵列
        │       ├── PowerSocTrend.vue      # 功率/SOC 三粒度趋势图
        │       ├── CabinetDialog.vue      # 能量柜清单弹窗（Teleport）
        │       └── DeviceList.vue         # 设备列表（⚠ 孤立组件，无引用）
        ├── ESS/
        │   ├── index.vue         # 储能柜详情页（路由 /ess/:id?）
        │   └── components/
        │       ├── DeviceControl.vue      # 远程启停/重启（实际被 DeviceSetting 页使用）
        │       └── DeviceSettings.vue     # 信息设置（⚠ 孤立组件，无引用）
        ├── Setting/
        │   ├── index.vue         # 系统设置中心（路由 /setting，密码门）
        │   └── components/
        │       ├── SettingOverview.vue   # 系统总览指标卡
        │       ├── SettingStrategy.vue   # 策略开关列表
        │       ├── SettingReset.vue      # 服务重启/恢复出厂（两段式确认）
        │       └── SettingAnalysis.vue   # 数据分析（图表占位）
        └── DeviceSetting/
            └── index.vue         # 设备设置页（路由 /device-setting，密码门 + 点表）
```

### 2.1 目录职责速查表

| 目录 | 职责 | 新增内容时的归属 |
| --- | --- | --- |
| `vite/plugins/` | 构建期插件，一个能力一个文件 | 新插件放此并在 `index.ts` 注册 |
| `src/api/` | 后端接口与响应类型定义 | 按业务建子目录，导出 `xxxApi()` |
| `src/assets/styles/` | 全局样式与设计令牌 | 令牌改 `smart.scss`/`theme.scss`，组件样式写 SFC 内 |
| `src/components/` | 跨页面复用组件 | 领域组件建子目录（如 `smart/`） |
| `src/layout/` | 全局页面壳（顶栏 + 内容区） | 新增布局片段放 `components/` |
| `src/locales/` | 国际化资源 | 新增语言：加 JSON + 在 `LOCALES` 注册一行 |
| `src/router/` | 路由表 | 新页面在 `constantRoutes` 的 children 下加一项 |
| `src/stores/` | 全局状态 | setup-store 语法，放 `modules/` |
| `src/utils/` | 无 UI 的纯逻辑 | 配套测试放 `__tests__/` |
| `src/views/` | 页面与页面私有组件 | `views/<Module>/index.vue` + `components/` |

---

## 3. 应用启动链路

`index.html` → `src/main.ts` → `src/App.vue` → `RouterView` → `src/layout/index.vue` → `Header` + `AppMain` → 业务页面。

**`main.ts` 关键动作**：

1. 依次加载全局样式：`element-plus/dist/index.css` → `element-plus/theme-chalk/dark/css-vars.css` → `src/assets/styles/index.scss`（其中 Element Plus 自定义皮肤最后加载，覆盖官方变量）。
2. `applyTheme(initialTheme())`：读取 localStorage 的 `app-theme` 并应用到 `html.dark`（`index.html` 内联脚本已先行执行防闪烁，此处兜底并保持单一出口）。
3. `createApp` 依次注册 Pinia、Router、i18n，挂载到 `#app`。

**`AppMain.vue` 的作用**：所有页面被 `<keep-alive>` 缓存（`:key="route.path"`），切换走 `fade-transform` 过渡；路由变化时容器滚动回顶部；`route.meta.link` 为 true 的路由不走缓存（跳转外链用，当前未使用）。容器高度 `calc(100vh - var(--header-h))`，滚动收敛在内容区内。

> ⚠️ 注意：由于 keep-alive 缓存，页面内的定时器、订阅、验证状态必须在 `onDeactivated` 中清理/重置（各页面已按此约定实现，见 §5）。

---

## 4. 页面与路由映射

### 4.1 路由总表

路由定义于 `src/router/index.ts`，采用 `createWebHistory` + `scrollBehavior`（有 savedPosition 则恢复，否则回顶部）。**唯一父路由** `/` 使用 `Layout`，`redirect: '/ems'`，4 个子路由如下：

| 路径 | 路由 name | 组件文件 | 页面职责 | 进入方式 |
| --- | --- | --- | --- | --- |
| `/` | — | — | 重定向到 `/ems` | 根路径访问 |
| `/ems` | `ems` | `src/views/EMS/index.vue` | 能源管理大屏（站级总览） | 默认首页；顶栏"返回"；ESS 返回按钮 |
| `/ess/:id?` | `ess` | `src/views/ESS/index.vue` | 储能柜详情（柜级监控） | EMS 点击柜体（带 id；生产环境按柜体 IP 整页重载）；设备设置页返回（带 id） |
| `/setting` | `setting` | `src/views/Setting/index.vue` | 系统设置中心（密码 123456） | EMS 页顶栏设置按钮 |
| `/device-setting` | `deviceSetting` | `src/views/DeviceSetting/index.vue` | 设备设置/采集点表（密码见 §11） | 非 EMS 页顶栏设置按钮 |

> `/ess/:id?` 的 `id` 为**可选参数**：无 id 时页面仍可显示，但不会从后端绑定设备；`bindFromRoute()` 仅接受正整数 id，非法值直接跳过。

### 4.2 页面跳转关系图

```
                    ┌──────────────────────────────────────────────┐
                    │  顶栏 Header（所有页面共用）                   │
                    │  · 标题随路由切换 · 语言/主题/时钟              │
                    │  · 设置按钮：/ems → /setting；其他 → /device-setting │
                    └───────────────────┬──────────────────────────┘
                                        │
           ┌────────────────────────────┼───────────────────────────┐
           ▼                            ▼                           ▼
    ┌─────────────┐              ┌─────────────┐             ┌─────────────────┐
    │  /ems (首页) │              │ /ess/:id?   │             │ /setting        │
    │  EMS 大屏    │──点击柜体──▶ │ ESS 详情     │◀──返回──────│ 系统设置中心     │
    │             │  push(id)   │  ·切换柜体   │  push('/ems')│  ·4 个子模块     │
    │  ·能量流单线图│             │  (replace)  │             │  (动态组件切换)   │
    │  ·功率趋势   │◀─────────────│  ·模式切换   │             └─────────────────┘
    │  ·柜体清单弹窗│  backToEms  │  ·电池簇/电芯│
    └──────┬──────┘              └──────┬──────┘
           │ 顶栏设置按钮                 │ 顶栏设置按钮
           ▼                            ▼
    ┌─────────────────────────────────────────────┐
    │ /device-setting  设备设置页                   │
    │  ·设备/任务/点位只读查看（GET /findDeviceMsg） │
    │  ·远程控制（复用 ESS/components/DeviceControl）│
    │  ·返回 → /ess/{当前设备id}                    │
    └─────────────────────────────────────────────┘
```

### 4.3 顶栏标题映射（`Header/index.vue` 的 `routeTitle`）

| 路由前缀 | 标题 | 副标题 |
| --- | --- | --- |
| `/ess*` | `ess.title` | `ess.sub` |
| `/device-setting*` | `deviceSetting.title` | `deviceSetting.sub` |
| `/setting*` | `setting.title` | `setting.sub` |
| 其他（含 `/ems`） | `app.title` | `SMART ENERGY MANAGEMENT · COMMAND CENTER` |

---

## 5. 业务模块详解

### 5.1 EMS 模块 — 能源管理大屏（`/ems`）

**入口**：`src/views/EMS/index.vue`（约 640 行，无 `<style>` 块，全部依赖全局令牌）。

**定位**：1:1 对齐设计稿的指挥中心大屏，三栏布局 + 背景层（网格/光晕/光束/暗角）。

```
smart-root
├─ bg（背景层，aria-hidden）
└─ main.layout（三栏）
   ├─ 左栏：01 24H 能耗趋势(EChart) / 02 能源结构占比(环图) / 03 分区负载排名
   ├─ 中栏：3 张 KPI 卡(能耗/实时功率/能效，含 Sparkline)
   │        ├─ EnergyFlowDiagram  站级单线图 + 6 个柜位 + "⋯+N"
   │        ├─ PowerSocTrend      功率/SOC 三粒度趋势图
   │        └─ CabinetDialog      Teleport 到 body 的柜清单弹窗
   └─ 右栏：04 实时功率仪表 / 05 告警事件流 / 06 储能与能效分析
```

**子组件职责**：

| 组件 | 职责 | 关键接口 |
| --- | --- | --- |
| `EnergyFlowDiagram.vue` | SVG 单线图（980×430 设计坐标，ResizeObserver 等比缩放）：10kV 进线 → 关口表 → 380V 母线 → 馈线 → 柜体/站用变；动态潮流虚线 + 粒子动画，方向随充放电翻转；最多显示 6 柜，超出收进 "⋯+N" | props: `cabinets`, `power`；emit: `open`, `select(cabinet)` |
| `PowerSocTrend.vue` | 双 Y 轴趋势（左 kW / 右 SOC%），三档粒度：近 10 分钟秒级 / 近 1 小时秒级 / 近 24 小时分钟聚合（均值 + min~max 包络）；峰值自适应量程，末端光点 + SOC 竖线，悬浮提示 | props: `buffer`(TrendReader), `latest` |
| `CabinetDialog.vue` | 柜清单弹窗：`<Teleport to="body">`，4/3 列自适应网格；完整可访问性（Esc 关闭、Tab 焦点陷阱、打开聚焦首柜、关闭归还焦点） | props: `cabinets`；`v-model:open`；emit: `select` |
| `DeviceList.vue` | ⚠️ **孤立组件**：机架式设备卡片网格 + 状态统计 + 键盘导航（listbox 语义），接口调用被注释，当前无任何页面引用 | `v-model:selected`；emit `select`；expose `refresh` |

**关键数据流（趋势）**：

```
createMockTrendSource()  ── 每 1s 推送 TrendPoint{ts,p,soc}
        │  load() 拉历史（sim.advance 补齐近 24h）
        ▼
TrendBuffer（环形缓存：秒级 3600 点 + 分钟桶 1440 个）
        │  buffer / latest 同时给两个消费者
        ├─▶ EnergyFlowDiagram :power = latest.p （决定充放电/潮流方向）
        └─▶ PowerSocTrend 三粒度窗口渲染
```

- 页面另有 1600ms 定时器对柜体功率/电流/温度做轻微抖动（`startLive`）。
- `trendToken` 竞态防护：历史加载期间切走页面时丢弃过期回填。
- 生命周期：`onMounted`/`onActivated` 启动定时器与订阅；`onDeactivated`/`onUnmounted` 停止并关弹窗。
- **WebSocket 接入点**：把 `createMockTrendSource()` 换成 `createWsTrendSource(socket, protocol)` 即可，其余代码不变（`api/trend.ts:8-10` 注释明示）；`protocol` 需按后端报文实现 `historyRequest/parseHistory/parsePoint`。

**点击柜体进入 ESS 的链路**：

`CabinetCard`（emit `select`，无参）→ `EnergyFlowDiagram`/`CabinetDialog` 补上柜体对象 emit `select(c)` → `EMS/index.vue` 的 `openEss(c)` → `deviceStore.setCurrentDevice(device)` → `gotoEss(router, device)`（`utils/navigation.ts`，按 `VITE_APP_ENV` 分流）：开发环境 `router.push({ name: 'ess', params: { id } })`；生产环境整页重载到 `<当前协议>//<柜体IP>/ess/<id>`，页面加载后由 ESS 按路由参数重新绑定设备。

**i18n 命名空间**：`smart.*`（面板/KPI/告警/状态）、`diagram.*`（单线图/弹窗）、`trend.*`（趋势图）、`status.*`、`common.*`。语言包中的 `ems.*` 是旧版残留，当前未使用。

---

### 5.2 ESS 模块 — 储能柜详情（`/ess/:id?`）

**入口**：`src/views/ESS/index.vue`（约 810 行），样式集中在 `src/assets/styles/smart-ess.scss`（`.ess-root` 命名空间）。

**定位**：柜体级监控大屏，顶部工具条 + 三栏主体。

```
ess-toolbar：返回 EMS / 柜体下拉(el-select) / BMS 通信状态
├─ 左栏：信息卡（面包屑/名称/状态/元信息/运行模式三按钮）
│        + 4 张 KPI（SOC 环表 / 实时功率 / 可放电量 / 今日吞吐）
├─ 中栏：01 实时能量流（手绘 SVG，光伏/市电/负载三节点 + 中心 ESS）
│        02 电池簇状态（8 簇卡片阵列 + 选中簇 6 项明细）
└─ 右栏：03 电芯运行参数（8 项 + 温度区间条）
         04 功率/温度趋势（EChart 双 Y 轴）
         05 近期运行事件（5 条日志表格）
```

**路由参数 `:id` 的完整链路**：

1. 来源：EMS 页 `gotoEss()`（开发环境 `router.push({ name:'ess', params:{ id } })`；生产环境按柜体 IP 整页重载到 `/ess/<id>`，加载后同样走本链路），或设备设置页 `router.push('/ess/' + id)`。
2. `bindFromRoute()`：`Number(route.params.id)` → 校验正整数 → `codeFor(id)` 映射柜号（`CAB-A01`…`CAB-B04`）→ `getDeviceById(id)`（模拟 200ms 延迟）→ `deviceStore.setCurrentDevice(found)`；store 中已是同一设备时跳过查询（含刷新后由 localStorage 缓存恢复的情况）。
3. 调用时机：`onMounted` 与 `onActivated`（keep-alive 恢复时重新绑定）。
4. 柜体切换：`onCabSelect(code)` → `router.replace({ name:'ess', params:{ id } })`（用 replace 不污染历史栈）。

**数据与交互**：

- 8 个柜体的详细参数由本地 `reactive` 常量 `CAB_DETAILS` 提供；2600ms 定时器对功率/温度做随机游走（`idle` 模式跳过）。
- `setMode(mode)`：切换运行模式并写一条事件日志；`selectCluster(i)`：选中电池簇更新明细（支持键盘操作）。
- 依赖：`useDeviceStore`、`getDeviceById`、`chartPalette/withAlpha`、全局 `EChart`。
- i18n 命名空间：`ess.*`（60+ key），含动态拼接 key（`ess.modeSelf/Peak/Demand`、`ess.lvInfo/Warn/Ok`）与带参数 key（`ess.clusterCountHint`、`ess.logModeSwitch`）。

**同目录子组件的真实归属**（重要，避免踩坑）：

| 组件 | 实际父组件 | 说明 |
| --- | --- | --- |
| `DeviceControl.vue` | `views/DeviceSetting/index.vue` | 远程启停（`el-switch`）+ 两段式重启确认（3 秒）；纯本地演示，仅 `ElMessage` 提示。**ESS 页本身不引用它** |
| `DeviceSettings.vue` | 无（孤立） | 编辑名称/型号/IP/位置并写回 device store；全项目无引用 |

---

### 5.3 Setting 模块 — 系统设置中心（`/setting`）

**入口**：`src/views/Setting/index.vue`（约 260 行）。**密码门**：`<PasswordGate password="123456" @success="unlocked = true" />`。

**结构**：顶条"返回 EMS" + 密码门 / 已解锁后的两栏布局（左侧模块导航 + 右侧动态组件）。

**子模块切换机制**（元数据驱动 + 动态组件）：

```ts
const modules = [
  { key:'overview', labelKey:'setting.overview', descKey:'setting.overviewDesc', component: SettingOverview },
  { key:'strategy', labelKey:'setting.strategy', descKey:'setting.strategyDesc', component: SettingStrategy },
  { key:'reset',    labelKey:'setting.config',  descKey:'setting.configDesc',  component: SettingReset },
  { key:'analysis', labelKey:'setting.analysis',descKey:'setting.analysisDesc',component: SettingAnalysis },
]
const activeModule = computed(() => modules.find(m => m.key === activeKey.value) ?? modules[0]!)
// 模板：<Transition name="panel-fade" mode="out-in"><component :is="activeModule.component" :key="activeModule.key" /></Transition>
```

| 子组件 | 功能 | 数据状态 |
| --- | --- | --- |
| `SettingOverview.vue` | 6 项指标卡：版本/运行时长/接入设备/今日告警/SOC/今日发电量 | 硬编码示意值，TODO 接实时接口 |
| `SettingStrategy.vue` | 3 条策略开关：削峰填谷/备用电源/需量控制 | 本地 `v-model`，TODO 接下发接口 |
| `SettingReset.vue` | 重启采集服务 / 恢复出厂设置，两段式确认（3 秒） | 仅 `ElMessage` 演示，TODO 接后端 |
| `SettingAnalysis.vue` | 近 7 天/30 天周期切换 + 3 张图表占位卡 | 无真实数据，TODO 接分析接口 |

4 个子组件均无 props/emits、无 store/API 依赖。`onDeactivated` 中重置 `unlocked` 并递增 `gateTick` 强制密码门重挂载，保证每次进入重新验证。

---

### 5.4 DeviceSetting 模块 — 设备设置页（`/device-setting`）

**入口**：`src/views/DeviceSetting/index.vue`（约 955 行，最大的单文件页面）。

**结构**：密码门 → 顶条（返回 ESS + Tab 导航）→ 页头（当前设备 + 状态徽标）→ 5 张统计卡 → 两个 Tab 内容。

| Tab | 内容 |
| --- | --- |
| 设备信息（`info`） | 设备类型筛选、点位关键字搜索、展开/收起全部、自动刷新开关（2s 轮询）、手动刷新；设备卡列表（每卡：13 项概览字段 + 任务/点位表格，12 列） |
| 设备控制（`control`） | 复用 `ESS/components/DeviceControl.vue`；未选中设备时显示引导空态 |

**真实接口**：`GET /findDeviceMsg`（`api/deviceSetting/index.ts`），返回 `DeviceMsg[]`（设备 → tasks → points 三层）。`dedupe: true` 避免自动/手动刷新并发竞态。响应经 `request.ts` 自动剥掉 `{code,message,data}` 信封。

**前端逻辑**：

- 设备唯一键：`device_type#no`；设备类型下拉（静态选项，默认 ALL）切换即带 `device_type` 重新请求接口，由返回数据渲染；搜索匹配设备概览字段或任一任务/点位（名称/地址/point_key）。
- 故障点判定：`fault_code !== 0 && o_val > 0`；告警点：`fault_code !== 0`。
- `fmtDate()` 把 `yyyyMMddHHmm` 格式化为 `yyyy-MM-dd HH:mm`。
- 本页是**只读查看 + 演示控制**，不具备真正的增删改接口。

> ⚠️ 该页当前存在多处阻塞性缺陷（密码无法通过、事件处理器缺失、类型导入错误、模板与数据模型错位等），详见 §11.2。若需启用该页，应优先修复。

---

## 6. 公共组件清单

| 组件 | 路径 | 用途 | 关键 API |
| --- | --- | --- | --- |
| `EChart` | `components/EChart.vue` | ECharts 通用封装：option 深度 watch 整量 setOption、ResizeObserver、`onActivated` 自动 resize、卸载 dispose | props `option`, `height`；expose `resize`, `getInstance` |
| `PanelCard` | `components/PanelCard.vue` | 钢板面板容器（标题 + 插槽），EMS/ESS 共用 | props `title` |
| `CabinetCard` | `components/smart/CabinetCard.vue` | 能源柜卡片：状态灯/功率屏/内嵌 Sparkline/百叶窗 | props `cabinet`；emit `select` |
| `Sparkline` | `components/smart/Sparkline.vue` | 纯 SVG 迷你折线 + 末端光点 | props `data`, `color`, `w`, `h` |
| `PasswordGate` | `components/Password/PasswordGate.vue` | 6 位密码验证门：数字键盘 + 物理键盘、错误抖动、成功延迟 600ms 派发 | props `password`（默认 123456）；emit `success` |
| `NumKeyboard` | `components/Password/NumKeyboard.vue` | 3×4 数字键盘弹层 | emit `input`, `delete`, `clear` |
| `IconSetting` | `components/icons/IconSetting.vue` | 顶栏设置按钮图标 | — |

> Element Plus 组件（`el-select`、`el-switch`、`el-input`、`el-option` 等）和 `ElMessage`/`ElMessageBox` API 由 `unplugin-vue-components` + `unplugin-auto-import` **自动引入，不要写 import 语句**；声明文件 `components.d.ts` / `auto-imports.d.ts` 自动生成，不要手改。

---

## 7. 状态管理（Pinia）

| Store | 文件 | 状态 | 使用场景 |
| --- | --- | --- | --- |
| `useDeviceStore` | `stores/modules/device.ts` | `currentDevice: DeviceItem \| null`、`setCurrentDevice()` | EMS 点击柜体 → ESS 详情；ESS 信息设置保存；DeviceSetting 页读取。持久化在 localStorage（key `app-device`），store 创建时恢复，设备设置页刷新后不再丢失设备 |
| `useUserStore` | `stores/modules/user.ts` | `token` + `setToken()`/`clearToken()` | 登录态，持久化到 Cookie（`Admin-Token`），供 `request.ts` 注入 Authorization |
| `useCounterStore` | `stores/modules/counter.ts` | 计数器示例 | create-vue 模板残留，未使用 |

规范：一律使用 **setup-store 语法**（`defineStore('name', () => {...})`），新 store 放 `stores/modules/` 并从 `stores/index.ts` 导出（如需要）。

---

## 8. API 层与请求封装

### 8.1 接口清单

| 模块文件 | 函数 | 请求 | 返回值 | 状态 |
| --- | --- | --- | --- | --- |
| `api/test.ts` | `getDeviceList(params)` | `GET /test` | `DeviceItem[]` | 真实接口定义（当前页面未调用） |
| `api/test.ts` | `getDeviceById(id)` | 本地 | `DeviceItem \| null` | 模拟 200ms 延迟，ESS 页使用 |
| `api/test.ts` | `MOCK_DEVICES` | 常量 | 8 台演示设备 | EMS/ESS/DeviceList 使用 |
| `api/deviceSetting/index.ts` | `deviceMsg(params?)` | `GET /findDeviceMsg` | `DeviceMsg[]` | **真实接口**，DeviceSetting 页使用，dedupe |
| `api/trend.ts` | `createMockTrendSource()` | 本地 | `TrendSource` | 每秒推送仿真点，EMS 趋势当前使用 |
| `api/trend.ts` | `createWsTrendSource(socket, protocol)` | WebSocket | `TrendSource` | 已实现，待后端接口就绪后替换 |

### 8.2 `utils/request.ts` 能力（企业中台级封装）

- **统一实例**：`baseURL = VITE_API_BASEURL || '/api'`，超时 10s。
- **请求拦截**：自动注入 `Authorization: Bearer <token>`（`skipAuth` 可跳过）。
- **响应拦截**：识别 `{code, message, data}` 信封，`code ∈ [0,200]` 时直接返回 `data`；非信封结构（如原始数组）原样透传。
- **错误归一化**：网络/超时/HTTP 状态/业务码统一为 `ApiError`（中文提示）；HTTP 401 与业务码 401 触发 `onUnauthorized`（1.5s 节流）。
- **请求去重**：`dedupe: true` 用 `AbortController` 取消前一个相同 `method+url+参数` 的请求，取消静默不提示。
- **失败重试**：仅网络异常/超时重试，`retryCount` 默认 0、`retryDelay` 默认 300ms。
- **文件下载**：`request.download(url, params)` 以 blob 下载并从 `content-disposition` 提取文件名（支持 RFC 5987）。
- **静默模式**：`silent: true` 失败不弹提示，由调用方自行 catch。

**新增接口示例**：

```ts
// src/api/xxx/index.ts
import { request } from '@/utils/request'
export interface XxxItem { id: number; name: string }
export const getXxxList = (params?: { type?: string }) =>
  request.get<XxxItem[]>('/xxx/list', { params, dedupe: true })
```

### 8.3 WebSocket 工具（`utils/websocket.ts`）

`SocketClient` / `createSocket` 提供：完整状态机（idle/connecting/open/closing/closed/reconnecting）、心跳假死检测（30s 间隔 / 6s 超时）、指数退避重连（带抖动，浏览器 `online` 事件立即重连）、nanoid 匹配的 `request()` Promise API、断线自动暂停/重连恢复的 `startPolling(key, payload, { interval, onData, onError })`。**当前业务代码尚未创建任何 SocketClient 实例**，但趋势模块已预留完整接入契约。

---

## 9. 数据与实时机制

| 机制 | 位置 | 周期 | 说明 |
| --- | --- | --- | --- |
| 趋势仿真推送 | `api/trend.ts` → `station-sim.ts` | 1000ms | 谷充峰放模型（125kW/261kWh，SOC 15%~90%），`advance()` 补齐秒级历史 |
| EMS 柜体抖动 | `EMS/index.vue` `startLive()` | 1600ms | 功率/电流/温度随机游走 |
| ESS 参数抖动 | `ESS/index.vue` `startLive()` | 2600ms | 功率/温度随机游走，idle 跳过 |
| 设备采集刷新 | `DeviceSetting/index.vue` | 2000ms（开关控制） | 真实接口 `GET /findDeviceMsg` |
| 顶栏时钟 | `Header/index.vue` | 1000ms | 日期/时间显示 |

所有定时器均在 `onDeactivated` / `onUnmounted` 中清理。

**趋势缓存 `TrendBuffer`**：秒级原始点环形缓冲（近 1 小时，3600 点）+ 分钟聚合桶（近 24 小时，1440 桶，含 pMin/pMax/pAvg/SOC）；`window(mode)` 按 `s10`/`s60`/`d24` 返回对应窗口，`d24` 返回聚合桶（另一项为空）。配套测试：`trend-buffer.spec.ts`、`station-sim.spec.ts`、`trend.spec.ts`、`websocket.spec.ts`。

---

## 10. 样式、主题与国际化

### 10.1 样式体系

- **全局令牌**：`smart.scss`（`--cyan`/`--surface-*`/`--line` 等，EMS 大屏与全局共用）与 `theme.scss`（`--ui-*`，"石墨机柜"工业风）各定义亮/暗两套值，由 `html.dark` 切换。
- **Element Plus 皮肤**：`element-plus.scss` 把 EP 语义变量映射到全局令牌，主色/状态色用 `color-mix` 派生；**必须在官方样式之后加载**（`main.ts:1-3` + `index.scss` 末尾 `@use`）。
- **页面样式**：`smart-ess.scss` 使用 `.ess-root` 命名空间隔离 ESS 样式；EMS 页面样式写在 SFC 的 `<style>` 中依赖全局令牌。
- **rem 约定**：设计稿 px ÷ 20 换算为 rem（如 24px → 1.2rem），`utils/pxToRem.ts` 提供基准换算；⚠️ 当前 `App.vue` 中该调用被注释，且部分样式仍混用 px，缩放方案处于半落地状态（见 §11.3）。
- **响应式**：单线图 `<1700px`、趋势图 `<1500px` 隐藏英文副标题；多处 `clamp()` 字号适配；动画尊重 `prefers-reduced-motion`。
- **图表配色**：ECharts canvas 无法消费 CSS 变量，`chart-theme.ts` 单独维护亮/暗两套 `chartPalette`，随 `themeMode` 响应式重算，配色调整需与 `smart.scss` 同步。

### 10.2 主题切换

`utils/theme.ts` 以 `html.dark` 为唯一开关，`themeMode` 为响应式引用（图表用）；`setTheme()` 持久化到 `localStorage['app-theme']`；`index.html` 内联脚本在首屏前应用，避免闪烁。顶栏按钮调用 `setTheme` 切换。

### 10.3 国际化

- `locales/index.ts` 维护 `LOCALES` 注册表（`zh-CN`/`en-US`），`setLocale()` 持久化到 `localStorage['app-locale']` 并同步浏览器标题。
- **新增语言**：新增 `<code>.json`（键结构对齐 `zh-CN.json`）→ 在 `LOCALES` 注册一行即可，顶栏下拉自动生效。
- 语言包 18 个命名空间：`app`、`header`、`status`、`common`、`device`、`deviceList`、`ems`（旧）、`ess`、`setting`、`control`、`settings`、`deviceSetting`、`gate`、`keypad`、`aria`、`smart`、`diagram`、`trend`。
- 组合式 API 中用 `useI18n()` 的 `t()`；工具函数（如 `deviceStatus.ts`）直接用 `i18n.global.t()`。动态 key 用字符串拼接（如 `` `trend.hint${mode.toUpperCase()}` ``），新增语言包时须保持键完整。
- 语言切换后，日期格式由 `Header` 的 `computed` 按 `locale` 重新计算，图表系列名也在 `computed` 中调用 `t()` 随语言重算。

---

## 11. 已知问题与改进建议

> 以下为逐文件分析发现的实际问题，供接手开发者参考。

### 11.1 文档与代码不一致

- `CLAUDE.md` 称"路由仍被注释、App.vue 顶栏导航"——**已过时**：当前 `router/index.ts` 4 个路由均已启用，导航经 Layout 顶栏的设置按钮 + 页面内跳转实现。以本文档和源码为准。
- `CLAUDE.md` 称 `pxToRem()` 在 App.vue 启动时调用——实际调用已被注释（`App.vue:2-4`），rem 缩放未生效。

### 11.2 阻塞性缺陷（DeviceSetting 页）

| 问题 | 位置 | 影响 |
| --- | --- | --- |
| 6 个 i18n key 缺失（`fConnParams`/`fSlaveAddr`/`fDate`/`fEnable`/`enabled`/`disabled`） | 同上 + 语言包 | 界面直接显示 key 字符串 |


### 11.3 其他不一致与待办

- `DeviceList.vue`（EMS）与 `DeviceSettings.vue`（ESS）为**孤立组件**，功能完整但无引用，应接入或删除。
- `DeviceControl.vue` 注释要求父组件用 `device.id` 作为 `:key` 重置状态，实际父组件未加，切换设备后 `running`/`armed` 残留。
- ESS 页 `setMode()` 写入 `self/peak/demand`，而数据模型 `mode` 取值域是 `charge/discharge/idle`，切换后状态文案落入"待机"分支。
- ESS 页 SVG 能量流节点数值（286.4/118.2/262.1 kW）硬编码，不随柜体/功率变化。
- ESS 页 `binding` ref 被赋值但未被消费；`ess.title/sub/unitSets` 等 key 定义未使用。
- `en-US.json` 中 `ess.balanceOk` 重复定义。
- `stores/index.ts` 导出的 Pinia 实例未被 `main.ts` 使用（main.ts 自行 `createPinia()`）。
- 大部分业务数据为示意值，源码留有 TODO：系统总览/策略/重置/分析接口、控制指令下发、密码接口校验。
- `assets/styles/base.css`、`ruoyi.scss` 为模板/历史遗留，可在确认无引用后清理；`smart.scss` 注释提到的 `assets/img/monitor/*` 素材不存在。

---

## 12. 开发规范与新增功能指南

### 12.1 编码约定

1. `.vue` 文件统一 `<script setup lang="ts">`，样式用 `<style scoped lang="scss">`（需要全局令牌时用普通 `<style>`）。
2. 代码注释与 UI 文案用**中文**；i18n 文案写入两个语言包。
3. 组件命名：多单词（ESLint 已关闭 `vue/multi-word-component-names`，但建议遵守）；可用 `<script setup name="Xxx">`（插件已支持）。
4. 路径别名 `@` → `src/`（另 `~` → 项目根）；导入优先用 `@/`。
5. 尺寸尽量用 rem（设计 px ÷ 20）；图表配色改 `chart-theme.ts` 并同步 `smart.scss` 令牌。
6. 提交前执行 `pnpm lint` 与 `pnpm type-check`；格式由 Prettier 统一（无分号、单引号、行宽 100）。

### 12.2 新增一个业务页面的步骤

1. 在 `src/views/<Module>/` 新建 `index.vue`（页面私有组件放同目录 `components/`）。
2. 在 `src/router/index.ts` 的 `constantRoutes[0].children` 添加路由（如需要 `meta: { title }` 供顶栏识别）。
3. 在 `locales/zh-CN.json` 与 `en-US.json` 同步添加文案（必要时新增命名空间）。
4. 如需全局状态，在 `stores/modules/` 新建 setup-store。
5. 如需后端接口，在 `api/<module>/index.ts` 中用 `request` 封装并定义响应类型。
6. 若页面有定时器/订阅/验证态，务必在 `onDeactivated` 中清理/重置（keep-alive 缓存）。
7. 若页面需要密码门，复用 `PasswordGate`（注意密码长度固定 6 位）。

### 12.3 新增 Element Plus 组件

直接使用即可（如 `<el-date-picker>`），无需 import；类型声明由 `unplugin-vue-components` 自动写入 `components.d.ts`。Element Plus API（`ElMessage` 等）同理，由 `auto-imports.d.ts` 声明。全局皮肤由 `element-plus.scss` 统一覆盖，只在确实需要偏离主题时才写组件级样式。

### 12.4 测试

测试文件放 `src/**/__tests__/*.spec.ts`，Vitest jsdom 环境。当前覆盖：`websocket.ts`（MockWebSocket + fake timers）、`trend-buffer.ts`、`station-sim.ts`、`api/trend.ts`、`utils/navigation.ts`（`gotoEss` 按环境分流）、`stores/modules/device.ts`（当前设备持久化与恢复）。运行单个测试：`pnpm vitest run <file>`。新增工具函数时建议配套测试。

---

## 附录 A：路由—页面—组件映射速查

| 路由 | 页面入口 | 直接子组件/内部模块 | 依赖 Store | 依赖 API |
| --- | --- | --- | --- | --- |
| `/ems` | `views/EMS/index.vue` | `EnergyFlowDiagram`、`PowerSocTrend`、`CabinetDialog`、`EChart`×4、`Sparkline`×2 | `device`（写） | `MOCK_DEVICES`、`createMockTrendSource` |
| `/ess/:id?` | `views/ESS/index.vue` | `EChart`×1 | `device`（读写） | `getDeviceById` |
| `/setting` | `views/Setting/index.vue` | `PasswordGate` + 4 个 Setting 子组件（动态切换） | — | — |
| `/device-setting` | `views/DeviceSetting/index.vue` | `PasswordGate`、`DeviceControl` | `device`（读） | `deviceMsg`（2s 轮询） |

## 附录 B：顶栏设置按钮的分流规则

| 当前路由 | 点击设置按钮跳转 |
| --- | --- |
| `/ems` | `/setting`（系统设置中心，密码 123456） |
| `/ess/*`、`/setting`、`/device-setting` | `/device-setting`（设备设置页） |

## 附录 C：关键常量

| 常量 | 值 | 位置 |
| --- | --- | --- |
| 开发服务器端口 | 5173 | `vite.config.ts` |
| 后端代理目标 | `http://172.16.60.243:8082` | `vite.config.ts:7` |
| API 基础路径 | `/api`（`VITE_API_BASEURL`） | `.env.development` / `utils/request.ts` |
| 运行环境标识 | `VITE_APP_ENV`：`development` / `production` | `.env.development` / `.env.production`，读取于 `utils/env.ts` |
| Token Cookie 名 | `Admin-Token` | `utils/auth.ts` |
| 主题存储 key | `app-theme` | `utils/theme.ts` |
| 语言存储 key | `app-locale` | `locales/index.ts` |
| 当前设备存储 key | `app-device` | `stores/modules/device.ts` |
| 系统设置密码 | 123456 | `views/Setting/index.vue` |
| 设备设置密码（代码实际值） | 654221 | `views/DeviceSetting/index.vue:260` |
| 趋势三档粒度 | `s10`（10 分钟）/ `s60`（1 小时）/ `d24`（24 小时聚合） | `api/trend.ts` / `utils/trend-buffer.ts` |
=======
# Egoal
The frontend project of energy storage system large screen
>>>>>>> 792dc1b3ff77f65e6d8898faf7caab9dd5d5a2a6
