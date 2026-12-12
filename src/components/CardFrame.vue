<script lang="ts">
/** 实例序号：渐变/图案/遮罩 ID 随实例生成，避免多实例冲突 */
let seq = 0
</script>

<script setup lang="ts">
/**
 * CardFrame - 大屏科技风卡片装饰框（对齐 card-frame.html 盒语言）
 *
 * 纯装饰容器：右上/左下 16px 切角外形 + 渐变底/渐变描边 + 电路纹理背板
 * （对角渐隐）+ 左上/右下 HUD 角标（辉光）+ 顶部流光带（SMIL 平移循环）。
 * 告警态（warn）：装饰转红、流光加速并叠加呼吸。
 * 文字与数据由父级在本组件之后自行绘制，组件只负责"盒子"。
 *
 * 渐变/图案/遮罩 defs 随实例自带（ID 按实例序号生成），可同画布多实例共存；
 * 底色/描边随亮暗主题响应式切换（utils/theme 的 themeMode）。
 */
import { computed } from 'vue'
import { themeMode } from '@/utils/theme'

const props = withDefaults(
  defineProps<{
    /** 左上角 x */
    x: number
    /** 左上角 y */
    y: number
    /** 宽 */
    w: number
    /** 高 */
    h: number
    /** 右上 / 左下切角尺寸 */
    c?: number
    /** HUD 角标与流光带主题色 */
    hud?: 'blue' | 'amber' | 'green' | 'red'
    /** 告警态：装饰转红 + 流光加速 + 呼吸 */
    warn?: boolean
  }>(),
  { c: 16, hud: 'green', warn: false },
)

const uid = `cf${++seq}`

const isDark = computed(() => themeMode.value === 'dark')
/** 告警态覆盖主题色为红 */
const effHud = computed(() => (props.warn ? 'red' : props.hud))

/** 渐变底 / 描边端色随主题切换 */
const bgTop = computed(() =>
  isDark.value ? 'rgba(20, 44, 68, 0.94)' : 'rgba(255, 255, 255, 0.92)',
)
const bgBottom = computed(() =>
  isDark.value ? 'rgba(10, 24, 40, 0.94)' : 'rgba(240, 246, 250, 0.92)',
)
const strokeA = computed(() =>
  isDark.value ? 'rgba(83, 180, 214, 0.5)' : 'rgba(11, 143, 136, 0.45)',
)
const strokeB = computed(() =>
  isDark.value ? 'rgba(83, 180, 214, 0.14)' : 'rgba(11, 143, 136, 0.14)',
)

/** 流光带主题色（亮色系辉光色，亮底上同样可见） */
const ACCENT_HEX: Record<NonNullable<typeof props.hud>, string> = {
  blue: '#4d92ff',
  amber: '#ffb648',
  green: '#46d69a',
  red: '#ff6b7a',
}
const accent = computed(() => ACCENT_HEX[effHud.value])
/** 告警态流光加速（对齐 card-frame .alert 的 2s） */
const dur = computed(() => (props.warn ? '2s' : '3.5s'))

/** 外形路径：右上 / 左下切角 */
const shapePath = computed(() => {
  const { x, y, w, h, c } = props
  return `M${x} ${y} H${x + w - c} L${x + w} ${y + c} V${y + h} H${x + c} L${x} ${y + h - c} Z`
})

</script>

<template>
  <g class="card-frame" :class="`is-${effHud}`">
    <defs>
      <linearGradient :id="`${uid}-bg`" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" :stop-color="bgTop" />
        <stop offset="1" :stop-color="bgBottom" />
      </linearGradient>
      <linearGradient :id="`${uid}-stroke`" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" :stop-color="strokeA" />
        <stop offset="1" :stop-color="strokeB" />
      </linearGradient>
      <!-- 电路网格（28px，画布空间保证多卡对齐） -->
      <pattern :id="`${uid}-circuit`" width="28" height="28" patternUnits="userSpaceOnUse">
        <path
          d="M0 0.5 H28 M0.5 0 V28"
          fill="none"
          stroke="rgba(77, 146, 255, 0.10)"
          stroke-width="1"
        />
      </pattern>
      <!-- 电路纹理对角渐隐遮罩（相对卡片包围盒） -->
      <linearGradient :id="`${uid}-fade`" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="black" />
        <stop offset="0.35" stop-color="black" />
        <stop offset="1" stop-color="white" />
      </linearGradient>
      <mask
        :id="`${uid}-fadeMask`"
        maskUnits="objectBoundingBox"
        maskContentUnits="objectBoundingBox"
        x="0"
        y="0"
        width="1"
        height="1"
      >
        <rect width="1" height="1" :fill="`url(#${uid}-fade)`" />
      </mask>
      <!-- 流光带：transparent→主题色→白芯→主题色→transparent，SMIL 平移循环 -->
      <linearGradient :id="`${uid}-beam`" x1="0" y1="0" x2="1" y2="0" spreadMethod="repeat">
        <stop offset="0" :stop-color="accent" stop-opacity="0" />
        <stop offset="0.25" :stop-color="accent" />
        <stop offset="0.5" stop-color="rgba(255, 255, 255, 0.9)" />
        <stop offset="0.75" :stop-color="accent" />
        <stop offset="1" :stop-color="accent" stop-opacity="0" />
        <animateTransform
          attributeName="gradientTransform"
          type="translate"
          from="1 0"
          to="-1 0"
          :dur="dur"
          repeatCount="indefinite"
        />
      </linearGradient>
    </defs>

    <!-- 盒底：切角外形 + 渐变填充/描边 -->
    <path
      class="card-frame__bg"
      :d="shapePath"
      :fill="`url(#${uid}-bg)`"
      :stroke="`url(#${uid}-stroke)`"
    />
    <!-- 电路纹理背板（对角渐隐） -->
    <path
      class="card-frame__circuit"
      :d="shapePath"
      :fill="`url(#${uid}-circuit)`"
      :mask="`url(#${uid}-fadeMask)`"
    />
    <!-- 顶部流光带 -->
    <rect
      class="card-frame__beam"
      :class="{ 'is-warn': warn }"
      :x="x + 1"
      :y="y"
      :width="w - c - 1"
      height="2"
      :fill="`url(#${uid}-beam)`"
    />
  </g>
</template>

<style scoped>
.card-frame__bg {
  filter: drop-shadow(0 2px 10px rgba(0, 0, 0, 0.35));
}
.card-frame__circuit,
.card-frame__beam {
  pointer-events: none;
}
.card-frame__circuit {
  opacity: 0.55;
}
.card-frame__hud {
  fill: none;
  stroke-width: 2;
  opacity: 0.85;
  /* 辉光走 currentColor（.is-* 同时设置 color），与参考 drop-shadow 一致 */
  filter: drop-shadow(0 0 5px currentColor);
}
.card-frame.is-blue .card-frame__hud {
  stroke: var(--blue);
  color: var(--blue);
}
.card-frame.is-amber .card-frame__hud {
  stroke: var(--amber);
  color: var(--amber);
}
.card-frame.is-green .card-frame__hud {
  stroke: var(--green);
  color: var(--green);
}
.card-frame.is-red .card-frame__hud {
  stroke: var(--red);
  color: var(--red);
}
/* 告警态呼吸（对齐 card-frame .alert blink） */
.card-frame__beam.is-warn {
  animation: card-frame-blink 1.4s ease-in-out infinite;
}
@keyframes card-frame-blink {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .card-frame__beam.is-warn {
    animation: none;
  }
}
</style>
