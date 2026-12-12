<template>
  <header class="topbar">
    <div class="topbar__wing topbar__wing--left" aria-hidden="true">
      <span></span><span></span><span></span>
    </div>

    <div class="brand">
      <div class="brand__mark" aria-hidden="true">
        <svg viewBox="0 0 48 48" fill="none">
          <path d="M24 2 43 13v22L24 46 5 35V13L24 2Z" stroke="currentColor" stroke-width="1.4" />
          <path
            d="M24 8 37.5 16v16L24 40 10.5 32V16L24 8Z"
            stroke="currentColor"
            stroke-width=".7"
            opacity=".45"
          />
          <path d="m27 13-9 12h6l-3 10 10-13h-6l2-9Z" fill="currentColor" />
        </svg>
      </div>
      <div class="brand__text">
        <h1 :class="{ 'is-compact': isDevSetting }">
          {{ routeTitle.title }}
          <!-- 设备设置页：标题后跟随当前设备名 + 在线状态（原页头内容上移） -->
          <span v-if="isDevSetting && device" class="brand__device">
            {{ device.name }}
            <em :class="statusClass(device.status)">{{ statusLabel(device.status) }}</em>
          </span>
        </h1>
        <p>{{ routeTitle.sub }}</p>
      </div>
    </div>

    <div class="topbar__right">

      <div class="weather" :aria-label="t('smart.weather')">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M7 18h10a4 4 0 0 0 .4-7.98A6 6 0 0 0 6.2 9.2 4.4 4.4 0 0 0 7 18Z"
            stroke="currentColor"
            stroke-width="1.3"
          />
        </svg>
        <span>{{ t('smart.weather') }} <b>26°C</b></span>
      </div>

      <div class="clockbox">
        <div class="clockbox__date">{{ dateText }}</div>
        <div class="clockbox__time">{{ timeText }}</div>
      </div>

      <!-- 告警等级状态：当前最高等级灯（高红/中琥珀/低蓝）+ ?（悬浮看等级说明）+ 点击下拉各等级事件 -->
      <div class="alarm-switch">
        <button
          class="alarm-btn"
          :class="`alarm-btn--${topLevel.lv}`"
          :title="t('header.alarmStatus')"
          :aria-label="t('header.alarmStatus')"
          @click="alarmOpen = !alarmOpen"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
            <path
              d="M12 3.6 21.4 19.6H2.6L12 3.6Z"
              stroke-width="1.6"
              stroke-linejoin="round"
            />
            <path d="M12 9.5v4.4" stroke-width="1.6" stroke-linecap="round" />
            <path d="M12 16.6v.01" stroke-width="1.6" stroke-linecap="round" />
          </svg>
          <span class="alarm-btn__lv">{{ topLevel.label }}</span>
          <b class="alarm-btn__n">{{ topLevel.n }}</b>
        </button>
        <!-- ?：悬浮展开三等级介绍（纯 CSS hover/focus，无 teleport） -->
        <span class="alarm-help" tabindex="0" :aria-label="t('header.alarmStatus')">
          ?
          <div class="alarm-help__pop" role="tooltip">
            <div
              v-for="lv in LV_META"
              :key="lv.key"
              class="alarm-help__row"
              :class="`alarm-help__row--${lv.key}`"
            >
              <i></i><b>{{ t(lv.labelKey) }}</b><span>{{ t(lv.descKey) }}</span>
            </div>
          </div>
        </span>
        <!-- 点击告警图标：下拉展示各告警等级的事件列表 -->
        <Transition name="menu-pop">
          <div v-if="alarmOpen" class="alarm-menu">
            <section
              v-for="lv in LV_META"
              :key="lv.key"
              class="alarm-menu__sec"
              :class="`alarm-menu__sec--${lv.key}`"
            >
              <div class="alarm-menu__head">
                <i></i>
                <b>{{ t(lv.labelKey) }}</b>
                <em>{{ t(lv.descKey) }}</em>
              </div>
              <ul v-if="eventsOf(lv.key).length">
                <li v-for="ev in eventsOf(lv.key)" :key="ev.time + ev.key">
                  <span>{{ ev.time }}</span>
                  <p>{{ t(ev.key) }}</p>
                </li>
              </ul>
              <div v-else class="alarm-menu__empty">{{ t('header.alarmEmpty') }}</div>
            </section>
          </div>
        </Transition>
      </div>

      <!-- 语言切换：注册表驱动下拉 -->
      <div class="lang-switch">
        <button
          class="lang-btn"
          :title="localeLabel(current)"
          :aria-label="localeLabel(current)"
          @click="langOpen = !langOpen"
        >
          {{ localeLabel(current) }}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <Transition name="menu-pop">
          <ul v-if="langOpen" class="lang-menu">
            <li v-for="l in LOCALES" :key="l.code">
              <button
                type="button"
                class="lang-menu__item"
                :class="{ 'is-active': l.code === current }"
                @click="selectLocale(l.code)"
              >
                {{ l.label }}
              </button>
            </li>
          </ul>
        </Transition>
      </div>

      <!-- 主题切换：亮 / 暗一键切换（html.dark 开关，见 utils/theme.ts） -->
      <button
        class="theme-btn"
        :title="isDark ? t('header.toLight') : t('header.toDark')"
        :aria-label="isDark ? t('header.toLight') : t('header.toDark')"
        @click="toggleTheme"
      >
        <!-- 暗色下显示太阳（切往亮色），亮色下显示月亮（切往暗色） -->
        <svg
          v-if="isDark"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path
            d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
          />
        </svg>
        <svg
          v-else
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
      </button>

      <button
        class="settings-btn"
        :title="t('header.settings')"
        :aria-label="t('header.settings')"
        @click="handleSettings"
      >
        <IconSetting />
      </button>
    </div>

    <!-- 点击空白处收起语言菜单 / 告警下拉 -->
    <div
      v-if="langOpen || alarmOpen"
      class="lang-blank"
      aria-hidden="true"
      @click="
        () => {
          langOpen = false
          alarmOpen = false
        }
      "
    ></div>

    <div class="topbar__wing topbar__wing--right" aria-hidden="true">
      <span></span><span></span><span></span>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { LOCALES, localeLabel, setLocale, type AppLocale } from '@/locales'
