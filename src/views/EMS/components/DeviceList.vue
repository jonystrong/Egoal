<script setup lang="ts">
/**
 * 设备列表组件（工控机架式卡片网格）
 *
 * 职责：
 * - 拉取并展示接入设备清单（接口失败时静默回退到演示数据，保证大屏可用）
 * - 单选管理：点击或键盘（↑ / ↓ / Enter / Space）选中设备并通过 select 事件
 *   把完整设备参数抛给父组件（父组件携带参数跳转 ESS 详情页），Esc 取消选中
 * - 顶部实时统计（在线 / 告警 / 离线）与手动刷新
 *
 * 卡片造型：机架设备面板 —— 左右挂耳（带固定孔）、散热格栅面板、型号钢印，
 * 卡身以「字段名 + 值」逐行标注设备名称 / IP 地址 / 安装位置 / 运行状态。
 */
import { computed, nextTick, onMounted, ref, shallowRef, useId } from 'vue'
import { useI18n } from 'vue-i18n'
// TODO: 接口就绪后取消注释（与下方 loadDevices 中的调用一起恢复）
// import { getDeviceList } from '@/api/test'
import { MOCK_DEVICES, type DeviceItem } from '@/api/test'
import { statusClass, statusLabel } from '@/utils/deviceStatus'

const { t } = useI18n()

/** 当前选中设备 id：父组件可用 v-model:selected 双向绑定，不绑定时由组件内部自治 */
const selectedId = defineModel<DeviceItem['id'] | null>('selected', { default: null })

const emit = defineEmits<{
  /** 选中变化：device 为 null 表示取消选中 */
  select: [device: DeviceItem | null]
}>()

/** 演示设备清单见 @/api/test 的 MOCK_DEVICES（与详情页按 id 查询共用） */

const devices = shallowRef<DeviceItem[]>([])
const loading = ref(false)
/** 键盘漫游焦点所在的行下标 */
const focusedIndex = ref(0)

/** 顶部统计：未知状态不计入三种状态，总数以列表长度为准 */
const counts = computed(() => {
  let online = 0
  let alarm = 0
  let offline = 0
  for (const d of devices.value) {
    if (d.status === 'online') online += 1
    else if (d.status === 'alarm') alarm += 1
    else if (d.status === 'offline') offline += 1
  }
  return { total: devices.value.length, online, alarm, offline }
})

/** 加载设备清单：静默请求，失败时回退演示数据，避免大屏反复弹错误提示 */
async function loadDevices() {
  loading.value = true
  try {
    // const list = await getDeviceList({ pageNum: 1, pageSize: 100 })
    devices.value = MOCK_DEVICES
    focusedIndex.value = 0
  } catch {
    devices.value = MOCK_DEVICES
  } finally {
    loading.value = false
  }
}

/** 选中一台设备并通知父组件（父组件携带完整参数跳转 ESS 详情页） */
function selectDevice(device: DeviceItem) {
  selectedId.value = device.id
  emit('select', device)
}

/* ---------------- 键盘导航（listbox 语义） ---------------- */

const listId = useId()
/** 行元素注册表：键盘导航时把目标行滚动到可视区域 */
const rowEls = new Map<number, HTMLElement>()

function setRowRef(device: DeviceItem, el: unknown) {
  if (el instanceof HTMLElement) rowEls.set(device.id, el)
  else rowEls.delete(device.id)
}

/** 尊重系统「减少动态效果」设置 */
function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}

function scrollRowIntoView(index: number) {
  const device = devices.value[index]
  rowEls.get(device?.id ?? -1)?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() })
}

function onListKeydown(event: KeyboardEvent) {
  const max = devices.value.length - 1
  if (max < 0) return
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      focusedIndex.value = Math.min(focusedIndex.value + 1, max)
      break
    case 'ArrowUp':
      event.preventDefault()
      focusedIndex.value = Math.max(focusedIndex.value - 1, 0)
      break
    case 'Enter':
    case ' ':
      event.preventDefault()
      selectDevice(devices.value[focusedIndex.value]!)
      return
    case 'Escape':
      if (selectedId.value !== null) {
        event.preventDefault()
        selectedId.value = null
        emit('select', null)
      }
      return
    default:
      return
  }
  nextTick(() => scrollRowIntoView(focusedIndex.value))
}

