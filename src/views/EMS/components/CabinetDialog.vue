<script setup lang="ts">
/**
 * 能量柜清单弹窗：按原尺寸展示电池簇内的全部能源控制柜
 *
 * - 点击能量柜 → select（进入对应 ESS 页面）
 * - 关闭按钮 / Esc / 点击遮罩 → 关闭
 * - 打开时焦点移入弹窗并在内部循环，关闭后还给触发元素
 */
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import CabinetCard from '@/components/smart/CabinetCard.vue'
import { cabinetColumns, type Cabinet } from '@/components/smart/types'

defineProps<{
  cabinets: Cabinet[]
}>()

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  /** 点击某个能量柜 */
  select: [cabinet: Cabinet]
}>()

const { t } = useI18n()

const panel = ref<HTMLElement>()
/** 打开前的焦点元素，关闭后还回去 */
let lastFocus: HTMLElement | null = null

watch(open, async (value) => {
  if (value) {
    lastFocus = document.activeElement as HTMLElement | null
    await nextTick()
    panel.value?.querySelector<HTMLElement>('.cab')?.focus()
  } else {
    lastFocus?.focus?.()
    lastFocus = null
  }
})

/** Esc 关闭；Tab / Shift+Tab 在弹窗内循环，不跑到遮罩后面的页面 */
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    open.value = false
    return
  }
  if (event.key !== 'Tab') return
  const focusable = panel.value?.querySelectorAll<HTMLElement>('button, [tabindex="0"]')
  if (!focusable?.length) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}

function select(cabinet: Cabinet) {
  open.value = false
  emit('select', cabinet)
}
</script>

<template>
  <Teleport to="body">
    <Transition name="cabdlg">
      <div v-if="open" class="cabdlg" @click.self="open = false" @keydown="onKeydown">
        <div
          ref="panel"
          class="cabdlg__panel"
          role="dialog"
          aria-modal="true"
          :aria-label="t('diagram.dialogTitle')"
        >
          <div class="cabdlg__head">
            <div class="cabdlg__heading">
              <span>{{ t('diagram.dialogCode') }}</span>
              <h2>{{ t('diagram.dialogTitle') }}</h2>
            </div>
            <button
              type="button"
              class="cabdlg__close"
              :aria-label="t('diagram.close')"
              @click="open = false"
            >
              <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path
                  d="M2 2l8 8M10 2l-8 8"
                  stroke="currentColor"
                  stroke-width="1.3"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </div>

          <div class="cabdlg__body">
            <div class="cabdlg__meta">
              <div class="cabdlg__legend">
                <span><i class="lg lg--run"></i>{{ t('smart.legendRun') }}</span>
                <span><i class="lg lg--idle"></i>{{ t('smart.legendIdle') }}</span>
                <span><i class="lg lg--warn"></i>{{ t('smart.legendWarn') }}</span>
                <span><i class="lg lg--off"></i>{{ t('smart.legendOff') }}</span>
              </div>
              <span class="cabdlg__count">{{
                t('diagram.dialogSub', { n: cabinets.length })
              }}</span>
            </div>

            <div class="cabdlg__grid" :style="{ '--cols': cabinetColumns(cabinets.length) }">
              <CabinetCard v-for="c in cabinets" :key="c.id" :cabinet="c" @select="select(c)" />
            </div>
          </div>

          <div class="cabdlg__foot">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M10 2v16M2 10h16" stroke="currentColor" stroke-width="1.2" />
              <circle cx="10" cy="10" r="6.5" stroke="currentColor" stroke-width="1.2" />
            </svg>
            <span>{{ t('diagram.dialogHint') }}</span>
            <kbd>ESC</kbd>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.cabdlg {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  background: rgba(3, 8, 14, 0.72);
  backdrop-filter: blur(2px);
  font-family: var(--font-sans);
  color: var(--text);
}