import { setTheme, themeMode } from '@/utils/theme'
import { statusClass, statusLabel } from '@/utils/deviceStatus'
import { useDeviceStore } from '@/stores/modules/device'
import IconSetting from '@/components/icons/IconSetting.vue'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const deviceStore = useDeviceStore()

/** 设备设置页：标题缩小并在其后显示当前设备名 + 在线状态 */
const isDevSetting = computed(() => route.path.startsWith('/device-setting'))
const device = computed(() => deviceStore.currentDevice)

/* ---------- 亮 / 暗主题一键切换 ---------- */
const isDark = computed(() => themeMode.value === 'dark')
function toggleTheme() {
  setTheme(isDark.value ? 'light' : 'dark')
}
/** 标题随路由切换：EMS 主屏 / ESS 详情 / 两个设置页各自显示对应名称 */
const routeTitle = computed(() => {
  const p = route.path
  if (p.startsWith('/ess')) return { title: t('ess.title'), sub: t('ess.sub') }
  if (p.startsWith('/device-setting'))
    return { title: t('deviceSetting.title'), sub: t('deviceSetting.sub') }
  if (p.startsWith('/setting')) return { title: t('setting.title'), sub: t('setting.sub') }
  return {
    title: t('app.title'),
    sub: 'SMART ENERGY MANAGEMENT · COMMAND CENTER',
  }
})

/** 设置入口按当前页面分流：EMS 进系统设置页，其余进设备设置页 */
const handleSettings = () => {
  if (route.path === '/ems') router.push('/setting')
  else router.push('/device-setting')
}

/* ---------- 语言菜单 ---------- */
const langOpen = ref(false)
const current = computed<AppLocale>(() => locale.value as AppLocale)
function selectLocale(code: AppLocale) {
  setLocale(code)
  langOpen.value = false
}

/* ---------- 告警等级状态：低/中/高三色 + ? 等级介绍 + 点击下拉事件（演示数据） ---------- */
type AlarmLv = 'high' | 'mid' | 'low'
/** 三等级元数据：labelKey/descKey 供 ? 悬浮与下拉头部复用 */
const LV_META: { key: AlarmLv; labelKey: string; descKey: string }[] = [
  { key: 'high', labelKey: 'header.alarmHigh', descKey: 'header.alarmHighDesc' },
  { key: 'mid', labelKey: 'header.alarmMid', descKey: 'header.alarmMidDesc' },
  { key: 'low', labelKey: 'header.alarmLow', descKey: 'header.alarmLowDesc' },
]
/** 告警事件演示数据（接入真实接口后替换为接口数据） */
const alarmEvents = ref<{ time: string; lv: AlarmLv; key: string }[]>([
  { time: '10:22', lv: 'high', key: 'header.alarmEvH1' },
  { time: '09:31', lv: 'high', key: 'header.alarmEvH2' },
  { time: '08:16', lv: 'mid', key: 'header.alarmEvM1' },
  { time: '07:44', lv: 'mid', key: 'header.alarmEvM2' },
  { time: '06:05', lv: 'low', key: 'header.alarmEvL1' },
  { time: '05:12', lv: 'low', key: 'header.alarmEvL2' },
])
/** 某等级下的事件列表 */
function eventsOf(lv: AlarmLv) {
  return alarmEvents.value.filter((e) => e.lv === lv)
}
/** 当前最高告警等级（LV_META 按高→中→低排列，取首个有事件的等级）与该等级事件数 */
const topLevel = computed(() => {
  const hit = LV_META.find((lv) => eventsOf(lv.key).length > 0)
  return { lv: hit?.key ?? 'low', label: t(hit?.labelKey ?? 'header.alarmLow'), n: hit ? eventsOf(hit.key).length : 0 }
})
const alarmOpen = ref(false)

