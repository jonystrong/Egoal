<script setup lang="ts">
/**
 * 设备信息面板（设备设置页「设备信息」Tab 内容）
 *
 * 自持设备数据：挂载与 keep-alive 重进页面（activated）时拉取 /findDeviceMsg（api/deviceSetting），
 * 设备类型下拉（默认全部 ALL）切换后带 device_type 重新请求，由接口返回数据渲染（服务端筛选）；
 * 手动刷新与自动刷新（2s 轮询）按当前类型重复调用同一接口。卡片顶部常驻「名称 + 状态 + 概览字段」，
 * 点表详情（采集任务分块 + 点位表格）折叠收纳，点击卡片头展开 / 收起设备卡，
 * 点位表格默认收起；工具条另支持按名称 / 地址搜索点位，
 * 以及设备卡 / 点位表格两级各自的全部展开 / 收起按钮。
 * task_type 12 / 13 的任务点表带「操作」列，打开点位编辑弹窗，提交成功后重新拉取；
 * 此类可编辑任务的任务名统一以主题色（--ui-accent）高亮，与无操作按钮的只读任务区分。
 * 设备列表经 v-model:devices 同步给父级（页面顶部数据总览汇总用）。
 * 页面被 keep-alive 缓存：离开页面（onDeactivated）停掉自动刷新。
 */
import {
  computed,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
} from 'vue'
import { useI18n } from 'vue-i18n'
import {
  deviceMsg,
  type DeviceMsg,
  type DevicePoint,
  type DeviceTask,
  type PointEditParams,
} from '@/api/deviceSetting'
import { convVal, isFaultRow } from '@/utils/devicePoints'

import PointEditDialog from './PointEditDialog.vue'

const { t } = useI18n()

/** 设备列表（面板写入，父级读取汇总总览） */
const devices = defineModel<DeviceMsg[]>('devices', { default: () => [] })
const loading = ref(false)

/** 设备卡标识：接口未返回全局 id，用「设备类型#机号」组合（下拉筛选与折叠表共用） */
function devKey(d: DeviceMsg) {
  return `${d.device_type}#${d.no}`
}

/** 拉取设备信息（挂载进入、类型切换、手动刷新与自动刷新共用）。
 *  序号守卫：并发时仅最新一次请求落库，类型切换后迟到的旧响应直接丢弃 */
let inited = false
let reqSeq = 0
async function fetchDevices() {
  const seq = ++reqSeq
  loading.value = true
  try {
    const list = await deviceMsg({ device_type: kindFilter.value })
    if (seq !== reqSeq) return
    // 注意：devices 是 defineModel，父组件绑定时 setter 仅向父级发事件，
    // 赋值后立刻读 devices.value 仍是旧 prop（空数组）。必须用局部变量承接。
    devices.value = list
    // 首次加载默认展开第一台，便于发现点表（点位表格仍保持默认收起）
    if (!inited) {
      inited = true
      if (list[0]) openMap[devKey(list[0])] = true
    }
  } finally {
    if (seq === reqSeq) loading.value = false
  }
}

// 密码验证通过后父级才挂载本面板，挂载即拉取；页面被 keep-alive 缓存，会话有效期内再次
// 进入不重挂载，由 activated 重新拉取（切换柜体后数据跟随）。首次进入 mounted 与 activated
// 先后触发，loading 在途时跳过，避免重复请求
onMounted(fetchDevices)
onActivated(() => {
  if (!loading.value) fetchDevices()
})

/** 点表列（表头 i18n 键，列序与数据行一一对应）。
 *  值区固定两列：原始值(o_val) + 转换值（按 formart_data_type 取 c_val / cf_val / b_val） */
const POINT_COLS = [
  'deviceSetting.colName',
  'deviceSetting.colAddr',
  'deviceSetting.colFmt',
  'deviceSetting.colUnit',
  'deviceSetting.colMulti',
  'deviceSetting.colBitFlip',
  'deviceSetting.colCalcOffset',
  'deviceSetting.colFaultCode',
  'deviceSetting.colOVal',
  'deviceSetting.colConvVal',
] as const

