<script setup lang="ts">
/**
 * 站级能量流单线图（EMS 中栏）
 *
 * 样式取自 CSEMS 站级大屏设计稿的「站级能量流单线图」：
 * 主回路 10kV 进线 → 关口计量表 → 交流母线 → 馈线，站用变 / 辅机 为下方支路；
 * 连接线带流动虚线与潮流粒子，方向跟随充放电状态。
 *
 * 能量柜沿交流母线引出的馈线上 / 下间隔排布（单线图支路画法），最多 6 个，
 * 超出部分收进线端的「⋯ +N」，点击弹出能量柜清单弹窗；点击能量柜进入对应 ESS 页面。
 *
 * 整张图按 980×430 的设计坐标绘制，外层根据容器尺寸等比缩放，任何分辨率下都完整落在一屏内。
 * 功率 / SOC / 电压等为示意值，TODO: 接入实时接口后由接口下发。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import CabinetCard from '@/components/smart/CabinetCard.vue'
import type { Cabinet } from '@/components/smart/types'

const props = defineProps<{
  /** 能量柜清单 */
  cabinets: Cabinet[]
  /** 站级有功功率 kW（+放电 / −充电） */
  power: number
}>()

const emit = defineEmits<{
  /** 点击「⋯ +N」：请求弹窗查看全部能量柜 */
  open: []
  /** 点击某个能量柜 */
  select: [cabinet: Cabinet]
}>()

const { t } = useI18n()

/** 设计坐标下的画布尺寸 */
const CANVAS_W = 980
const CANVAS_H = 430
/** 站用负荷 kW（示意值） */
const LOAD_KW = 18
/** 功率绝对值低于该值视为待机 kW */
const IDLE_KW = 0.5

/* ---------- 能量柜支路：沿馈线上 / 下间隔排布 ---------- */
/** 柜体缩放比例：卡片按设计尺寸 132×244（含侧板 141 宽）整体缩小 */
const CAB_SCALE = 0.76
const CAB_W = 141 * CAB_SCALE
const CAB_H = 244 * CAB_SCALE
/** 馈线 y 坐标与支线长度 */
const FEEDER_Y = 215
const STUB_LEN = 20
/** 最多直接排 6 个，其余收进「⋯ +N」 */
const MAX_VISIBLE = 6
/** 各柜位 x 坐标：偶数位在馈线上方、奇数位在下方，横向交错避免同侧重叠 */
const SLOT_XS = [380, 470, 560, 650, 740, 830]
/** 「⋯ +N」收口 x 坐标与宽度（画布坐标；纵向中心即馈线 FEEDER_Y，样式在 .sld__more 固定为 48×28） */
const MORE_X = 910
const MORE_W = 48

type LaneKind = 'grid' | 'pwr' | 'aux'
interface Lane {
  d: string
  /** grid 交流侧（关口表前后）/ pwr 直流馈线（母线 → 柜位支路）/ aux 站用负荷支路 */
  kind: LaneKind
  /** 潮流粒子数量 */
  dots: number
  /** 是否为母线段（底色用渐变） */
  bus?: boolean
  /** 通往离线柜的支路：虚线与粒子熄灭 */
  off?: boolean
}

const LANE_WIDTH: Record<LaneKind, number> = { grid: 2.6, pwr: 3, aux: 2.4 }

/** 基准连接线（按「电网 → 母线 → 馈线」正向绘制），柜位支线由 slots 动态生成 */
const BASE_LANES: Lane[] = [
  { d: 'M112 215H138', kind: 'grid', dots: 3 },
  { d: 'M234 215H260', kind: 'grid', dots: 3 },
  { d: `M300 215H${MORE_X + MORE_W / 2}`, kind: 'pwr', dots: 8, bus: true },
  { d: 'M280 243V304', kind: 'aux', dots: 3 },
]

