<script setup lang="ts">
/**
 * ECharts 通用封装：负责实例生命周期、配置更新与自适应尺寸
 *
 * 用法：
 *   <EChart :option="option" :height="160" />
 * - option 变化时自动 setOption（整量替换，不残留旧系列）
 * - 容器尺寸变化（ResizeObserver）与 keep-alive 重新激活时自动 resize
 * - 组件卸载时 dispose，防止内存泄漏
 */
import * as echarts from 'echarts'
import { onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{
  /** ECharts 配置项 */
  option: Record<string, unknown>
  /** 图表高度：数字按 px，字符串原样应用（如 '100%' 跟随容器高度），默认 160px */
  height?: number | string
}>()

const el = ref<HTMLElement>()
let chart: echarts.ECharts | null = null
let ro: ResizeObserver | null = null

function render() {
  if (!el.value) return
  if (!chart) chart = echarts.init(el.value)
  chart.setOption(props.option, true)
}

function resize() {
  chart?.resize()
}

onMounted(() => {
  render()
  if (el.value) {
    ro = new ResizeObserver(resize)
    ro.observe(el.value)
  }
})

/** keep-alive 缓存页重新激活时容器尺寸可能已变化 */
onActivated(resize)

onBeforeUnmount(() => {
  ro?.disconnect()
  ro = null
  chart?.dispose()
  chart = null
})

watch(() => props.option, render, { deep: true })

defineExpose({ resize, getInstance: () => chart })
</script>

<template>
  <div
    ref="el"
    class="e-chart"
    :style="{ height: typeof height === 'number' ? height + 'px' : (height ?? '160px') }"
  ></div>
</template>

<style scoped>
.e-chart {
  width: 100%;
  min-width: 0;
}
</style>
