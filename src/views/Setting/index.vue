<script setup lang="ts">
/**
 * 设置中心页
 *
 * 结构：进入页面先经过密码验证门（PasswordGate），验证通过后展示
 * 左侧模块导航 + 右侧内容面板。路由被 keep-alive 缓存，密码验证结果经
 * useGateSession 记在 localStorage：有效期内（期间有操作则滑动续期）
 * 再进免输密码，过期后需重新验证。
 */
import { computed, onDeactivated, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useGateSession } from '@/composables/useGateSession'
import PasswordGate from '@/components/Password/PasswordGate.vue'
import SettingOverview from './components/SettingOverview.vue'
import SettingStrategy from './components/SettingStrategy.vue'
import SettingReset from './components/SettingReset.vue'
import SettingAnalysis from './components/SettingAnalysis.vue'

const router = useRouter()

const { t } = useI18n()

/** 返回 EMS 设备大屏 */
function backToEms() {
  router.push('/ems')
}

/** 密码会话：验证通过记时间戳，有效期内再进免输密码，
    应用内有点击 / 按键等操作即滑动续期，过期后需重新验证
    （与设备设置页各用一个存储键，会话互不影响） */
const { unlocked, unlock } = useGateSession('setting-unlock-at')
/** 密码门重挂载计数：每次离开页面自增，需重新验证时以全新状态挂载密码门 */
const gateTick = ref(0)

// keep-alive 缓存了本页面组件：有效期内再进由 useGateSession 直接放行；
// 离开时重挂密码门（:key），清空上一次验证残留的输入
onDeactivated(() => {
  gateTick.value += 1
})

/** 设置模块清单：左侧导航 + 右侧面板一一对应 */
const modules = [
  {
    key: 'overview',
    labelKey: 'setting.overview',
    descKey: 'setting.overviewDesc',
    component: SettingOverview,
  },
  {
    key: 'strategy',
    labelKey: 'setting.strategy',
    descKey: 'setting.strategyDesc',
    component: SettingStrategy,
  },
  {
    key: 'reset',
    labelKey: 'setting.config',
    descKey: 'setting.configDesc',
    component: SettingReset,
  },
  {
    key: 'analysis',
    labelKey: 'setting.analysis',
    descKey: 'setting.analysisDesc',
    component: SettingAnalysis,
  },
]

const activeKey = ref(modules[0]!.key)
const activeModule = computed(() => modules.find((m) => m.key === activeKey.value) ?? modules[0]!)
</script>

<template>
  <div class="setting-page">
    <!-- 顶条：返回大屏 -->
    <div class="setting-page__bar">
      <button type="button" class="steel-btn" @click="backToEms">{{ t('setting.back') }}</button>
    </div>

    <Transition name="gate-fade" mode="out-in">
      <!-- 密码验证门 -->
      <PasswordGate v-if="!unlocked" :key="gateTick" password="123456" @success="unlock" />

      <!-- 验证通过：模块布局 -->
      <div v-else key="content" class="setting-layout">
        <header class="setting-page__head">
          <h1 class="setting-page__title">{{ t('setting.title') }}</h1>
          <p class="setting-page__sub">{{ t('setting.sub') }}</p>
        </header>

        <div class="setting-layout__body">
          <!-- 左侧模块导航 -->
          <nav class="rail" aria-label="设置模块">
            <button
              v-for="m in modules"
              :key="m.key"
              type="button"
              class="rail__item"
              :class="{ 'is-active': m.key === activeKey }"
              @click="activeKey = m.key"
            >
              {{ t(m.labelKey) }}
            </button>
          </nav>

          <!-- 右侧内容面板 -->
          <section class="panel">
            <header class="panel__head">
              <h2 class="plate-title panel__title">{{ t(activeModule.labelKey) }}</h2>
              <p class="panel__desc">{{ t(activeModule.descKey) }}</p>
            </header>
            <Transition name="panel-fade" mode="out-in">
              <component :is="activeModule.component" :key="activeModule.key" />
            </Transition>
          </section>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.setting-page {
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - var(--header-h));
  padding: 1.6rem 1.5rem 2.6rem;
  color: var(--ui-text);
}

/* 顶条：返回大屏（密码门与已解锁状态均常驻） */
.setting-page__bar {
  flex: none;
  margin-bottom: 0.8rem;
}

/* ---------- 页头 ---------- */

.setting-page__head {
  display: flex;
  align-items: baseline;
  gap: 0.9rem;
  width: min(88rem, 100%);
  margin: 0 auto 1.1rem;
  padding-left: 0.85rem;
  border-left: 0.18rem solid var(--ui-accent);
}

.setting-page__title {
  font-family: var(--ui-font-disp);
  font-size: 1.35rem;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.setting-page__sub {
  font-size: 0.85rem;
  color: var(--ui-text-2);
}

/* ---------- 模块布局：钢板面板 ---------- */

.setting-layout__body {
  display: flex;
  align-items: stretch;
  width: min(88rem, 100%);
  margin: 0 auto;
  min-height: 28rem;
  border: 1px solid var(--ui-line);
  border-radius: 3px;
  background: var(--ui-steel);
}

/* 左侧导航：下沉槽位 */
.rail {
  display: flex;
  flex-direction: column;
  flex: none;
  width: 12rem;
  padding: 1rem 0.6rem;
  background: var(--ui-well);
  border-right: 1px solid var(--ui-line);
  border-radius: 3px 0 0 3px;
}

.rail__item {
  position: relative;
  padding: 0.7rem 1.1rem;
  margin-bottom: 0.2rem;
  font-size: 0.95rem;
  text-align: left;
  color: var(--ui-text-2);
  cursor: pointer;
  border: none;
  border-radius: 2px;
  background: transparent;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;

  &:hover {
    color: var(--ui-text);
    background: rgba(158, 176, 194, 0.08);
  }

  &.is-active {
    color: var(--ui-accent);
    background: var(--ui-accent-dim);

    /* 激活态左侧信号色指示条 */
    &::before {
      content: '';
      position: absolute;
      left: 0;
      top: 20%;
      bottom: 20%;
      width: 0.14rem;
      border-radius: 1px;
      background: var(--ui-accent);
    }
  }

  &:focus-visible {
    outline-offset: -2px;
  }
}

/* 右侧面板 */
.panel {
  flex: 1;
  min-width: 0;
  padding: 1.2rem 1.5rem 1.4rem;
}

.panel__head {
  display: flex;
  align-items: baseline;
  gap: 0.9rem;
  margin-bottom: 1.2rem;
}

.panel__title {
  font-size: 1.15rem;
  font-weight: 600;
}

.panel__desc {
  font-size: 0.82rem;
  color: var(--ui-text-2);
}

/* 模块底部的示意数据说明（各面板共用） */
.panel :deep(.module-note) {
  margin-top: 1.2rem;
  font-size: 0.78rem;
  color: var(--ui-text-3);
}

/* ---------- 过渡动画 ---------- */

.gate-fade-enter-active,
.gate-fade-leave-active,
.panel-fade-enter-active,
.panel-fade-leave-active {
  transition: opacity 0.18s ease;
}

.gate-fade-enter-from,
.gate-fade-leave-from,
.panel-fade-enter-from,
.panel-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .gate-fade-enter-active,
  .gate-fade-leave-active,
  .panel-fade-enter-active,
  .panel-fade-leave-active,
  .rail__item {
    transition: none;
  }
}
</style>