/** 直接展示的柜位：上下交错，最多 6 个 */
const slots = computed(() => {
  const count = Math.min(props.cabinets.length, MAX_VISIBLE)
  return Array.from({ length: count }, (_, i) => {
    const top = i % 2 === 0
    const x = SLOT_XS[i]!
    return {
      cabinet: props.cabinets[i]!,
      x,
      y: top ? FEEDER_Y - STUB_LEN - CAB_H : FEEDER_Y + STUB_LEN,
      top,
      cx: x + CAB_W / 2,
    }
  })
})

/** 超出 6 个而被收起的数量 */
const hiddenCount = computed(() => Math.max(0, props.cabinets.length - MAX_VISIBLE))

/** 全部连接线：基准线 + 柜位支线 */
const lanes = computed<Lane[]>(() => [
  ...BASE_LANES,
  ...slots.value.map<Lane>((s) => ({
    d: s.top
      ? `M${fmt(s.cx)} ${fmt(s.y + CAB_H)}V${FEEDER_Y}`
      : `M${fmt(s.cx)} ${FEEDER_Y}V${fmt(s.y)}`,
    kind: 'pwr',
    dots: 2,
    off: s.cabinet.state === 'off',
  })),
])

const fmt = (n: number) => (Math.round(n * 10) / 10).toString()

const fmt1 = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

const mode = computed(() =>
  props.power > IDLE_KW ? 'discharge' : props.power < -IDLE_KW ? 'charge' : 'idle',
)
/** 关口表净功率：正 = 上网，负 = 受电 */
const gridKw = computed(() => props.power - LOAD_KW)
const exporting = computed(() => gridKw.value >= 0)
const gridText = computed(
  () =>
    `${t(exporting.value ? 'diagram.export' : 'diagram.import')} ${fmt1(Math.abs(gridKw.value))} kW`,
)

/** 连接线状态类：放电时主回路潮流反向；无潮流 / 通往离线柜时熄灭 */
function laneState(lane: Lane) {
  if (lane.kind === 'aux') return { 'is-rev': false, 'is-dim': false }
  const idle = lane.kind === 'grid' ? Math.abs(gridKw.value) < 0.6 : mode.value === 'idle'
  return { 'is-rev': mode.value === 'discharge', 'is-dim': idle || !!lane.off }
}

/* ---------- 等比缩放：设计坐标 → 容器实际尺寸 ---------- */
const host = ref<HTMLElement>()
const scale = ref(0)
let observer: ResizeObserver | null = null

function fit() {
  const el = host.value
  if (!el?.clientWidth || !el.clientHeight) return
  scale.value = Math.min(el.clientWidth / CANVAS_W, el.clientHeight / CANVAS_H)
}

