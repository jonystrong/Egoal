<script setup lang="ts">
/**
 * ESS - 设备控制面板
 *
 * 远程启停开关 + 重启设备（两段式确认，3 秒超时自动退出）。
 * 控制指令当前为本地演示状态，
 * TODO: 后期接入设备控制接口（下发指令成功后再更新本地状态）。
 */
import { onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DeviceItem } from '@/api/test'

const props = defineProps<{ device: DeviceItem }>()

const { t } = useI18n()

/**
 * 运行状态：离线设备默认停机且禁止操作，
 * 其余默认运行中。父组件以 device.id 作为 :key，切换设备时本组件重挂载重置。
 */
const running = ref(props.device.status !== 'offline')

/** 启停切换后提示（本地演示；接入接口后在此下发指令） */
watch(running, (value) => {
  ElMessage.success(value ? t('control.msgStarted') : t('control.msgStopped'))
})

/** 重启操作的两段式确认状态 */
const armed = ref(false)
let disarmTimer: number | undefined

function requestRestart() {
  if (armed.value) {
    // 3 秒内再次点击：执行
    armed.value = false
    window.clearTimeout(disarmTimer)
    // TODO: 接入重启接口
    ElMessage.success(t('control.msgReboot'))
    return
  }
  // 首次点击：进入待确认状态，3 秒后自动退出
  armed.value = true
  window.clearTimeout(disarmTimer)
  disarmTimer = window.setTimeout(() => {
    armed.value = false
  }, 3000)
}

onUnmounted(() => window.clearTimeout(disarmTimer))
</script>

<template>
  <div class="control">
    <!-- 远程启停 -->
    <div class="control-row">
      <div class="control-row__info">
        <p class="control-row__name">{{ t('control.startStop') }}</p>
        <p class="control-row__desc">
          {{
            t('control.startStopDesc', {
              state: t(running ? 'control.running' : 'control.stopped'),
            })
          }}
        </p>
      </div>
      <el-switch
        v-model="running"
        :disabled="device.status === 'offline'"
        :aria-label="`${t('control.startStop')} ${device.name}`"
        style="--el-switch-on-color: var(--ui-accent)"
      />
    </div>

    <!-- 重启设备 -->
    <div class="control-row">
      <div class="control-row__info">
        <p class="control-row__name">{{ t('control.reboot') }}</p>
        <p class="control-row__desc">{{ t('control.rebootDesc') }}</p>
      </div>
      <button
        type="button"
        class="steel-btn"
        :class="{ 'is-armed': armed }"
        @click="requestRestart"
      >
        {{ armed ? t('common.confirmAgain') : t('control.rebootBtn') }}
      </button>
    </div>

    <p class="module-note">{{ t('control.demoNote') }}</p>
  </div>
</template>

<style scoped lang="scss">
.control-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.2rem;
  padding: 0.85rem 0;
  border-bottom: 1px solid var(--ui-line);

  &:last-of-type {
    border-bottom: none;
  }
}

.control-row__name {
  font-size: 1rem;
  font-weight: 600;
}

.control-row__desc {
  margin-top: 0.2rem;
  font-size: 0.82rem;
  color: var(--ui-text-2);
}
</style>
