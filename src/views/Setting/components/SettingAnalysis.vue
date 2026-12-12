<script setup lang="ts">
/**
 * 设置 - 数据分析模块
 *
 * 周期选择为本地状态;图表区域为占位框架,
 * TODO: 后期接入分析接口后渲染真实图表。
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

/** 统计周期选项（文案走 i18n） */
const periods = [
  { key: 'p7', labelKey: 'setting.period7' },
  { key: 'p30', labelKey: 'setting.period30' },
] as const
const activePeriod = ref<'p7' | 'p30'>('p7')
/** 当前周期的显示文案 */
const activePeriodText = computed(() =>
  t(activePeriod.value === 'p7' ? 'setting.period7' : 'setting.period30'),
)

/** 图表卡片：示意占位 */
const charts = [
  { key: 'pv', titleKey: 'setting.chartGen', descKey: 'setting.chartGenDesc' },
  { key: 'load', titleKey: 'setting.chartLoad', descKey: 'setting.chartLoadDesc' },
  { key: 'ess', titleKey: 'setting.chartEss', descKey: 'setting.chartEssDesc' },
]
</script>

<template>
  <div class="analysis">
    <!-- 周期选择 -->
    <div class="seg" role="group" aria-label="统计周期">
      <button
        v-for="p in periods"
        :key="p.key"
        type="button"
        class="seg__item"
        :class="{ 'is-active': p.key === activePeriod }"
        @click="activePeriod = p.key"
      >
        {{ t(p.labelKey) }}
      </button>
    </div>

    <!-- 图表占位卡片 -->
    <div class="analysis__grid">
      <div v-for="c in charts" :key="c.key" class="chart-card">
        <p class="chart-card__title">{{ t(c.titleKey) }}</p>
        <div class="chart-card__frame">
          <p class="chart-card__hint">{{ t('setting.noData', { period: activePeriodText }) }}</p>
          <p class="chart-card__sub">{{ t(c.descKey) }}</p>
        </div>
      </div>
    </div>

    <p class="module-note">{{ t('setting.analysisNote') }}</p>
  </div>
</template>

<style scoped lang="scss">
.seg {
  display: inline-flex;
  padding: 0.2rem;
  border: 1px solid var(--ui-line-strong);
  border-radius: 2px;
  background: var(--ui-well);
}

.seg__item {
  padding: 0.3rem 0.9rem;
  font-size: 0.85rem;
  color: var(--ui-text-2);
  cursor: pointer;
  border-radius: 1px;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;

  &:hover:not(.is-active) {
    color: var(--ui-text);
  }

  &.is-active {
    color: var(--ui-accent);
    background: var(--ui-accent-dim);
  }

  &:focus-visible {
    outline: 1px dashed var(--ui-accent-line);
    outline-offset: 1px;
  }
}

.analysis__grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1rem;
  margin-top: 1rem;
}

.chart-card {
  padding: 0.9rem;
  border: 1px solid var(--ui-line);
  border-radius: 2px;
  background: var(--ui-well);
}

.chart-card__title {
  font-size: 0.95rem;
  font-weight: 600;
}

.chart-card__frame {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 11rem;
  margin-top: 0.8rem;
  border: 1px dashed var(--ui-line-strong);
  border-radius: 2px;
  text-align: center;
}

.chart-card__hint {
  font-size: 0.9rem;
  color: var(--ui-text);
}

.chart-card__sub {
  font-size: 0.78rem;
  color: var(--ui-text-3);
}

@media (max-width: 64rem) {
  .analysis__grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 44rem) {
  .analysis__grid {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .seg__item {
    transition: none;
  }
}
</style>
