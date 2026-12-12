<script setup lang="ts">
/**
 * FitSvgText - 限宽 SVG 文本（多语言防溢出）
 *
 * SVG <text> 没有 CSS 省略号能力：locale 切到英文等长文案时文字会冲出盒子边界。
 * 本组件渲染普通 <text>，渲染后用 getComputedTextLength() 实测宽度，
 * 超出 max（SVG 用户坐标单位）时逐字截断补 "…"；
 * 截断后 hover 由全局 <SvgTipHost> 显示完整文案（el-tooltip 的 Teleport
 * 在 SVG 树内会继承 SVG 命名空间导致浮层 0×0，故不可用，见 svgTip.ts）。
 *
 * 注意：max 按 viewBox 设计坐标给定，随画布等比缩放，与像素分辨率无关；
 * locale 切换文案变化后自动重新测量（token 防御测量循环重入）。
 */
import { nextTick, onBeforeUnmount, ref, watchEffect } from 'vue'
import { hideSvgTip, showSvgTip } from './svgTip'

defineOptions({ name: 'FitSvgText', inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** 完整文本 */
    text: string
    /** 左上角 x（同 text x） */
    x: number
    /** 基线 y（同 text y） */
    y: number
    /** 最大渲染宽度（SVG 用户坐标单位，超出截断 + …） */
    max: number
    /** 对齐方式（同 text-anchor） */
    anchor?: 'start' | 'middle' | 'end'
    /** 悬浮提示内容，默认用完整文本 */
    tip?: string
  }>(),
  { anchor: 'start' },
)

const el = ref<SVGTextElement | null>(null)
const shown = ref(props.text)
const truncated = ref(false)

/* 测量 + 逐字回退（每次 await nextTick 后以 getComputedTextLength 实测） */
let token = 0
watchEffect(async () => {
  const s = props.text
  const tk = ++token
  shown.value = s
  truncated.value = false
  await nextTick()
  if (tk !== token || !el.value) return
  if (el.value.getComputedTextLength() <= props.max) return
  let cut = s.length
  while (cut > 0) {
    shown.value = s.slice(0, cut).trimEnd() + '…'
    await nextTick()
    if (tk !== token || !el.value) return
    if (el.value.getComputedTextLength() <= props.max) break
    cut -= 1
  }
  truncated.value = true
})

/* 截断时挂 hover：上报完整文案与锚点位置给全局 SvgTipHost */
function onEnter() {
  if (truncated.value && el.value) showSvgTip(props.tip ?? props.text, el.value)
}
let bound: SVGTextElement | null = null
function unbind() {
  if (bound) {
    bound.removeEventListener('mouseenter', onEnter)
    bound.removeEventListener('mouseleave', hideSvgTip)
    bound = null
  }
}
watchEffect(() => {
  unbind()
  const node = el.value
  if (!node) return
  node.addEventListener('mouseenter', onEnter)
  node.addEventListener('mouseleave', hideSvgTip)
  bound = node
})
onBeforeUnmount(() => {
  unbind()
  hideSvgTip()
})
</script>

<template>
  <text ref="el" v-bind="$attrs" :x="x" :y="y" :text-anchor="anchor">{{ shown }}</text>
</template>
