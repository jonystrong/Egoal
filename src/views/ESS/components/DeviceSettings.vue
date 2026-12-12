<script setup lang="ts">
/**
 * ESS - 运行设置面板
 *
 * 手动 / 自动开关与储能运行模式，均为 c_hub 服务全局状态（见《设备控制页面接口文档》）：
 * 打开面板时 GET 回显（/atuo/switch + /mode/switch），保存时 POST 下发，
 * 参数全部通过 URL Query String 传递；成功以后端回显值为准更新本地。
 */
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  getAutoSwitch,
  getEssMode,
  setAutoSwitch,
  setEssMode,
  type EssMode,
  type SwitchValue,
} from '@/api/deviceControl'

const { t } = useI18n()

/** 手动 / 自动：0 自动 / 1 手动 */
const autoSwitch = ref<SwitchValue>(0)
/** 储能运行模式 */
const essMode = ref<EssMode>(0)

/** 回显读取中 / 保存下发中 / 读取失败 */
const loading = ref(false)
const saving = ref(false)
const loadError = ref(false)

/** 拉取当前全局状态（打开面板时回显，「刷新」复用） */
async function fetchStatus() {
  loading.value = true
  loadError.value = false
  try {
    const [auto, mode] = await Promise.all([getAutoSwitch(), getEssMode()])
    autoSwitch.value = auto
    essMode.value = mode
  } catch {
    /* 失败提示由 request 统一弹出，这里仅记录以展示面板内错误态 */
    loadError.value = true
  } finally {
    loading.value = false
  }
}

onMounted(fetchStatus)

/** 保存：并发下发手动 / 自动与运行模式，成功以后端回显值为准；失败保留本地值便于重试 */
async function save() {
  saving.value = true
  try {
    const [auto, mode] = await Promise.all([
      setAutoSwitch(autoSwitch.value),
      setEssMode(essMode.value),
    ])
    autoSwitch.value = auto
    essMode.value = mode
    ElMessage.success(t('settings.savedMsg'))
  } catch {
    /* 失败提示由 request 统一弹出 */
  } finally {
    saving.value = false
  }
}

/** 运行模式选项（值与文案按文档 /mode/switch 枚举） */
const modeOptions = [
  { value: 0, key: 'settings.modeNone' },
  { value: 1, key: 'settings.modeStop' },
  { value: 2, key: 'settings.modeGrid' },
  { value: 3, key: 'settings.modeOffGrid' },
  { value: 9, key: 'settings.modeEmergency' },
] as const satisfies ReadonlyArray<{ value: EssMode; key: string }>
</script>

<template>
  <div class="settings">
    <!-- 手动 / 自动 -->
    <div class="field">
      <span class="field__label">{{ t('settings.autoLabel') }}</span>
      <div class="field__control">
        <el-switch
          v-model="autoSwitch"
          :active-value="1"
          :inactive-value="0"
          :disabled="loading || saving"
          :aria-label="t('settings.autoLabel')"
        />
        <b class="field__value">{{
          t(autoSwitch ? 'settings.autoManual' : 'settings.autoAuto')
        }}</b>
      </div>
    </div>

    <!-- 储能运行模式 -->
    <div class="field">
      <label class="field__label" for="fs-mode">{{ t('settings.essModeLabel') }}</label>
      <div class="field__control">
        <el-select id="fs-mode" v-model="essMode" :disabled="loading || saving">
          <el-option v-for="m in modeOptions" :key="m.value" :value="m.value" :label="t(m.key)" />
        </el-select>
      </div>
    </div>

    <div class="settings__actions">
      <button type="button" class="steel-btn" :disabled="loading || saving" @click="save">
        {{ t('common.save') }}
      </button>
      <button type="button" class="steel-btn" :disabled="loading || saving" @click="fetchStatus">
        {{ t('settings.reload') }}
      </button>
    </div>

    <p class="module-note">
      {{
        loadError
          ? t('settings.loadFailNote')
          : loading
            ? t('settings.loadingNote')
            : t('settings.saveNote')
      }}
    </p>
  </div>
</template>

<style scoped lang="scss">
.settings {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.field {
  display: grid;
  grid-template-columns: 5rem minmax(0, 1fr);
  align-items: center;
  gap: 0.8rem;
}

.field__label {
  font-size: 0.85rem;
  color: var(--ui-text-2);
}

.field__control {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  min-width: 0;
}

.field__value {
  font-size: 0.85rem;
  color: var(--ui-text);
}

.settings__actions {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin-top: 0.3rem;
}
</style>
