<script setup lang="ts">
/**
 * 设置页密码验证门
 *
 * 交互：
 * - 点击密码框（或直接按物理键盘数字）唤起数字键盘；点击空白处关闭
 * - 输满 6 位自动校验：正确 → 提示「验证成功」并通知父组件进入设置页；
 *   错误 → 密码框抖动 + 提示「密码错误，请重新输入」并自动清空
 * - 支持物理键盘输入（数字 / Backspace / Delete / Escape），方便桌面端调试
 *
 * 密码校验为前端写死，由 password 属性传入（系统设置 123456 / 设备设置 654321），TODO: 后期替换为接口校验。
 */
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import NumKeyboard from './NumKeyboard.vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    /** 验证密码：系统设置页默认 123456，设备设置页传入 654321 */
    password?: string
  }>(),
  { password: '123456' },
)

const emit = defineEmits<{
  /** 密码校验通过 */
  success: []
}>()

/** 密码长度：六位纯数字 */
const PASSWORD_LENGTH = 6

const digits = ref('')
const keypadOpen = ref(false)
const verifying = ref(false)
/** idle 正常输入 / error 密码错误 / success 验证通过 */
const status = ref<'idle' | 'error' | 'success'>('idle')
/** 抖动动画的重放计数：每次错误自增，借助 :key 重挂载重启动画 */
const shakeTick = ref(0)

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const statusText = computed(() => {
  if (status.value === 'error') return t('gate.error')
  if (status.value === 'success') return t('gate.success')
  return t('gate.inputHint')
})

/** 校验中或已通过时，忽略新的输入 */
function inputLocked(): boolean {
  return verifying.value || status.value === 'success'
}

function handleInput(digit: string) {
  if (inputLocked() || digits.value.length >= PASSWORD_LENGTH) return
  if (status.value === 'error') status.value = 'idle'
  digits.value += digit
}

function handleDelete() {
  if (inputLocked()) return
  digits.value = digits.value.slice(0, -1)
}

function handleClear() {
  if (inputLocked()) return
  digits.value = ''
}

/** 输满 6 位后自动校验 */
watch(
  () => digits.value.length,
  async (length) => {
    if (length !== PASSWORD_LENGTH || verifying.value) return
    verifying.value = true
    await sleep(300) // 停留一拍，让最后一位的填入可见
    if (digits.value === props.password) {
      status.value = 'success'
      keypadOpen.value = false
      await sleep(600)
      emit('success')
    } else {
      status.value = 'error'
      shakeTick.value += 1
      await sleep(650) // 让抖动 + 错误提示先被看到
      digits.value = ''
      status.value = 'idle'
    }
    verifying.value = false
  },
)

/* ---------------- 物理键盘支持（keep-alive 下页面被缓存，需感知激活状态） ---------------- */

let alive = true