.cabdlg__panel {
  position: relative;
  width: min(92vw, 720px);
  height: clamp(500px, 61vh, 660px);
  display: flex;
  flex-direction: column;
  background: linear-gradient(155deg, rgba(14, 38, 60, 0.97), rgba(7, 19, 33, 0.98));
  border: 1px solid rgba(53, 224, 208, 0.42);
  box-shadow:
    0 24px 60px -22px rgba(0, 0, 0, 0.95),
    0 0 44px -18px rgba(53, 224, 208, 0.35);
  clip-path: polygon(
    0 0,
    calc(100% - 14px) 0,
    100% 14px,
    100% 100%,
    14px 100%,
    0 calc(100% - 14px)
  );
}
.cabdlg__panel::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 2;
  background:
    linear-gradient(var(--cyan), var(--cyan)) left top / 18px 2px no-repeat,
    linear-gradient(var(--cyan), var(--cyan)) left top / 2px 18px no-repeat,
    linear-gradient(var(--cyan), var(--cyan)) right bottom / 18px 2px no-repeat,
    linear-gradient(var(--cyan), var(--cyan)) right bottom / 2px 18px no-repeat;
  opacity: 0.6;
}

.cabdlg__head {
  flex: none;
  height: 54px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 clamp(12px, 1.04vw, 20px) 0 clamp(14px, 1.2vw, 22px);
  border-bottom: 1px solid var(--line);
  background: linear-gradient(90deg, rgba(28, 68, 94, 0.42), rgba(20, 44, 68, 0.08));
}
.cabdlg__heading span {
  display: block;
  font-family: var(--font-num);
  font-size: 9px;
  letter-spacing: 1.6px;
  color: var(--cyan);
}
.cabdlg__heading h2 {
  margin-top: 3px;
  font-size: clamp(14px, 0.94vw, 18px);
  font-weight: 600;
  letter-spacing: 1.4px;
}
.cabdlg__close {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  color: var(--muted);
  background: none;
  border: 1px solid var(--line);
  cursor: pointer;
  transition:
    color 0.2s ease,
    border-color 0.2s ease;
}
.cabdlg__close:hover,
.cabdlg__close:focus-visible {
  color: var(--cyan);
  border-color: var(--cyan);
  outline: none;
}
.cabdlg__close svg {
  width: 12px;
  height: 12px;
}

.cabdlg__body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: clamp(10px, 1.2vh, 14px) clamp(14px, 1.2vw, 22px);
}
.cabdlg__meta {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  font-size: clamp(9px, 0.57vw, 11px);
  color: var(--muted);
}
.cabdlg__legend {
  display: flex;
  gap: 18px;
}
.cabdlg__legend span {
  display: flex;
  align-items: center;
  gap: 5px;
}
.cabdlg__count {
  font-family: var(--font-num);
  color: var(--dim);
  letter-spacing: 0.5px;
}

.cabdlg__grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  gap: clamp(10px, 1.48vh, 18px) clamp(8px, 0.73vw, 14px);
  place-items: center;
}

.cabdlg__foot {
  flex: none;
  height: 38px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 clamp(14px, 1.2vw, 22px);
  border-top: 1px solid var(--line);
  background: rgba(8, 20, 34, 0.6);
  font-size: 10.5px;
  color: var(--dim);
}
.cabdlg__foot svg {
  width: 14px;
  height: 14px;
  color: var(--cyan);
}
.cabdlg__foot kbd {
  margin-left: auto;
  padding: 2px 6px;
  font-family: var(--font-num);
  font-size: 9px;
  letter-spacing: 1px;
  color: var(--muted);
  border: 1px solid var(--line-mid);
}

.cabdlg-enter-active,
.cabdlg-leave-active {
  transition: opacity 0.22s ease;
}
.cabdlg-enter-active .cabdlg__panel,
.cabdlg-leave-active .cabdlg__panel {
  transition:
    transform 0.28s var(--ease-out),
    opacity 0.22s ease;
}
.cabdlg-enter-from,
.cabdlg-leave-to {
  opacity: 0;
}
.cabdlg-enter-from .cabdlg__panel,
.cabdlg-leave-to .cabdlg__panel {
  opacity: 0;
  transform: translateY(12px) scale(0.97);
}

@media (prefers-reduced-motion: reduce) {
  .cabdlg,
  .cabdlg__panel {
    transition: none;
  }
}
</style>