onMounted(loadDevices)

/** 暴露刷新能力给父组件 */
defineExpose({ refresh: loadDevices })
</script>

<template>
  <section class="device-list">
    <!-- 顶部：实时统计 + 刷新 -->
    <div class="device-list__bar">
      <p class="device-list__counts" :aria-label="t('deviceList.statsAria')">
        <span class="count">{{ t('deviceList.total', { total: counts.total }) }}</span>
        <span class="count is-online"
          ><i class="led" aria-hidden="true"></i>{{ t('status.online') }} {{ counts.online }}</span
        >
        <span class="count is-alarm"
          ><i class="led" aria-hidden="true"></i>{{ t('status.alarm') }} {{ counts.alarm }}</span
        >
        <span class="count is-offline"
          ><i class="led" aria-hidden="true"></i>{{ t('status.offline') }}
          {{ counts.offline }}</span
        >
      </p>
      <button type="button" class="steel-btn" :disabled="loading" @click="loadDevices">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M23 4v6h-6" />
          <path d="M1 20v-6h6" />
          <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10" />
          <path d="M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
        </svg>
        {{ t('common.refresh') }}
      </button>
    </div>

    <!-- 加载中 -->
    <div v-if="loading" class="device-list__state" role="status">
      <span class="spinner" aria-hidden="true"></span>
      <span>{{ t('deviceList.loading') }}</span>
    </div>

    <!-- 空状态：说明原因并给出下一步动作 -->
    <div v-else-if="devices.length === 0" class="device-list__state">
      <p class="empty-title">{{ t('deviceList.emptyTitle') }}</p>
      <p class="empty-hint">{{ t('deviceList.emptyHint') }}</p>
      <button type="button" class="steel-btn" @click="loadDevices">{{ t('common.reload') }}</button>
    </div>

    <!-- 设备卡片网格：每张卡片是一台「上架设备」 -->
    <ul
      v-else
      :id="listId"
      class="device-list__rows"
      role="listbox"
      :aria-label="t('deviceList.listAria')"
      @keydown="onListKeydown"
    >
      <li
        v-for="(device, index) in devices"
        :key="device.id"
        :id="`${listId}-option-${device.id}`"
        :ref="(el) => setRowRef(device, el)"
        role="option"
        class="rack"
        :class="[statusClass(device.status), { 'is-selected': device.id === selectedId }]"
        :aria-selected="device.id === selectedId"
        :tabindex="index === focusedIndex ? 0 : -1"
        @click="selectDevice(device)"
        @focus="focusedIndex = index"
      >
        <!-- 机架面板：散热格栅 + 状态灯 + 型号钢印（纯装饰，数据在下方铭牌区） -->
        <div class="rack__panel" aria-hidden="true">
          <i class="rack__led"></i>
          <span class="rack__vents"></span>
          <span class="rack__model">{{ device.type }}</span>
        </div>

        <!-- 铭牌数据：字段名 + 值 -->
        <div class="rack__body">
          <div class="cell">
            <span class="cell__label">{{ t('device.name') }}</span>
            <span class="cell__value">{{ device.name }}</span>
          </div>
          <div class="cell">
            <span class="cell__label">{{ t('device.ip') }}</span>
            <span class="cell__value is-mono">{{ device.ip }}</span>
          </div>
          <div class="cell">
            <span class="cell__label">{{ t('device.location') }}</span>
            <span class="cell__value">{{ device.location }}</span>
          </div>
          <div class="cell">
            <span class="cell__label">{{ t('device.status') }}</span>
            <span class="cell__value is-status">
              <i class="cell__lamp" aria-hidden="true"></i>{{ statusLabel(device.status) }}
            </span>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped lang="scss">
.device-list {
  /* 主题令牌：对齐全局工业主题 */
  --dl-accent: var(--ui-accent);
  --dl-online: var(--ui-online);
  --dl-alarm: var(--ui-alarm);
  --dl-offline: var(--ui-offline);
  --dl-text: var(--ui-text);
  --dl-text-dim: var(--ui-text-2);
  --dl-mono: var(--ui-font-mono);

  width: 100%;
  color: var(--dl-text);

  .count.is-online,
  .rack.is-online {
    --status-color: var(--dl-online);
  }
  .count.is-alarm,
  .rack.is-alarm {
    --status-color: var(--dl-alarm);
  }
  .count.is-offline,
  .rack.is-offline,
  .rack.is-unknown {
    --status-color: var(--dl-offline);
  }
}