/* ---------- 实时时钟（跟随语言格式化） ---------- */
const now = ref(new Date())
let timer = -1
timer = window.setInterval(() => {
  now.value = new Date()
}, 1000)
onUnmounted(() => window.clearInterval(timer))

const dateText = computed(() => {
  const loc = locale.value === 'en-US' ? 'en-US' : 'zh-CN'
  return now.value.toLocaleDateString(loc, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })
})
const timeText = computed(() => {
  const p = (n: number) => String(n).padStart(2, '0')
  const d = now.value
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
})
</script>

<style scoped>
/* 设备设置页：标题缩小（原页头「设备设置」并入顶栏，需给右侧内容让位） */
.brand__text h1.is-compact {
  font-size: clamp(15px, 1.05vw, 20px);
}

/* 标题后的当前设备名 + 在线状态（原页头「当前设备：xxx」精简而来） */
.brand__device {
  margin-left: 0.6rem;
  font-size: clamp(11px, 0.72vw, 14px);
  font-weight: 500;
  letter-spacing: normal;
  color: var(--dim);
  white-space: nowrap;

  em {
    margin-left: 0.35rem;
    font-style: normal;

    &.is-online {
      color: var(--ui-online);
    }
    &.is-alarm {
      color: var(--ui-alarm);
    }
    &.is-offline,
    &.is-unknown {
      color: var(--ui-offline);
    }
  }
}

/* 语言切换：下拉菜单（注册表驱动） */
.lang-switch {
  position: relative;
  flex: none;
}

/* ---------- 告警等级状态（高=红 / 中=琥珀 / 低=蓝，随当前最高等级着色） ---------- */
.alarm-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
}

.alarm-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  height: 2rem;
  padding: 0 0.6rem;
  font-family: var(--font-num);
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--muted);
  background: rgba(9, 26, 42, 0.5);
  border: 1px solid var(--line);
  border-radius: 2px;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;

  svg {
    width: 1rem;
    height: 1rem;
    flex: none;
  }

  &:hover {
    background: rgba(53, 224, 208, 0.08);
    border-color: color-mix(in srgb, var(--lv-c, var(--cyan)) 40%, transparent);
  }
}

/* 等级着色经 --lv-c：按钮边框/文字与下拉、? 弹层共用同一语义色 */
.alarm-btn--high {
  --lv-c: var(--red);
}
.alarm-btn--mid {
  --lv-c: var(--amber);
}
.alarm-btn--low {
  --lv-c: var(--blue);
}
.alarm-btn--high,
.alarm-btn--mid,
.alarm-btn--low {
  color: var(--lv-c);
  border-color: color-mix(in srgb, var(--lv-c) 42%, transparent);
  background: color-mix(in srgb, var(--lv-c) 10%, transparent);
}

.alarm-btn__lv {
  white-space: nowrap;
}
.alarm-btn__n {
  font-size: 0.72rem;
  color: inherit;
  opacity: 0.85;
}

/* ?：等级介绍悬浮弹层（focus 同样展开，键盘可达） */
.alarm-help {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.15rem;
  height: 1.15rem;
  margin-left: 0.3rem;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--dim);
  border: 1px solid var(--line-mid);
  border-radius: 50%;
  cursor: help;
  transition:
    color 0.15s ease,
    border-color 0.15s ease;
}
.alarm-help:hover,
.alarm-help:focus {
  color: var(--cyan);
  border-color: color-mix(in srgb, var(--cyan) 45%, transparent);
}
.alarm-help__pop {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: -1.2rem;
  z-index: 31;
  display: none;
  min-width: 16rem;
  max-width: 22rem;
  padding: 0.5rem 0.7rem;
  background: var(--surface-2);
  border: 1px solid var(--line-mid);
  box-shadow: 0 0.2rem 0.8rem rgba(0, 0, 0, 0.45);
}
.alarm-help:hover .alarm-help__pop,
.alarm-help:focus .alarm-help__pop {
  display: block;
}
.alarm-help__row {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  padding: 0.3rem 0;
  font-size: 0.72rem;
}
.alarm-help__row + .alarm-help__row {
  border-top: 1px solid var(--line);
}
.alarm-help__row i {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  flex: none;
  align-self: center;
}
.alarm-help__row--high i {
  background: var(--red);
}
.alarm-help__row--mid i {
  background: var(--amber);
}
.alarm-help__row--low i {
  background: var(--blue);
}
.alarm-help__row b {
  flex: none;
  color: var(--text);
}
.alarm-help__row span {
  color: var(--muted);
}

