<script setup lang="ts">
/**
 * EllipsisTip - 限宽 HTML 文本（多语言防溢出）
 *
 * 单行省略 + 超宽自动悬浮提示：容器以 scrollWidth > clientWidth 实测溢出，
 * 溢出时挂 el-tooltip（虚拟引用指向自身）显示完整内容；未溢出零开销。
 * 尺寸变化（窗口缩放 / 字号切换）经 ResizeObserver 复测，locale 切换经 onUpdated 复测。
 */
import { onBeforeUnmount, onMounted, onUpdated, ref } from 'vue'

defineOptions({ name: 'EllipsisTip', inheritAttrs: false })

withDefaults(
  defineProps<{
    /** 渲染的标签（语义保持：ov-box 的 b / 默认 span） */
    tag?: string
    /** 悬浮提示内容，默认用元素自身文本 */
    tip?: string
  }>(),
  { tag: 'span' },
)

const el = ref<HTMLElement | null>(null)
const over = ref(false)
let ro: ResizeObserver | null = null

function check() {
  over.value = !!el.value && el.value.scrollWidth > el.value.clientWidth + 1
}

onMounted(() => {
  check()
  if (el.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(check)
    ro.observe(el.value)
  }
})
onUpdated(check)
onBeforeUnmount(() => {
  ro?.disconnect()
  ro = null
})
</script>

<template>
  <component :is="tag" ref="el" v-bind="$attrs" class="ellipsis-tip">
    <slot />
  </component>
  <el-tooltip
    v-if="over"
    :content="tip ?? el?.textContent ?? ''"
    :virtual-ref="el ?? undefined"
    virtual-triggering
    :show-after="200"
    :offset="5"
    placement="top"
  />
</template>

<style scoped>
.ellipsis-tip {
  display: inline-block;
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