/* ---------- 顶部工具栏 ---------- */

.device-list__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0 0.2rem 0.7rem;
}

.device-list__counts {
  display: flex;
  align-items: center;
  gap: 1.2rem;
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
  color: var(--dl-text-dim);
}

.count {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;

  &.is-online,
  &.is-alarm,
  &.is-offline {
    color: var(--status-color);
  }
}

/* 统计灯：PLC 方形指示灯，实心通电、空心断开 */
.led {
  width: 0.48rem;
  height: 0.48rem;
  flex: none;
  border-radius: 1px;
  background: var(--status-color, var(--dl-offline));
  box-shadow:
    inset 0 -0.08rem 0.1rem rgba(0, 0, 0, 0.5),
    0 0 0.35rem var(--status-color, transparent);
}

.count.is-offline .led {
  background: transparent;
  border: 1px solid var(--status-color);
  box-shadow: none;
}

/* ---------- 卡片网格 ---------- */

.device-list__rows {
  display: grid;
  /* min(20rem, 100%) 保证超窄容器也能收成单列不溢出 */
  grid-template-columns: repeat(auto-fill, minmax(min(20rem, 100%), 1fr));
  gap: 0.9rem;
  padding: 0.8rem 0 0.2rem;
}

/* ---------- 机架设备卡片 ---------- */

.rack {
  position: relative;
  border: 1px solid var(--ui-line);
  border-radius: 2px;
  background: var(--ui-steel);
  cursor: pointer;
  user-select: none;
  /* 左侧状态色边缘条：一眼区分设备状态（颜色由 is-online/is-alarm/is-offline 注入） */
  box-shadow: inset 0.18rem 0 0 0 var(--status-color, var(--dl-offline));
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    transform 0.15s ease,
    box-shadow 0.15s ease;

  &:hover {
    background: var(--ui-steel-2);
    border-color: rgba(0, 208, 224, 0.3);
    /* 悬浮上浮：设备「抽出机架」的物理感 */
    transform: translateY(-0.12rem);
    box-shadow:
      inset 0.18rem 0 0 0 var(--status-color, var(--dl-offline)),
      0 0.35rem 0.9rem rgba(0, 0, 0, 0.35);
  }

  &:focus-visible {
    outline: 1px dashed var(--ui-accent-line);
    outline-offset: 0.15rem;
  }

  /* 选中态：信号色描边 + 对角四角括号（HMI 的聚焦语言） */
  &.is-selected {
    background: linear-gradient(180deg, var(--ui-steel-2) 0%, var(--ui-steel) 30%);
    border-color: rgba(0, 208, 224, 0.6);
    /* 选中态：信号辉光，聚焦当前设备 */
    box-shadow:
      inset 0.18rem 0 0 0 var(--status-color, var(--dl-offline)),
      0 0 0.9rem rgba(0, 208, 224, 0.25);

    &::before,
    &::after {
      content: '';
      position: absolute;
      width: 0.8rem;
      height: 0.8rem;
      pointer-events: none;
    }

    &::before {
      top: -0.1rem;
      left: -0.1rem;
      border-top: 0.14rem solid var(--dl-accent);
      border-left: 0.14rem solid var(--dl-accent);
    }

    &::after {
      bottom: -0.1rem;
      right: -0.1rem;
      border-bottom: 0.14rem solid var(--dl-accent);
      border-right: 0.14rem solid var(--dl-accent);
    }
  }
}

/* 机架面板：散热格栅 + 状态灯 + 型号钢印 */
.rack__panel {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  height: 2.1rem;
  padding: 0 1.4rem;
  background: var(--ui-steel-2);
  border-bottom: 1px solid var(--ui-line);
  border-radius: 2px 2px 0 0;

  /* 左右挂耳：带固定孔的钣金件 */
  &::before,
  &::after {
    content: '';
    position: absolute;
    top: 15%;
    bottom: 15%;
    width: 0.42rem;
    background-color: var(--ui-steel-2);
    background-image: radial-gradient(
      circle at 50% 50%,
      var(--ui-bg-deep) 0 1px,
      transparent 1.6px
    );
    border: 1px solid var(--ui-line-strong);
  }

  &::before {
    left: -0.42rem;
    border-right: none;
    border-radius: 2px 0 0 2px;
  }

  &::after {
    right: -0.42rem;
    border-left: none;
    border-radius: 0 2px 2px 0;
  }
}