onMounted(() => {
  fit()
  observer = new ResizeObserver(fit)
  if (host.value) observer.observe(host.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <section class="panel sld-panel">
    <div class="panel__head">
      <div class="panel__title">
        <i class="panel__bar" aria-hidden="true"></i>
        <h2>{{ t('diagram.title') }}</h2>
        <span class="panel__en">{{ t('diagram.en') }}</span>
      </div>
      <div class="panel__side">
        <div class="sld__legend">
          <span><i class="sld__key sld__key--ac"></i>{{ t('diagram.legendAc') }}</span>
          <span><i class="sld__key sld__key--aux"></i>{{ t('diagram.legendLoad') }}</span>
          <span><i class="sld__key sld__key--meter"></i>{{ t('diagram.legendMeter') }}</span>
        </div>
        <span class="panel__live"><i aria-hidden="true"></i>{{ t('diagram.live') }}</span>
      </div>
    </div>

    <div class="panel__body">
      <div ref="host" class="sld">
        <div
          class="sld__stage"
          :style="{ transform: `translate(-50%, -50%) scale(${scale})` }"
          :aria-hidden="scale === 0"
        >
          <svg
            class="sld__svg"
            :viewBox="`0 0 ${CANVAS_W} ${CANVAS_H}`"
            role="img"
            :aria-label="t('diagram.title')"
          >
            <defs>
              <linearGradient id="sld-bus" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#0891b2" />
                <stop offset="1" stop-color="#00e5ff" />
              </linearGradient>
              <filter id="sld-glow" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="3.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <!-- 连接线：底色线 + 流动虚线（含柜位支线） -->
            <g v-for="lane in lanes" :key="lane.d" class="sld__lane" :class="laneState(lane)">
              <path
                class="sld__wire"
                :class="{ 'is-bus': lane.bus }"
                :d="lane.d"
                :stroke-width="LANE_WIDTH[lane.kind]"
              />
              <path
                class="sld__flow"
                :class="`sld__flow--${lane.kind}`"
                :d="lane.d"
                :stroke-width="LANE_WIDTH[lane.kind]"
              />
            </g>
            <!-- 潮流粒子 -->
            <g
              v-for="lane in lanes"
              :key="`dots-${lane.d}`"
              class="sld__dots"
              :class="laneState(lane)"
            >
              <circle
                v-for="k in lane.dots"
                :key="k"
                class="sld__dot"
                :class="`sld__dot--${lane.kind}`"
                r="3"
                :style="`offset-path: path('${lane.d}'); animation-delay: -${((k - 1) / lane.dots) * 2.4}s`"
              />
            </g>

            <!-- 10 kV 进线 -->
            <g class="sld__node sld__node--kv">
              <rect x="16" y="185" width="96" height="60" rx="4" />
              <path class="sld__kv-icon" d="M42 200H86M64 200V212M44 212H84V232M44 232H84" />
              <text class="sld__t sld__t--name" x="64" y="226" text-anchor="middle">10 kV</text>
            </g>

            <!-- 并网计量柜 -->
            <g class="sld__node sld__node--meter">
              <rect x="138" y="187" width="96" height="56" rx="3" />
              <circle class="sld__meter-icon" cx="156" cy="215" r="9" />
              <path class="sld__meter-icon" d="M150 215l4 4 7-8.5" />
              <text class="sld__t sld__t--name" x="199" y="212" text-anchor="middle">
                {{ t('diagram.meter') }}
              </text>
              <text class="sld__t sld__t--sub" x="199" y="228" text-anchor="middle">METER-01</text>
            </g>

            <!-- 交流母线 -->
            <g class="sld__node sld__node--bus">
              <rect x="260" y="187" width="40" height="56" rx="3" />
              <rect class="sld__bus-fill" x="267" y="194" width="26" height="42" />
              <text class="sld__t sld__t--sub" x="280" y="259" text-anchor="middle">AC 380V</text>
            </g>

            <!-- 站用变 / 辅机 -->
            <g class="sld__node sld__node--aux">
              <rect x="226" y="304" width="108" height="58" rx="4" />
              <text class="sld__t sld__t--aux" x="280" y="327" text-anchor="middle">
                {{ t('diagram.auxLoad') }}
              </text>
              <text class="sld__t sld__t--sub sld__t--aux-sub" x="280" y="345" text-anchor="middle">
                LOAD · {{ LOAD_KW }} kW
              </text>
            </g>

            <!-- 潮流标注（关口表侧） -->
            <text
              class="sld__t sld__t--flow"
              :class="exporting ? 'is-export' : 'is-import'"
              x="64"
              y="267"
              text-anchor="middle"
            >
              {{ gridText }}
            </text>

            <!-- 关口表侧潮流方向箭头 -->
            <g
              class="sld__arrow"
              :class="[exporting ? 'is-export' : 'is-import', { 'is-dim': Math.abs(gridKw) < 0.6 }]"
              :transform="`translate(125 215)${exporting ? ' rotate(180)' : ''}`"
            >
              <path d="M0 0l-11 -6.5v13z" />
            </g>

            <!-- 馈线末端子（被「⋯ +N」覆盖时不可见） -->
            <rect
              class="sld__term"
              :x="MORE_X + MORE_W / 2 - 4"
              :y="FEEDER_Y - 4"
              width="8"
              height="8"
            />
          </svg>

          <!-- 能量柜：沿馈线上 / 下间隔排布 -->
          <div
            v-for="slot in slots"
            :key="slot.cabinet.id"
            class="sld__cab"
            :style="{ left: `${slot.x}px`, top: `${slot.y}px` }"
          >
            <div class="sld__cab-inner">
              <CabinetCard
                class="cab--mini"
                :cabinet="slot.cabinet"
                @select="emit('select', slot.cabinet)"
              />
            </div>
          </div>

          <!-- 超出 6 个：收进「⋯ +N」，点击弹出全部能量柜 -->
          <button
            v-if="hiddenCount"
            type="button"
            class="sld__more"
            :title="t('diagram.viewAllTip')"
            :aria-label="t('diagram.viewAllTip')"
            @click="emit('open')"
          >
            <span class="sld__more-dots">⋯</span>
            <b>+{{ hiddenCount }}</b>
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
/* 设计稿配色：青 = 交流侧 / 充放电回路，紫 = 站用负荷回路，绿 = 计量与保护 */
.sld-panel {
  --sld-cy: #00e5ff;
  --sld-te: #3ddc84;
  --sld-pu: #a78bfa;
  --sld-wire: #3f6f9c;
  --sld-label: #6f96c0;
  --sld-mono: 'Cascadia Mono', Consolas, 'SF Mono', 'Courier New', monospace;

  .panel__side {
    display: flex;
    align-items: center;
    gap: clamp(10px, 1vw, 20px);
    min-width: 0;
  }
  /* 窄屏下让出空间给图例 */
  @media (max-width: 1700px) {
    .panel__en {
      display: none;
    }
  }
}

.sld__legend {
  display: flex;
  align-items: center;
  gap: clamp(10px, 1.04vw, 20px);
  font-size: clamp(9px, 0.57vw, 11px);
  color: var(--muted);
  white-space: nowrap;
}
.sld__legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.sld__key {
  width: 16px;
  height: 2px;
  flex: none;
}
.sld__key--ac {
  background: var(--sld-cy);
}
.sld__key--aux {
  background: var(--sld-pu);
}
.sld__key--pcs {
  background: var(--sld-am);
}
.sld__key--meter {
  background: var(--sld-te);
}

/* ---------- 画布：设计坐标 980×430，整体等比缩放并居中 ---------- */
.sld {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.sld__stage {
  --cab-s: 0.76;

  position: absolute;
  left: 50%;
  top: 50%;
  width: 980px;
  height: 430px;
  transform-origin: center;
}
.sld__svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

/* ---------- 连接线与潮流 ---------- */
.sld__lane {
  fill: none;
  stroke-linecap: round;
}
.sld__wire {
  stroke: var(--sld-wire);
}
.sld__wire.is-bus {
  stroke: url('#sld-bus');
}
.sld__flow {
  stroke-dasharray: 7 11;
  animation: sld-dash 1s linear infinite;
}
.sld__flow--grid,
.sld__flow--pwr {
  stroke: var(--sld-cy);
}
.sld__flow--aux {
  stroke: var(--sld-pu);
}
.sld__term {
  fill: rgba(0, 229, 255, 0.55);
  stroke: none;
}
.sld__dot {
  filter: url('#sld-glow');
  animation: sld-travel 2.4s linear infinite;
}
.sld__dot--grid,
.sld__dot--pwr {
  fill: var(--sld-cy);
}
.sld__dot--aux {
  fill: var(--sld-pu);
}
/* 放电：主回路潮流反向；无潮流 / 通往离线柜：虚线与粒子熄灭 */
.is-rev.sld__lane .sld__flow,
.is-rev.sld__dots .sld__dot {
  animation-direction: reverse;
}
.is-dim.sld__lane .sld__flow {
  opacity: 0.3;
  animation-play-state: paused;
}
.is-dim.sld__dots .sld__dot {
  opacity: 0.12;
  animation-play-state: paused;
}
.sld__arrow {
  opacity: 0.95;
  filter: url('#sld-glow');
}
.sld__arrow.is-export {
  fill: var(--sld-cy);
}
.sld__arrow.is-import {
  fill: var(--sld-te);
}
.sld__arrow.is-dim {
  opacity: 0.12;
}
@keyframes sld-dash {
  to {
    stroke-dashoffset: -18;
  }
}
@keyframes sld-travel {
  from {
    offset-distance: 0%;
  }
  to {
    offset-distance: 100%;
  }
}
@keyframes sld-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.3;
  }
}

/* ---------- 设备节点 ---------- */
.sld__t {
  font-family: var(--sld-mono);
  font-size: 10.5px;
  user-select: none;
}
.sld__t--name,
.sld__t--aux {
  font-family: var(--font-sans);
}
.sld__t--name {
  font-size: 12px;
  fill: #cfe6ff;
}
.sld__t--sub {
  fill: var(--sld-label);
}
.sld__t--aux {
  font-size: 12.5px;
  fill: #c9b6ff;
}
.sld__t--aux-sub {
  fill: #8f7cc4;
}
.sld__t--flow.is-export {
  fill: #8fb6dc;
}
.sld__t--flow.is-import {
  fill: #6fd8b4;
}

.sld__node rect {
  stroke-width: 1;
}
.sld__node--kv rect {
  fill: rgba(14, 34, 58, 0.92);
  stroke: rgba(64, 180, 255, 0.35);
}
.sld__kv-icon {
  fill: none;
  stroke: #7fb8e8;
  stroke-width: 1.6;
}
.sld__node--meter rect {
  fill: rgba(10, 26, 46, 0.95);
  stroke: rgba(61, 220, 132, 0.5);
}
.sld__meter-icon {
  fill: none;
  stroke: var(--sld-te);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.sld__node--bus rect {
  fill: rgba(10, 26, 46, 0.95);
  stroke: rgba(0, 229, 255, 0.5);
}
.sld__bus-fill {
  opacity: 0.22;
  fill: url('#sld-bus');
}
.sld__node--aux rect {
  fill: rgba(12, 30, 52, 0.95);
  stroke: rgba(167, 139, 250, 0.5);
}

/* ---------- 能量柜支路：上 / 下间隔排布 ---------- */
.sld__cab {
  position: absolute;
  width: calc(141px * var(--cab-s));
  height: calc(244px * var(--cab-s));
}
/* 缩放层：卡片保持设计尺寸，内部结构与悬停动效和原尺寸一致 */
.sld__cab-inner {
  position: absolute;
  left: 0;
  top: 0;
  transform: scale(var(--cab-s));
  transform-origin: left top;
}

/* 「⋯ +N」收口：线端小胶囊，点击弹出全部能量柜 */
.sld__more {
  position: absolute;
  left: 910px;
  top: 201px;
  width: 48px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 0 8px;
  font-family: var(--sld-mono);
  color: #9fe8ff;
  background: rgba(10, 26, 46, 0.95);
  border: 1px solid rgba(0, 229, 255, 0.45);
  border-radius: 14px;
  cursor: pointer;
  transition:
    background-color 0.2s ease,
    color 0.2s ease,
    box-shadow 0.2s ease;
}
.sld__more:hover,
.sld__more:focus-visible {
  color: #fff;
  background: rgba(0, 229, 255, 0.18);
  box-shadow: 0 0 14px rgba(0, 229, 255, 0.4);
  outline: none;
}
.sld__more-dots {
  font-size: 15px;
  line-height: 1;
  letter-spacing: 1px;
  transform: translateY(-2px);
}
.sld__more b {
  font-size: 10.5px;
  font-weight: 600;
}

@media (prefers-reduced-motion: reduce) {
  .sld__flow,
  .sld__dot {
    animation: none;
  }
  .sld__flow {
    stroke-dasharray: none;
  }
  .sld__more {
    transition: none;
  }
}
</style>
