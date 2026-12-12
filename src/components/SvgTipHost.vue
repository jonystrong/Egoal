<script setup lang="ts">
/**
 * SvgTipHost - SVG 文本悬浮提示的统一浮层（配合 components/svgTip.ts）
 *
 * 必须挂在普通 HTML 树中（如页面根节点下），不能放进 <svg>：
 * SVG 树内渲染的 HTML 元素会被 Vue 赋予 SVG 命名空间导致布局失效。
 * 全局单例：同一时刻只显示一条提示，position:fixed 跟随视口坐标，
 * pointer-events:none 保证永不拦截鼠标（移开锚点即消失，无需自身交互）。
 */
import { svgTip } from './svgTip'
</script>

<template>
  <Teleport to="body">
    <Transition name="svg-tip-fade">
      <div
        v-if="svgTip.show"
        class="svg-tip"
        :style="{ left: `${svgTip.x}px`, top: `${svgTip.y}px` }"
      >
        {{ svgTip.text }}
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.svg-tip {
  position: fixed;
  z-index: 9999;
  transform: translate(-50%, calc(-100% - 7px));
  max-width: min(360px, 60vw);
  padding: 5px 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: linear-gradient(180deg, rgba(16, 40, 64, 0.96), rgba(9, 24, 40, 0.96));
  border: 1px solid rgba(53, 224, 208, 0.4);
  box-shadow:
    0 4px 16px rgba(0, 0, 0, 0.5),
    0 0 10px -4px rgba(53, 224, 208, 0.5);
  pointer-events: none;
}
.svg-tip-fade-enter-active,
.svg-tip-fade-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}
.svg-tip-fade-enter-from,
.svg-tip-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, calc(-100% - 3px));
}
@media (prefers-reduced-motion: reduce) {
  .svg-tip-fade-enter-active,
  .svg-tip-fade-leave-active {
    transition: none;
  }
}
</style>