function onKeydown(event: KeyboardEvent) {
  if (!alive) return
  if (/^\d$/.test(event.key)) {
    keypadOpen.value = true
    handleInput(event.key)
  } else if (event.key === 'Backspace') {
    handleDelete()
  } else if (event.key === 'Delete') {
    handleClear()
  } else if (event.key === 'Escape') {
    keypadOpen.value = false
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onActivated(() => (alive = true))
onDeactivated(() => (alive = false))
onUnmounted(() => {
  alive = false
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <section class="gate" :class="`is-${status}`">
    <div class="gate__card">
      <!-- 锁形图标 -->
      <svg
        class="gate__icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        <circle cx="12" cy="16" r="1.4" fill="currentColor" stroke="none" />
      </svg>
      <h2 class="gate__title">{{ t('gate.title') }}</h2>

      <!-- 状态提示行：占住高度，避免出错时布局跳动 -->
      <p class="gate__status" :class="`is-${status}`" role="status">{{ statusText }}</p>

      <!-- 密码框：点击唤起/收起键盘 -->
      <div
        :key="shakeTick"
        class="gate__boxes"
        :class="{ 'is-shake': status === 'error' }"
        role="button"
        tabindex="0"
        :aria-label="t('gate.boxesAria')"
        @click="keypadOpen = !keypadOpen"
        @keydown.enter.prevent="keypadOpen = !keypadOpen"
        @keydown.space.prevent="keypadOpen = !keypadOpen"
      >
        <span
          v-for="i in PASSWORD_LENGTH"
          :key="i"
          class="box"
          :class="{
            'is-filled': i <= digits.length,
            'is-active': keypadOpen && status === 'idle' && i === digits.length + 1,
          }"
        >
          <i v-if="i <= digits.length" class="dot" aria-hidden="true"></i>
        </span>
      </div>

      <!-- 数字键盘：悬浮在密码框下方 -->
      <div class="gate__field">
        <Transition name="kb-pop">
          <NumKeyboard
            v-if="keypadOpen"
            class="gate__keyboard"
            @input="handleInput"
            @delete="handleDelete"
            @clear="handleClear"
          />
        </Transition>
      </div>
    </div>

    <!-- 空白遮罩：键盘打开时点击任意空白处关闭键盘 -->
    <div v-if="keypadOpen" class="gate__blank" aria-hidden="true" @click="keypadOpen = false"></div>
  </section>
</template>

<style scoped lang="scss">
.gate {
  --gate-accent: var(--ui-accent);
  --gate-text-dim: var(--ui-text-2);
  --gate-error: var(--ui-danger);
  --gate-success: var(--ui-online);
  /* 密码点 / 边框的基础色，验证通过后统一转绿 */
  --gate-fill: var(--ui-text);
  --gate-border: rgba(0, 208, 224, 0.28);

  display: flex;
  align-items: center;
  justify-content: center;
  /* 在设置页的弹性列中占满剩余空间；独立使用时保底高度 */
  flex: 1 1 auto;
  min-height: 16rem;
  padding: 2rem 1.5rem 2.5rem;

  &.is-success {
    --gate-fill: var(--gate-success);
    --gate-border: rgba(49, 217, 140, 0.6);
  }
}

.gate__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 27rem;
  padding: 2.2rem 2.5rem 2.6rem;
  text-align: center;
  background: var(--ui-steel);
  border: 1px solid var(--ui-line);
  border-radius: 3px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.03);
}

.gate__icon {
  width: 2.2rem;
  height: 2.2rem;
  margin-bottom: 0.7rem;
  color: var(--gate-accent);
}

.gate__title {
  font-size: 1.3rem;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.gate__status {
  height: 1.6rem;
  margin-top: 0.7rem;
  font-size: 0.85rem;
  color: var(--gate-text-dim);

  &.is-error {
    color: var(--gate-error);
  }

  &.is-success {
    color: var(--gate-success);
  }
}

/* ---------- 密码框 ---------- */

.gate__boxes {
  display: flex;
  gap: 0.6rem;
  margin-top: 0.4rem;
  cursor: pointer;

  &:focus-visible {
    outline: 1px dashed var(--ui-accent-line);
    outline-offset: 0.3rem;
    border-radius: 0.3rem;
  }
}

.box {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.6rem;
  height: 3.2rem;
  background: var(--ui-well);
  border: 1px solid var(--gate-border);
  border-radius: 2px;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    box-shadow 0.15s ease;

  /* 已填入 */
  &.is-filled {
    background: rgba(0, 208, 224, 0.06);

    .dot {
      width: 0.65rem;
      height: 0.65rem;
      border-radius: 1px;
      background: var(--gate-fill);
    }
  }

  /* 当前待输入位：描边高亮 + 底部闪烁光标 */
  &.is-active {
    border-color: var(--gate-accent);
    box-shadow: 0 0 0.5rem rgba(0, 208, 224, 0.3);

    &::after {
      content: '';
      position: absolute;
      bottom: 0.3rem;
      left: 20%;
      right: 20%;
      height: 0.14rem;
      background: var(--gate-accent);
      animation: caret-blink 1s steps(2, start) infinite;
    }
  }
}

/* 密码错误：整排抖动 */
.gate__boxes.is-shake {
  animation: boxes-shake 0.45s ease;
}

/* ---------- 数字键盘 ---------- */

.gate__field {
  position: relative;
  z-index: 6;
}

.gate__keyboard {
  position: absolute;
  top: calc(100% + 1rem);
  /* 20.5rem 键盘宽的一半，避免 transform 与过渡动画冲突 */
  left: calc(50% - 10.25rem);
  z-index: 7;
}

/* 空白遮罩：位于键盘之下、其余内容之上，点击即关闭键盘 */
.gate__blank {
  position: fixed;
  inset: 0;
  z-index: 5;
}

/* ---------- 动画 ---------- */

@keyframes caret-blink {
  50% {
    opacity: 0;
  }
}

@keyframes boxes-shake {
  20% {
    transform: translateX(-0.5rem);
  }
  40% {
    transform: translateX(0.5rem);
  }
  60% {
    transform: translateX(-0.3rem);
  }
  80% {
    transform: translateX(0.2rem);
  }
}

.kb-pop-enter-active,
.kb-pop-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.kb-pop-enter-from,
.kb-pop-leave-to {
  opacity: 0;
  transform: translateY(0.5rem);
}

/* ---------- 减少动态效果 ---------- */

@media (prefers-reduced-motion: reduce) {
  .gate__boxes.is-shake,
  .box.is-active::after {
    animation: none;
  }

  .kb-pop-enter-active,
  .kb-pop-leave-active,
  .box {
    transition: none;
  }
}
</style>