/** 「全部」选项值：请求参数 device_type=ALL，接口返回全部类型设备 */
const ALL = 'ALL'
/** 设备类型下拉选项（「全部」之外）：value 为请求参数 device_type，key 为 i18n 文案键 */
const KIND_DEFS = [
  { key: 'kindPcs', value: 'PCS' },
  { key: 'kindBcu', value: 'BCU' },
  { key: 'kindPv', value: 'PV' },
  { key: 'kindTms', value: 'TMS' },
  { key: 'kindEsm', value: 'ESM' },
  { key: 'kindPmt', value: 'PMT' },
  { key: 'kindBmt', value: 'BMT' },
  { key: 'kindLdm', value: 'LDM' },
  { key: 'kindDhu', value: 'DHU' },
] as const
/** 类型筛选：下拉默认全部，切换即按新类型重新请求接口（本地不再按类型过滤） */
const kindFilter = ref(ALL)
// 类型切换 → 重新请求接口
watch(kindFilter, () => fetchDevices())
/** 点位搜索关键字（匹配概览字段、任务名与点表名称 / 地址 / 点位键） */
const keyword = ref('')

/** 设备卡点位总数（各任务点表求和） */
function pointTotal(d: DeviceMsg) {
  return d.tasks.reduce((n, task) => n + task.points.length, 0)
}

/** 任务是否命中关键字（任务名或任一点位命中） */
function matchTask(task: DeviceTask, kw: string) {
  return (
    task.name.toLowerCase().includes(kw) ||
    task.points.some(
      (p) =>
        p.name.toLowerCase().includes(kw) ||
        String(p.address).includes(kw) ||
        p.point_key.toLowerCase().includes(kw),
    )
  )
}

/** 关键字搜索后的设备卡列表（设备类型已由接口按 device_type 参数过滤，这里只做关键字匹配） */
const filteredDevices = computed(() =>
  devices.value.filter((d) => {
    const kw = keyword.value.trim().toLowerCase()
    if (!kw) return true
    const inSummary = [
      d.name,
      d.device_type,
      d.brand,
      d.mode,
      d.protocol,
      d.connect_address,
      String(d.port),
    ].some((v) => v.toLowerCase().includes(kw))
    return inSummary || d.tasks.some((task) => matchTask(task, kw))
  }),
)

/** 关键字下应展示的任务块（任务名或点表命中）；无关键字时全部展示 */
function tasksFor(d: DeviceMsg) {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return d.tasks
  return d.tasks.filter((task) => matchTask(task, kw))
}

/** 当前任务块应显示的点表行：有关键字时只展示命中行 */
function rowsFor(task: DeviceTask) {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return task.points
  return task.points.filter(
    (p: DevicePoint) =>
      p.name.toLowerCase().includes(kw) ||
      String(p.address).includes(kw) ||
      p.point_key.toLowerCase().includes(kw),
  )
}

/** 折叠状态表（首次加载默认展开第一台设备，便于发现点表） */
const openMap = reactive<Record<string, boolean>>({})

function toggle(key: string) {
  openMap[key] = !openMap[key]
}

const allOpen = computed(() => filteredDevices.value.every((d) => openMap[devKey(d)]))

function toggleAll() {
  const next = !allOpen.value
  for (const d of filteredDevices.value) openMap[devKey(d)] = next
}

/** 任务点表折叠状态表：设备+任务 → 是否展开（未记录视为收起，点表默认折叠） */
const taskOpenMap = reactive<Record<string, boolean>>({})

/** 任务块标识：任务 id 在不同设备间可能重复，拼上设备标识保证唯一 */
function taskKey(d: DeviceMsg, task: DeviceTask) {
  return `${devKey(d)}#${task.id}`
}

function isTaskOpen(d: DeviceMsg, task: DeviceTask) {
  return taskOpenMap[taskKey(d, task)] ?? false
}

function toggleTask(d: DeviceMsg, task: DeviceTask) {
  taskOpenMap[taskKey(d, task)] = !isTaskOpen(d, task)
}

/** 当前可见（筛选 + 搜索后）任务的点表是否全部展开 */
const allTaskOpen = computed(() =>
  filteredDevices.value.every((d) => tasksFor(d).every((task) => isTaskOpen(d, task))),
)

/** 一键全部展开 / 收起可见任务的点表 */
function toggleAllTasks() {
  const next = !allTaskOpen.value
  for (const d of filteredDevices.value) {
    for (const task of tasksFor(d)) taskOpenMap[taskKey(d, task)] = next
  }
}

/* ---------- 点表「操作」列（task_type 12 / 13）与编辑弹窗 ---------- */
/** 需要显示「操作」列的任务类型 */
const OP_TASK_TYPES = [12, 13]

function hasOp(task: DeviceTask) {
  return OP_TASK_TYPES.includes(task.task_type)
}

