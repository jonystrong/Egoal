<script setup lang="ts">
/**
 * 设置 - 重置模块
 *
 * 两段式确认:首次点击进入待确认状态(按钮变为「再次点击确认」),
 * 3 秒内再次点击才执行,超时自动退出,防止误触。
 * 指令当前仅作前端演示,TODO: 后期接入后端重置接口。
 */
import { computed, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

type ResetAction = {
  key: string
  name: string
  desc: string
  danger?: boolean
}

/** 重置操作清单 */
const actions = computed<ResetAction[]>(() => [
  {
    key: 'restart',
    name: t('setting.restartService'),
    desc: t('setting.restartServiceDesc'),
    danger: false,
  },
  {
    key: 'factory',
    name: t('setting.factoryReset'),
    desc: t('setting.factoryResetDesc'),
    danger: true,
  },
])

/** 当前处于「待确认」状态的操作 key */
const armedKey = ref<string | null>(null)
/** 待确认状态超时句柄 */
let disarmTimer: number | undefined

function requestAction(actionKey: string) {
  if (armedKey.value === actionKey) {
    // 3 秒内再次点击:执行
    armedKey.value = null
    window.clearTimeout(disarmTimer)
    // TODO: 待接入后端重置接口,当前仅作前端演示
    ElMessage.success(actionKey === 'restart' ? t('control.msgReboot') : t('setting.factoryMsg'))
    return
  }
  // 首次点击:进入待确认状态,3 秒后自动退出
  armedKey.value = actionKey
  window.clearTimeout(disarmTimer)
  disarmTimer = window.setTimeout(() => {
    armedKey.value = null
  }, 3000)
}

onUnmounted(() => window.clearTimeout(disarmTimer))
</script>

<template>
  <div class="reset">
    <ul class="reset__list">
      <li v-for="a in actions" :key="a.key" class="row">
        <div class="row__info">
          <p class="row__name">{{ a.name }}</p>
          <p class="row__desc">{{ a.desc }}</p>
        </div>
        <button
          type="button"
          class="steel-btn"
          :class="{ 'is-danger': a.danger, 'is-armed': armedKey === a.key }"
          @click="requestAction(a.key)"
        >
          {{
            armedKey === a.key
              ? t('common.confirmAgain')
              : a.danger
                ? t('setting.factoryBtn')
                : t('setting.rebootBtn')
          }}
        </button>
      </li>
    </ul>
    <p class="module-note">{{ t('setting.configNote') }}</p>
  </div>
</template>

<style scoped lang="scss">
.reset__list {
  display: flex;
  flex-direction: column;
}

.row {
  display: flex;
  align-items: center;
  gap: 1.2rem;
  padding: 0.85rem 0;
  border-bottom: 1px solid var(--ui-line);

  &:last-child {
    border-bottom: none;
  }
}

.row__info {
  flex: 1;
  min-width: 0;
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
