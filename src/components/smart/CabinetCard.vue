<script setup lang="ts">
/**
 * 能源控制柜卡片：LED 状态灯 + 功率屏（迷你曲线）+ 百叶窗 + 电量表 + 侧板
 * 点击（或 Enter / 空格）触发 select；单线图电池簇内缩放展示，弹窗内按原尺寸展示。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Cabinet } from './types'
import { STATE_COLORS } from './types'
import Sparkline from './Sparkline.vue'

const props = defineProps<{
  cabinet: Cabinet
}>()

const emit = defineEmits<{ select: [] }>()

const { t } = useI18n()

const color = computed(() => STATE_COLORS[props.cabinet.state])
const stateText = computed(() =>
  t(`smart.state${props.cabinet.state.charAt(0).toUpperCase()}${props.cabinet.state.slice(1)}`),
)
const fmt1 = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
</script>

<template>
  <div
    class="cab"
    :style="{ '--cab-color': color }"
    role="button"
    tabindex="0"
    :aria-label="cabinet.name"
    @click="emit('select')"
    @keydown.enter.prevent="emit('select')"
    @keydown.space.prevent="emit('select')"
  >
    <div class="cab__body">
      <div class="cab__top">
        <span class="cab__led"></span>
        <span class="cab__state">{{ stateText }}</span>
      </div>
      <div class="cab__screen">
        <div class="cab__slabel">{{ t('smart.cabPowerLabel') }}</div>
        <div class="cab__sval">{{ fmt1(cabinet.power) }}<em>kW</em></div>
        <div class="cab__spark">
          <Sparkline :data="cabinet.wave" :color="color" :w="52" :h="20" />
        </div>
      </div>
      <div class="cab__vent"></div>
      <div class="cab__meter"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="cab__foot">
        <span class="cab__name">{{ cabinet.name }}</span>
        <span class="cab__code">{{ cabinet.id }}</span>
      </div>
    </div>
    <div class="cab__side"></div>
  </div>
</template>
