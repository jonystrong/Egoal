<script setup lang="ts">
/**
 * 迷你趋势曲线（KPI 卡 / 机柜屏内装饰用微图表）
 * 纯 SVG 折线 + 末端光点，无坐标轴。
 */
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 数据序列 */
    data: number[]
    /** 线条颜色 */
    color?: string
    /** 视窗宽（px，preserveAspectRatio=none 拉伸） */
    w?: number
    /** 视窗高（px） */
    h?: number
  }>(),
  { color: '#35e0d0', w: 92, h: 26 },
)

const points = computed(() => {
  const data = props.data.length ? props.data : [0]
  const max = Math.max(...data) * 1.15 || 1
  const pad = 2
  const x = (i: number) => 1 + (i * (props.w - 2)) / (data.length - 1)
  const y = (v: number) => pad + (1 - v / max) * (props.h - pad * 2)
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
  const lastV = data[data.length - 1] ?? 0
  return {
    d,
    endX: x(data.length - 1).toFixed(1),
    endY: y(lastV).toFixed(1),
  }
})
</script>

<template>
  <svg :viewBox="`0 0 ${w} ${h}`" preserveAspectRatio="none">
    <path
      :d="points.d"
      fill="none"
      :stroke="color"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      opacity="0.9"
    />
    <circle :cx="points.endX" :cy="points.endY" r="2.2" :fill="color" />
  </svg>
</template>