/** 任务点表表头：task_type 12/13 的任务末尾多一列「操作」 */
function colsFor(task: DeviceTask) {
  return hasOp(task) ? [...POINT_COLS, 'deviceSetting.colOp'] : [...POINT_COLS]
}

/** 编辑弹窗显隐与预填数据 */
const editVisible = ref(false)
const editInitial = ref<PointEditParams | null>(null)

/** 打开编辑弹窗：预填点位当前数据（功能码取所属任务配置，写入值取表中「转换值」取整） */
function openEdit(task: DeviceTask, p: DevicePoint) {
  editInitial.value = {
    name: p.name,
    brand: p.brand,
    dev_no: p.dev_no,
    mode: p.mode,
    address: p.address,
    function_code: task.function_code,
    val: Math.round(convVal(p) ?? 0),
  }
  editVisible.value = true
}

/* ---------- 卡片顶部概览字段（名称 + 启用状态在卡片头，其余在此） ---------- */
function metaFields(d: DeviceMsg) {
  return [
    { label: t('deviceSetting.fKind'), value: d.device_type },
    { label: t('deviceSetting.fBrand'), value: d.brand },
    { label: t('deviceSetting.fModel'), value: d.mode },
    { label: t('deviceSetting.fVersion'), value: d.version },
    { label: t('deviceSetting.fProtocol'), value: d.protocol },
    { label: t('deviceSetting.fAddr'), value: d.connect_address },
    { label: t('deviceSetting.fPort'), value: String(d.port) },
    { label: t('deviceSetting.fTerminal'), value: d.ter_no },
    { label: t('deviceSetting.fMachineNo'), value: String(d.no) },
    {
      label: t('deviceSetting.fEnable'),
      value: d.status ? t('deviceSetting.enabled') : t('deviceSetting.disabled'),
    },
    { label: t('deviceSetting.fDate'), value: fmtDate(d.date) },
  ]
}

