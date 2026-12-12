<script setup lang="ts">
/**
 * 设置 - 策略管理模块
 *
 * 策略开关目前为本地演示状态，
 * TODO: 后期接入策略下发/保存接口。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

/** 策略列表：示意数据 */
const strategies = computed(() => [
  { id: 1, name: t('setting.strategyPeak'), desc: t('setting.strategyPeakDesc'), enabled: true },
  {
    id: 2,
    name: t('setting.strategyReserve'),
    desc: t('setting.strategyReserveDesc'),
    enabled: true,
  },
  {
    id: 3,
    name: t('setting.strategyDemand'),
    desc: t('setting.strategyDemandDesc'),
    enabled: false,
  },
])
</script>

<template>
  <div class="strategy">
    <ul class="strategy__list">
      <li v-for="s in strategies" :key="s.id" class="row">
        <div class="row__info">
          <p class="row__name">{{ s.name }}</p>
          <p class="row__desc">{{ s.desc }}</p>
        </div>
        <el-switch
          v-model="s.enabled"
          :aria-label="t('setting.enable', { name: s.name })"
          style="--el-switch-on-color: var(--ui-accent)"
        />
      </li>
    </ul>
    <p class="module-note">{{ t('setting.strategyNote') }}</p>
  </div>
</template>

<style scoped lang="scss">
.strategy__list {
  display: flex;
  flex-direction: column;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.2rem;
  padding: 0.85rem 0;
  border-bottom: 1px solid var(--ui-line);

  &:last-child {
    border-bottom: none;
  }
}

.row__name {
  font-size: 1rem;
  font-weight: 600;
}

.row__desc {
  margin-top: 0.2rem;
  font-size: 0.82rem;
  color: var(--ui-text-2);
}
</style>
