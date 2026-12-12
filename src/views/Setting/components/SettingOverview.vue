<script setup lang="ts">
/**
 * 设置 - 总览模块
 *
 * 展示系统运行状态与关键指标。当前为示意数据，
 * TODO: 后期接入实时数据接口后替换为接口返回值。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

/** 关键指标：示意数据（文案走 i18n） */
const metrics = computed(() => [
  { label: t('setting.overviewVersion'), value: 'Eagoal-EMS v1.0.0' },
  { label: t('setting.overviewUptime'), value: '2,132 天' },
  { label: t('setting.overviewDevices'), value: '8 台' },
  { label: t('setting.overviewTodayAlarm'), value: '1 条' },
  { label: t('setting.overviewSoc'), value: '76%' },
  { label: t('setting.overviewDayGen'), value: '1,284.5 kWh' },
])
</script>

<template>
  <div class="overview">
    <dl class="overview__grid">
      <div v-for="m in metrics" :key="m.label" class="overview__item">
        <dt>{{ m.label }}</dt>
        <dd>{{ m.value }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped lang="scss">
.overview__grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1.4rem 1.5rem;
}

.overview__item {
  padding-left: 0.8rem;
  border-left: 0.14rem solid rgba(0, 208, 224, 0.4);

  dt {
    font-size: 0.82rem;
    color: var(--ui-text-2);
  }

  dd {
    margin-top: 0.3rem;
    font-size: 1.15rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--ui-text);
  }
}
</style>