/** 后端时间 yyyyMMddHHmm → yyyy-MM-dd HH:mm（非 12 位原样返回） */
function fmtDate(s: string) {
  return /^\d{12}$/.test(s)
    ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10, 12)}`
    : s
}

/* ---------- 采集刷新 / 自动刷新（重新拉取接口数据） ---------- */
const autoRefresh = ref(false)
let timer = -1
watch(autoRefresh, (on) => {
  window.clearInterval(timer)
  if (on) timer = window.setInterval(fetchDevices, 2000)
})

async function refresh() {
  await fetchDevices()
  ElMessage.success(t('deviceSetting.refreshed'))
}

// 页面（keep-alive）离开时停掉自动刷新，Tab 切换不受影响（v-show 不触发停用）
onDeactivated(() => {
  autoRefresh.value = false
  window.clearInterval(timer)
})
onUnmounted(() => window.clearInterval(timer))
</script>

<template>
  <!-- 工具条：种类筛选 / 点位搜索 / 设备卡与点表两级展开收起 / 采集刷新 -->
  <div class="toolbar">
    <div class="toolbar__field">
      <span class="toolbar__label">{{ t('deviceSetting.deviceType') }}</span>
      <el-select v-model="kindFilter" class="toolbar__select">
        <el-option :label="t('deviceSetting.allKinds')" :value="ALL" />
        <el-option
          v-for="k in KIND_DEFS"
          :key="k.value"
          :label="t(`deviceSetting.${k.key}`)"
          :value="k.value"
        />
      </el-select>
    </div>

    <el-input
      v-model="keyword"
      class="toolbar__search"
      :placeholder="t('deviceSetting.searchPlaceholder')"
      clearable
    />

    <button type="button" class="steel-btn" @click="toggleAll">
      {{ allOpen ? t('deviceSetting.collapse') : t('deviceSetting.expand') }}
    </button>

    <button type="button" class="steel-btn" @click="toggleAllTasks">
      {{ allTaskOpen ? t('deviceSetting.collapsePoints') : t('deviceSetting.expandPoints') }}
    </button>

    <div class="toolbar__field">
      <span class="toolbar__label">{{ t('deviceSetting.autoRefresh') }}</span>
      <el-switch v-model="autoRefresh" />
    </div>

    <button type="button" class="steel-btn" @click="refresh">
      {{ t('deviceSetting.refresh') }}
    </button>
  </div>

  <!-- 加载中 / 无匹配设备 -->
  <p v-if="loading && !devices.length" class="info-empty">{{ t('deviceSetting.loading') }}</p>
  <p v-else-if="!filteredDevices.length" class="info-empty">{{ t('deviceSetting.noDevice') }}</p>

  <!-- 设备卡列表（本模块唯一滚动区，滚动容器见父级 .info-module） -->
  <div v-else class="dev-list">
    <article
      v-for="d in filteredDevices"
      :key="devKey(d)"
      class="dev-card"
      :class="{ 'is-open': openMap[devKey(d)] }"
    >
      <!-- 卡片头：设备名称 + 启用状态 + 点位数（点击展开 / 收起） -->
      <button
        type="button"
        class="dev-card__head"
        :aria-expanded="!!openMap[devKey(d)]"
        @click="toggle(devKey(d))"
      >
        <span class="dev-card__name">
          {{ d.name }}
          <em :class="d.status ? 'is-online' : 'is-offline'">
            {{ d.status ? t('deviceSetting.enabled') : t('deviceSetting.disabled') }}
          </em>
        </span>
        <span class="dev-card__more">
          <b>{{ pointTotal(d) }}</b> {{ t('deviceSetting.pointsUnit') }}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      <!-- 顶部概览字段：常驻显示 -->
      <dl class="dev-card__meta">
        <div v-for="f in metaFields(d)" :key="f.label">
          <dt>{{ f.label }}</dt>
          <dd>{{ f.value }}</dd>
        </div>
      </dl>

      <!-- 点表详情：按采集任务分块，折叠收纳 -->
      <Transition name="fold">
        <div v-show="openMap[devKey(d)]" class="dev-card__detail">
          <div v-for="task in tasksFor(d)" :key="task.id" class="task-block">
            <!-- 任务头：点击展开 / 收起该任务的点表（名称 + 功能码 / 采集周期 / 寄存器范围）；
                 含「操作」列的可编辑任务名以主题色高亮，与只读任务区分 -->
            <button
              type="button"
              class="task-head"
              :class="{ 'is-open': isTaskOpen(d, task) }"
              :aria-expanded="isTaskOpen(d, task)"
              @click="toggleTask(d, task)"
            >
              <span class="task-name" :class="{ 'is-edit': hasOp(task) }">{{ task.name }}</span>
              <span class="task-meta">
                {{ t('deviceSetting.taskFuncCode') }} {{ task.function_code }} ·
                {{ t('deviceSetting.taskCycle') }} {{ task.car_time }} ms ·
                {{ t('deviceSetting.taskRange') }} {{ task.start_address }} - {{ task.end_address }}
              </span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>

            <div v-show="isTaskOpen(d, task)" class="point-scroll">
              <table class="point-table">
                <thead>
                  <tr>
                    <th v-for="c in colsFor(task)" :key="c">{{ t(c) }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="p in rowsFor(task)" :key="p.id" :class="{ 'is-fault': isFaultRow(p) }">
                    <td class="pt-name">{{ p.name }}</td>
                    <td>
                      {{ p.address }} <span class="pt-sync">↕</span> {{ p.sync_address ?? '—' }}
                    </td>
                    <td>{{ p.data_type }}</td>
                    <td>{{ p.unit }}</td>
                    <td>{{ p.multi }}</td>
                    <td>{{ p.bit_flip }}</td>
                    <td>{{ p.calc_offset }}</td>
                    <td>{{ p.fault_code || '—' }}</td>
                    <td class="pt-num">{{ p.o_val }}</td>
                    <td class="pt-num">{{ convVal(p) ?? '—' }}</td>
                    <td v-if="hasOp(task)" class="pt-op">
                      <button type="button" class="pt-edit" @click="openEdit(task, p)">
                        {{ t('deviceSetting.edit') }}
                      </button>
                    </td>
                  </tr>
                </tbody>
                <tbody v-if="!rowsFor(task).length">
                  <tr>
                    <td class="pt-empty" :colspan="colsFor(task).length">
                      {{ t('deviceSetting.noPoints') }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- 关键字下无命中任务 -->
          <p v-if="!tasksFor(d).length" class="task-empty">{{ t('deviceSetting.noPoints') }}</p>
        </div>
      </Transition>
    </article>
  </div>

  <!-- 点位编辑弹窗（task_type 12 / 13 的点表「编辑」按钮打开） -->
  <PointEditDialog v-model="editVisible" :initial="editInitial" @submitted="fetchDevices" />
</template>

<style scoped lang="scss">
/* ---------- 工具条（固定在滚动区上方） ---------- */
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.7rem 1rem;
  flex-shrink: 0;
  margin-bottom: 1rem;
  padding: 0.7rem 0.9rem;
  border: 1px solid var(--ui-line);
  border-radius: 3px;
  background: var(--ui-steel);
}

.toolbar__field {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.toolbar__label {
  font-size: 0.82rem;
  color: var(--ui-text-2);
  white-space: nowrap;
}

.toolbar__select {
  width: 12rem;
}

.toolbar__search {
  width: 16rem;
}

/* ---------- 设备卡列表：唯一滚动区 ---------- */
.dev-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  /* 细滚动条 + 底部留隙，最后一张卡的阴影 / 悬停描边不被裁切 */
  padding-right: 0.2rem;
  padding-bottom: 0.4rem;
}

/* ---------- 设备卡 ---------- */
.dev-card {
  border: 1px solid var(--ui-line);
  border-radius: 3px;
  background: var(--ui-steel);
  transition: border-color 0.2s ease;

  & + & {
    margin-top: 0.8rem;
  }

  &:hover,
  &.is-open {
    border-color: var(--ui-accent-line);
  }
}

/* 卡片头：可点击展开 / 收起 */
.dev-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  /* 左侧设备名称与右侧点位数 / 箭头之间留出更明确的横向呼吸区 */
  gap: 1.5rem;
  width: 100%;
  padding: 0.75rem 1rem;
  text-align: left;
  background: transparent;
  border: none;
  border-radius: 3px 3px 0 0;
  cursor: pointer;
}

.dev-card__name {
  font-family: var(--ui-font-disp);
  font-size: 1.02rem;
  font-weight: 600;
  letter-spacing: 0.04em;

  em {
    margin-left: 0.5rem;
    font-size: 0.78rem;
    font-style: normal;
    letter-spacing: 0.06em;

    &.is-online {
      color: var(--ui-online);
    }
    &.is-alarm {
      color: var(--ui-alarm);
    }
    &.is-offline,
    &.is-unknown {
      // color: var(--ui-offline);
      color: var(--ui-alarm);
    }
  }
}

/* 右侧：点位数 + 展开箭头（展开时翻转） */
.dev-card__more {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex: none;
  font-size: 0.78rem;
  color: var(--ui-text-3);
  white-space: nowrap;

  b {
    font-family: var(--ui-font-mono);
    color: var(--ui-accent);
  }

  svg {
    width: 1rem;
    height: 1rem;
    transition: transform 0.25s ease;
  }
}

.dev-card.is-open .dev-card__more svg {
  transform: rotate(180deg);
}

/* ---------- 概览字段（自适应网格：大屏多列，手机两列） ---------- */
.dev-card__meta {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
  /* 行距保持不变，列（左右相邻字段）间距加大，避免字段贴在一起 */
  gap: 0.6rem 2rem;
  margin: 0;
  padding: 0 1rem 0.8rem;

  dt {
    font-size: 0.9rem;
    letter-spacing: 0.05em;
    color: var(--ui-text-3);
    white-space: nowrap;
  }

  dd {
    margin: 0.1rem 0 0;
    font-size: 0.86rem;
    color: var(--ui-text);
    overflow-wrap: anywhere;
  }
}

/* ---------- 点表详情（折叠区） ---------- */
.dev-card__detail {
  padding: 0.2rem 1rem 0.9rem;
  border-top: 1px dashed var(--ui-line);
}

/* ---------- 任务分块（每任务一段头信息 + 自己的点表） ---------- */
.task-block + .task-block {
  margin-top: 0.8rem;
}

/* 任务头：可点击展开 / 收起该任务的点表 */
.task-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  /* 任务名 / 采集参数 / 收起箭头之间的横向间隔 */
  gap: 0.4rem 1.5rem;
  width: 100%;
  padding: 0.5rem 0;
  text-align: left;
  background: transparent;
  border: none;
  cursor: pointer;
}

.task-head svg {
  flex: none;
  width: 1rem;
  height: 1rem;
  margin-left: auto;
  color: var(--ui-text-3);
  transition: transform 0.25s ease;
}

/* 展开时箭头翻转，与设备卡折叠头一致 */
.task-head.is-open svg {
  transform: rotate(180deg);
}

.task-head:hover .task-name {
  color: var(--ui-accent);
}

.task-name {
  font-family: var(--ui-font-disp);
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--ui-text);

  /* 可编辑任务（task_type 12/13）：统一主题色高亮，与无操作按钮的只读任务区分 */
  &.is-edit {
    color: var(--ui-accent);
  }
}

.task-meta {
  font-size: 0.85rem;
  letter-spacing: 0.04em;
  color: var(--ui-text-3);
}

.task-empty {
  padding: 1rem;
  font-size: 0.82rem;
  text-align: center;
  color: var(--ui-text-3);
}

/* 点位表容器：限高，超出后表格内部滚动（不把设备卡撑长） */
.point-scroll {
  max-height: 24rem;
  overflow: auto;
  -webkit-overflow-scrolling: touch;
}

.point-table {
  width: 100%;
  min-width: 58rem;
  border-collapse: collapse;
  /* 点位表为本模块核心读数区，字号独立放大（0.88rem），不与其他页面表格对齐 */
  font-size: 0.88rem;

  /* 表头吸附：表格内部滚动时保持列名可见（字号随点表整体放大，加粗区分） */
  th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 0.45rem 0.6rem;
    font-size: 0.92rem;
    font-weight: 600;
    text-align: left;
    letter-spacing: 0.04em;
    color: var(--ui-text-3);
    background: var(--ui-steel-2);
    border-bottom: 1px solid var(--ui-line-strong);
    white-space: nowrap;
  }

  td {
    padding: 0.42rem 0.6rem;
    color: var(--ui-text-2);
    border-bottom: 1px solid var(--ui-line);
    white-space: nowrap;
  }

  tbody tr:hover td {
    background: color-mix(in srgb, var(--ui-accent) 5%, transparent);
  }

  .pt-name {
    color: var(--ui-text);
  }

  /* 地址列分隔符：采集地址 ↕ 同步地址 */
  .pt-sync {
    margin: 0 0.15rem;
    color: var(--ui-text-3);
  }

  /* 数值列用等宽字体：对齐读数 */
  .pt-num {
    font-family: var(--ui-font-mono);
  }

  /* 当前触发的故障行 */
  tbody tr.is-fault td {
    color: var(--ui-danger);
  }

  .pt-empty {
    padding: 1.2rem;
    text-align: center;
    color: var(--ui-text-3);
  }
}

/* 「操作」列：紧凑编辑按钮 */
.pt-op {
  text-align: left;
}

.pt-edit {
  padding: 0.25rem 0.9rem;
  font-size: 0.8rem;
  letter-spacing: 0.04em;
  color: var(--ui-accent);
  background: transparent;
  border: 1px solid var(--ui-accent-line);
  border-radius: 3px;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;

  &:hover {
    color: var(--ui-text);
    background: var(--ui-accent-dim);
  }
}

/* ---------- 加载中 / 无匹配 ---------- */
.info-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.7rem;
  min-height: 8rem;
  border: 1px dashed var(--ui-line-strong);
  border-radius: 3px;
  text-align: center;
  color: var(--ui-text-3);
}

/* ---------- 过渡动画 ---------- */
.fold-enter-active,
.fold-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.fold-enter-from,
.fold-leave-to {
  opacity: 0;
  transform: translateY(-0.3rem);
}

/* ---------- 手机端适配 ---------- */
@media (max-width: 768px) {
  /* 手机端只固定工具条：标题 / 总览卡随内容一起滚，滚动容器换成父级 .page-body */
  .dev-list {
    flex: none;
    overflow: visible;
    padding-right: 0;
    padding-bottom: 0;
  }

  .toolbar {
    // position: sticky;
    // top: -2px;
    z-index: 5;
    // margin-bottom: 0;
    // padding: 0.6rem 0.8rem;
  }

  /* 工具条：下拉定宽，搜索框独占一行铺满，按钮自然换行 */
  .toolbar {
    gap: 0.6rem;
  }

  .toolbar__select {
    flex: none;
    width: 10.5rem;
  }

  .toolbar__search {
    flex: 1 1 100%;
    width: auto;
    min-width: 0;
  }

  /* 概览字段收紧为两列，左右列间距同步放大 */
  .dev-card__meta {
    grid-template-columns: repeat(2, 1fr);
    gap: 0.5rem 1.2rem;
  }

  .dev-card__head,
  .dev-card__meta,
  .dev-card__detail {
    padding-left: 0.7rem;
    padding-right: 0.7rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fold-enter-active,
  .fold-leave-active,
  .dev-card__more svg,
  .task-head svg {
    transition: none;
  }
}
</style>
