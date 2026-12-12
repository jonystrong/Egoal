<script setup lang="ts">
/**
 * 数字输入键盘弹层
 *
 * 3×4 布局：数字 1-9 / 0，清空、删除。
 * 「点击空白关闭」由父组件（PasswordGate）的全屏透明遮罩层负责，本组件只负责按键与事件。
 */
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const emit = defineEmits<{
  /** 数字键按下 */
  input: [digit: string]
  /** 删除末位 */
  delete: []
  /** 清空全部 */
  clear: []
}>()

type KbKey = { key: string; label: string; util?: boolean }

/** 键位定义：按 3×4 网格顺序排列（功能键文案走 i18n） */
const KEYS: KbKey[] = [
  { key: '1', label: '1' },
  { key: '2', label: '2' },
  { key: '3', label: '3' },
  { key: '4', label: '4' },
  { key: '5', label: '5' },
  { key: '6', label: '6' },
  { key: '7', label: '7' },
  { key: '8', label: '8' },
  { key: '9', label: '9' },
  { key: 'clear', label: t('keypad.clear'), util: true },
  { key: '0', label: '0' },
  { key: 'delete', label: t('keypad.delete'), util: true },
]

function press(kbKey: KbKey) {
  if (kbKey.util) {
    if (kbKey.key === 'clear') emit('clear')
    else emit('delete')
  } else {
    emit('input', kbKey.key)
  }
}
</script>

<template>
  <div class="num-keyboard">
    <button
      v-for="kbKey in KEYS"
      :key="kbKey.key"
      type="button"
      class="key"
      :class="{ 'key--util': kbKey.util }"
      @click="press(kbKey)"
    >
      {{ kbKey.label }}
    </button>
  </div>
</template>

<style scoped lang="scss">
.num-keyboard {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.45rem;
  width: 20.5rem;
  padding: 0.7rem;
  background: var(--ui-steel-2);
  border: 1px solid var(--ui-line-strong);
  border-radius: 3px;
  box-shadow: 0 0.2rem 0.8rem rgba(0, 0, 0, 0.4);
}

.key {
  height: 2.9rem;
  font-family: var(--ui-font-disp);
  font-size: 1.15rem;
  color: var(--ui-text);
  background: var(--ui-well);
  border: 1px solid var(--ui-line-strong);
  border-radius: 2px;
  cursor: pointer;
  transition:
    background-color 0.12s ease,
    border-color 0.12s ease,
    transform 0.08s ease;

  &:hover {
    background: rgba(0, 208, 224, 0.1);
    border-color: var(--ui-accent-line);
    color: var(--ui-accent);
  }

  &:active {
    transform: scale(0.94);
    background: rgba(0, 208, 224, 0.18);
  }

  &:focus-visible {
    outline: 1px dashed var(--ui-accent-line);
    outline-offset: 1px;
  }

  /* 清空 / 删除：弱化为功能键样式 */
  &--util {
    font-size: 0.88rem;
    color: var(--ui-text-2);
    background: var(--ui-steel);
  }
}

@media (prefers-reduced-motion: reduce) {
  .key {
    transition: none;

    &:active {
      transform: none;
    }
  }
}
</style>