/* 面板状态灯：与设备状态联动，告警硬闪烁 */
.rack__led {
  width: 0.48rem;
  height: 0.48rem;
  flex: none;
  border-radius: 1px;
  background: var(--status-color, var(--dl-offline));
  box-shadow:
    inset 0 -0.08rem 0.1rem rgba(0, 0, 0, 0.5),
    0 0 0.35rem var(--status-color, transparent);
}

.rack.is-offline .rack__led,
.rack.is-unknown .rack__led {
  background: transparent;
  border: 1px solid var(--status-color);
  box-shadow: none;
}

.rack.is-alarm .rack__led {
  animation: lamp-blink 1s linear infinite;
}

@keyframes lamp-blink {
  0%,
  49% {
    opacity: 1;
  }
  50%,
  100% {
    opacity: 0.2;
  }
}

/* 散热格栅：横向钣金百叶 */
.rack__vents {
  flex: 1;
  height: 0.85rem;
  background: repeating-linear-gradient(
    180deg,
    rgba(158, 176, 194, 0.18) 0,
    rgba(158, 176, 194, 0.18) 1px,
    transparent 1px,
    transparent 0.24rem
  );
}

/* 型号钢印 */
.rack__model {
  font-family: var(--dl-mono);
  font-size: 0.62rem;
  letter-spacing: 0.12em;
  color: var(--ui-text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 45%;
}

/* ---------- 铭牌数据：字段名 + 值 ---------- */

.rack__body {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.85rem 1.1rem 0.95rem;
}

.cell {
  display: grid;
  grid-template-columns: 5.2rem minmax(0, 1fr);
  align-items: center;
  gap: 0.6rem;
}

.cell__label {
  font-size: 0.78rem;
  color: var(--ui-text-3);
  letter-spacing: 0.05em;
}

.cell__value {
  font-size: 0.9rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &.is-mono {
    font-family: var(--dl-mono);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.02em;
  }

  &.is-status {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-weight: 500;
    color: var(--status-color, var(--dl-offline));
  }
}

/* 状态值前方的小指示灯 */
.cell__lamp {
  width: 0.4rem;
  height: 0.4rem;
  flex: none;
  border-radius: 1px;
  background: var(--status-color, var(--dl-offline));
  box-shadow:
    inset 0 -0.06rem 0.08rem rgba(0, 0, 0, 0.5),
    0 0 0.3rem var(--status-color, transparent);
}

.rack.is-offline .cell__lamp,
.rack.is-unknown .cell__lamp {
  background: transparent;
  border: 1px solid var(--status-color);
  box-shadow: none;
}

/* ---------- 加载 / 空状态 ---------- */

.device-list__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.7rem;
  min-height: 16rem;
  border: 1px dashed var(--ui-line-strong);
  border-radius: 3px;
  font-size: 0.9rem;
  color: var(--dl-text-dim);
  text-align: center;

  .empty-title {
    font-size: 1rem;
    color: var(--dl-text);
  }

  .empty-hint {
    font-size: 0.82rem;
  }

  .steel-btn {
    margin-top: 0.3rem;
  }
}

.spinner {
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 50%;
  border: 0.14rem solid rgba(0, 208, 224, 0.15);
  border-top-color: var(--dl-accent);
  animation: dl-spin 0.8s linear infinite;
}

@keyframes dl-spin {
  to {
    transform: rotate(360deg);
  }
}

/* ---------- 减少动态效果：关闭告警闪烁 / 旋转 / 过渡 ---------- */

@media (prefers-reduced-motion: reduce) {
  .rack,
  .steel-btn {
    transition: none;
  }

  /* 悬浮上浮属装饰性位移，减少动态效果时禁用 */
  .rack:hover {
    transform: none;
  }

  .rack.is-alarm .rack__led,
  .spinner {
    animation: none;
  }
}
</style>