/* ---------- 告警下拉：按等级分节（节头语义色条 + 事件时间线） ---------- */
.alarm-menu {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: 0;
  z-index: 30;
  min-width: 19rem;
  max-height: 26rem;
  overflow-y: auto;
  padding: 0.4rem;
  background: var(--surface-2);
  border: 1px solid var(--line-mid);
  box-shadow: 0 0.2rem 0.8rem rgba(0, 0, 0, 0.45);
}
.alarm-menu__sec {
  --lv-c: var(--muted);
}
.alarm-menu__sec--high {
  --lv-c: var(--red);
}
.alarm-menu__sec--mid {
  --lv-c: var(--amber);
}
.alarm-menu__sec--low {
  --lv-c: var(--blue);
}
.alarm-menu__head {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.4rem 0.5rem;
  color: var(--lv-c);
  background: color-mix(in srgb, var(--lv-c) 8%, transparent);
  border-left: 2px solid var(--lv-c);
}
.alarm-menu__head i {
  width: 0.5rem;
  height: 0.5rem;
  flex: none;
  background: var(--lv-c);
  box-shadow: 0 0 6px color-mix(in srgb, var(--lv-c) 60%, transparent);
}
.alarm-menu__head b {
  font-size: 0.8rem;
  white-space: nowrap;
}
.alarm-menu__head em {
  margin-left: auto;
  font-style: normal;
  font-size: 0.68rem;
  color: var(--dim);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.alarm-menu ul {
  margin: 0.2rem 0 0.1rem;
  padding: 0;
  list-style: none;
}
.alarm-menu li {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  padding: 0.3rem 0.5rem;
  font-size: 0.72rem;
}
.alarm-menu li span {
  flex: none;
  font-family: var(--font-num);
  color: var(--dim);
}
.alarm-menu li p {
  margin: 0;
  min-width: 0;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.alarm-menu__empty {
  padding: 0.3rem 0.5rem 0.4rem;
  font-size: 0.7rem;
  color: var(--dim);
}

.lang-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  height: 2rem;
  padding: 0 0.6rem;
  font-family: var(--font-num);
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--muted);
  background: rgba(9, 26, 42, 0.5);
  border: 1px solid var(--line);
  border-radius: 2px;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;

  svg {
    width: 0.7rem;
    height: 0.7rem;
  }

  &:hover {
    color: var(--cyan);
    background: rgba(53, 224, 208, 0.08);
    border-color: rgba(53, 224, 208, 0.35);
  }
}

.lang-menu {
  position: absolute;
  top: calc(100% + 0.4rem);
  right: 0;
  z-index: 30;
  min-width: 9rem;
  padding: 0.3rem;
  margin: 0;
  list-style: none;
  background: var(--surface-2);
  border: 1px solid var(--line-mid);
  box-shadow: 0 0.2rem 0.8rem rgba(0, 0, 0, 0.45);
}

.lang-menu__item {
  display: block;
  width: 100%;
  padding: 0.5rem 0.8rem;
  font-size: 0.85rem;
  text-align: left;
  color: var(--muted);
  background: transparent;
  border: none;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;

  &:hover {
    color: var(--text);
    background: rgba(53, 224, 208, 0.08);
  }

  &.is-active {
    color: var(--cyan);
    background: rgba(53, 224, 208, 0.1);
  }
}

/* 菜单展开时的全屏透明遮罩 */
.lang-blank {
  position: fixed;
  inset: 0;
  z-index: 2;
}

.menu-pop-enter-active,
.menu-pop-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}

.menu-pop-enter-from,
.menu-pop-leave-to {
  opacity: 0;
  transform: translateY(-0.3rem);
}

.settings-btn,
.theme-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  color: var(--muted);
  background: rgba(9, 26, 42, 0.5);
  border: 1px solid var(--line);
  border-radius: 2px;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;

  svg {
    width: 1.1rem;
    height: 1.1rem;
  }

  &:hover {
    color: var(--cyan);
    background: rgba(53, 224, 208, 0.08);
    border-color: rgba(53, 224, 208, 0.35);
  }
}

@media (prefers-reduced-motion: reduce) {
  .lang-btn,
  .settings-btn,
  .theme-btn {
    transition: none;
  }
}
</style>
