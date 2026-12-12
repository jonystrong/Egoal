<script setup lang="ts">
/**
 * 看板钢板：大屏左右两侧面板的统一容器（EMS / ESS 共用）
 *
 * 铭牌标题（斜切信号块 + 工程刻度尺）+ 内容插槽，
 * 面板高度在列内均分，内容纵向均匀分布（大屏排布习惯）。
 */
defineProps<{
  /** 面板标题 */
  title: string
}>()
</script>

<template>
  <section class="pcard">
    <h2 class="plate-title pcard__title">
      <i class="pcard__tick" aria-hidden="true"></i>{{ title }}
    </h2>
    <div class="pcard__body">
      <slot />
    </div>
  </section>
</template>

<style scoped lang="scss">
.pcard {
  display: flex;
  flex-direction: column;
  /* 不设 min-height: 0：面板内容高于均分高度时保持完整，列内自然撑高 */
  flex: 1;
  padding: 0.85rem 1rem 0.95rem;
  border: 1px solid var(--ui-line);
  border-radius: 3px;
  /* 科技面板底：渐变 + 顶部光带 + 四角括号（SVG 素材） */
  background: var(--ui-steel) url('../assets/img/panel.svg') center / 100% 100% no-repeat;
  transition: border-color 0.2s ease;

  /* 悬浮：边框微亮，面板轻微「通电」 */
  &:hover {
    border-color: var(--ui-line-strong);
  }
}

.pcard__title {
  font-size: 0.92rem;
}

/* 标题前的斜切信号块，呼应顶栏翼线 */
.pcard__tick {
  display: inline-block;
  width: 0.3rem;
  height: 0.8rem;
  margin-right: 0.5rem;
  transform: skewX(-24deg);
  vertical-align: -0.1em;
  background: var(--ui-accent);
}

.pcard__body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
  gap: 0.45rem;
}
</style>
