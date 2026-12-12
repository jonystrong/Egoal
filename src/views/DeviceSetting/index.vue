<script setup lang="ts">
/**
 * 设备设置页（ESS 页右上角设置入口）
 *
 * 布局：密码验证门（独立密码 654321）→ 顶条（返回 / 控制模式开关 / Tab）→ 内容。
 * 页面标题与当前设备名 / 在线状态显示在全局 Header 品牌区（本页不再有页头）。
 * 两个菜单的内容分别抽在独立组件里，本页只负责门禁 / Tab 切换与总览：
 * - 设备信息：DeviceInfoPanel 自持接口数据 / 筛选搜索折叠 / 点位编辑，
 *   并经 v-model:devices 把设备列表同步上来，供顶部数据总览汇总；
 * - 设备控制：DeviceControlPanel 沿用远程启停 / 重启面板（作用于当前选中的设备）。
 * Tab 用 v-show 切换（面板保持挂载，筛选 / 折叠等状态不因切换丢失）。
 * 路由被 keep-alive 缓存，密码验证结果经 useGateSession 记在 localStorage：
 * 有效期内（期间有操作则滑动续期）再进免输密码，过期后需重新验证。
 */
import { computed, onActivated, onDeactivated, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useGateSession } from '@/composables/useGateSession'
import { useDeviceStore } from '@/stores/modules/device'
import { isFaultRow } from '@/utils/devicePoints'
import { getAutoSwitch, setAutoSwitch } from '@/api/deviceControl'
import type { DeviceMsg } from '@/api/deviceSetting'
import type { DeviceItem } from '@/api/test'

import PasswordGate from '@/components/Password/PasswordGate.vue'
import DeviceInfoPanel from './components/DeviceInfoPanel.vue'
import DeviceControlPanel from './components/DeviceControlPanel.vue'

const router = useRouter()
const deviceStore = useDeviceStore()
const { t } = useI18n()

/** 当前设备完整参数（控制面板使用；名称 / 在线状态显示在全局 Header 品牌区） */
const device = computed<DeviceItem | null>(() => deviceStore.currentDevice)

/* ---------- 顶部模块 Tab ---------- */
const TABS = [
  { key: 'info', labelKey: 'deviceSetting.info' },
  { key: 'control', labelKey: 'deviceSetting.control' },
] as const
const activeKey = ref<(typeof TABS)[number]['key']>('info')

/** 控制模式：手动控制开启后才允许下发控制指令（默认自动控制，按钮全部禁用） */
const manualControl = ref(false)

/* ---------- 手动 / 自动开关与后端同步（c_hub /atuo/switch） ---------- */
/** 开关回显 / 下发中：el-switch loading 转圈并锁定交互，期间不可切换 */
const modeSwitchLoading = ref(false)

/** 手动 / 自动开关回显：挂载与 keep-alive 重进页面时各拉一次（切换柜体后跟随新柜机） */
async function loadAutoSwitch() {
  modeSwitchLoading.value = true
  try {
    manualControl.value = (await getAutoSwitch({ silent: true })) === 1
  } catch {
    /* 读取失败保持本地默认（自动），静默不打扰 */
  } finally {
    modeSwitchLoading.value = false
  }
}

// keep-alive 缓存本页面：重进不重挂载，开关回显经 activated 刷新
onMounted(loadAutoSwitch)
onActivated(loadAutoSwitch)

/** 切换控制模式前先下发后端：成功才放行开关翻转，失败保持原状态复原
 *  （错误提示由 request 统一弹出，返回 false 阻止本地值变化） */
async function beforeModeSwitch(): Promise<boolean> {
  modeSwitchLoading.value = true
  try {
    await setAutoSwitch(manualControl.value ? 0 : 1)
    return true
  } catch {
    return false
  } finally {
    modeSwitchLoading.value = false
  }
}

/* ---------- 设备列表（DeviceInfoPanel 拉取并同步上来，供总览汇总） ---------- */
const devices = ref<DeviceMsg[]>([])

/* ---------- 顶部数据总览（由接口数据汇总） ---------- */
const allPoints = computed(() =>
  devices.value.flatMap((d) => d.tasks.flatMap((task) => task.points)),
)

const overview = computed(() => ({
  deviceNum: devices.value.length,
  taskNum: devices.value.reduce((n, d) => n + d.tasks.length, 0),
  pointNum: allPoints.value.length,
  faultNum: allPoints.value.filter(isFaultRow).length,
  warnNum: allPoints.value.filter((p) => p.fault_code !== 0).length,
}))

/** 返回设备详情；当前设备缺失（从未选择且无缓存，如顶栏直达）时退回 EMS 列表重新选择。刷新后设备由 store 缓存恢复 */
function backToEss() {
  if (device.value?.id) router.push(`/ess/${device.value.id}`)
  else router.push('/ems')
}

/* ---------- 密码验证门 ---------- */
/** 密码会话：验证通过记时间戳，有效期内再进免输密码，
    应用内有点击 / 按键等操作即滑动续期，过期后需重新验证 */
const { unlocked, unlock } = useGateSession('device-setting-unlock-at')
/** 密码门重挂载计数：每次离开页面自增，需重新验证时以全新状态挂载密码门 */
const gateTick = ref(0)

// keep-alive 缓存了本页面组件：有效期内再进由 useGateSession 直接放行；
// 离开时重挂密码门（:key），清空上一次验证残留的输入
// （自动刷新定时器由 DeviceInfoPanel 在自身 onDeactivated / onUnmounted 里清理）
onDeactivated(() => {
  gateTick.value += 1
})
</script>

<template>
  <div class="device-setting-page">
    <!-- 顶条：返回设备详情 + 控制模式开关（仅控制 Tab）+ 模块菜单（顶部 Tab）
         （原页头「设备设置 / 当前设备」已上移到全局 Header 品牌区） -->
    <div class="page-bar">
      <button type="button" class="steel-btn" @click="backToEss">
        {{ device ? t('deviceSetting.back') : t('deviceSetting.toEms') }}
      </button>

      <div class="page-bar__right">
        <!-- 控制模式开关：仅设备控制 Tab 显示，手动控制开启后控制按钮才可点击；
             下发期间 loading 转圈锁定交互，失败由 before-change 保持原状态 -->
        <div v-if="unlocked && activeKey === 'control'" class="mode-switch">
          <span class="mode-switch__label" :class="{ 'is-manual': manualControl }">
            {{ t(manualControl ? 'deviceSetting.csModeManual' : 'deviceSetting.csModeAuto') }}
          </span>
          <el-switch
            v-model="manualControl"
            :loading="modeSwitchLoading"
            :before-change="beforeModeSwitch"
          />
        </div>

        <!-- 模块菜单：设备信息 / 设备控制 -->
        <nav
          v-if="unlocked"
          class="page-tabs"
          role="tablist"
          :aria-label="t('deviceSetting.title')"
        >
          <button
            v-for="tab in TABS"
            :key="tab.key"
            type="button"
            class="page-tabs__item"
            role="tab"
            :aria-selected="activeKey === tab.key"
            :class="{ 'is-active': activeKey === tab.key }"
            @click="activeKey = tab.key"
          >
            {{ t(tab.labelKey) }}
          </button>
        </nav>
      </div>
    </div>

    <Transition name="gate-fade" mode="out-in">
      <!-- 密码验证门 -->
      <PasswordGate v-if="!unlocked" :key="gateTick" password="654321" @success="unlock" />

      <!-- 验证通过：页面内容（信息模块无需选中设备，直接可进） -->
      <div v-else key="content" class="page-body">
        <!-- ---------- 设备信息模块（面板自持数据，Tab 切换仅隐藏不卸载；
             设备数 / 任务组 / 点位数等总览卡片仅随本模块展示） ---------- -->
        <section v-show="activeKey === 'info'" class="info-module">
          <!-- 顶部数据总览 -->
          <div class="overview">
            <article class="ovcard ovcard--energy">
              <div class="ovcard__top">
                <span class="ovcard__label">{{ t('deviceSetting.deviceNum') }}</span>
                <span class="ovcard__badge">TOTAL DEVICE</span>
              </div>
              <div class="ovcard__value">
                <b>{{ overview.deviceNum }}</b>
              </div>
            </article>
            <article class="ovcard ovcard--energy">
              <div class="ovcard__top">
                <span class="ovcard__label">{{ t('deviceSetting.taskNum') }}</span>
                <span class="ovcard__badge">TOTAL TASK</span>
              </div>
              <div class="ovcard__value">
                <b>{{ overview.taskNum }}</b>
              </div>
            </article>
            <article class="ovcard ovcard--energy">
              <div class="ovcard__top">
                <span class="ovcard__label">{{ t('deviceSetting.pointNum') }}</span>
                <span class="ovcard__badge">TOTAL POINT</span>
              </div>
              <div class="ovcard__value">
                <b>{{ overview.pointNum }}</b>
              </div>
            </article>
            <article class="ovcard ovcard--danger">
              <div class="ovcard__top">
                <span class="ovcard__label">{{ t('deviceSetting.alarmNum') }}</span>
                <span class="ovcard__badge">ERROR POINT</span>
              </div>
              <div class="ovcard__value">
                <b>{{ overview.faultNum }}</b>
              </div>
            </article>
            <article class="ovcard ovcard--eff">
              <div class="ovcard__top">
                <span class="ovcard__label">{{ t('deviceSetting.warnNum') }}</span>
                <span class="ovcard__badge">WARNING POINT</span>
              </div>
              <div class="ovcard__value">
                <b>{{ overview.warnNum }}</b>
              </div>
            </article>
          </div>

          <DeviceInfoPanel v-model:devices="devices" />
        </section>

        <!-- ---------- 设备控制模块 ---------- -->
        <section v-show="activeKey !== 'info'" class="control-module">
          <DeviceControlPanel :device="device" :manual-control="manualControl" />
        </section>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
/* 页面骨架：占满顶栏以下视口且页面本身不滚动；
   顶条 / 总览卡固定，信息 / 控制两个模块的内容在各自分区内滚动
   （手机端见底部媒体查询，仅工具条固定） */
.device-setting-page {
  /* 整页内容统一的最大宽度：顶条 / 总览卡 / 模块内容共用 */
  --page-max: 76rem;

  display: flex;
  flex-direction: column;
  height: calc(100vh - var(--header-h));
  /* 顶部收窄，给下方设备表格留出更多可视高度 */
  padding: 0.8rem 1.5rem 2.6rem;
  color: var(--ui-text);
  overflow-x: hidden;
  overflow-y: auto;
}

/* 解锁后的内容区：纵向 flex，把剩余高度让给滚动模块 */
.page-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  width: min(var(--page-max), 100%);
  margin-inline: auto;
}

/* ---------- 顶条：返回 + 控制模式开关 + 顶部模块 Tab ---------- */
.page-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-shrink: 0;
  width: min(var(--page-max), 100%);
  margin: 0 auto 0.8rem;
}

/* 右侧组合：控制模式开关 + 模块菜单 */
.page-bar__right {
  display: flex;
  align-items: center;
  gap: 1.2rem;
}

.page-tabs {
  display: flex;
  overflow: hidden;
  border: 1px solid var(--ui-line);
  border-radius: 3px;
  background: var(--ui-well);
}

.page-tabs__item {
  min-width: 11rem;
  padding: 0.62rem 2rem;
  font-size: 0.95rem;
  color: var(--ui-text-2);
  background: transparent;
  border: none;
  border-right: 1px solid var(--ui-line);
  cursor: pointer;
  transition:
    color 0.15s ease,
    background-color 0.15s ease,
    box-shadow 0.15s ease;

  &:last-child {
    border-right: none;
  }

  &:hover {
    color: var(--ui-text);
  }

  /* 激活态：信号色文字 + 底部指示条，像 PLC 面板的选择开关 */
  &.is-active {
    color: var(--ui-accent);
    background: var(--ui-accent-dim);
    box-shadow: inset 0 -2px 0 var(--ui-accent);
  }
}

/* 控制模式开关（设备控制 Tab）：顶条右侧、模块菜单左边，手动控制开启后控制按钮才可用 */
.mode-switch {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;

  &__label {
    font-size: 0.85rem;
    color: var(--ui-text-3);
    transition: color 0.15s ease;

    &.is-manual {
      color: var(--ui-online);
    }
  }
}

/* ---------- 总览卡（本页压低卡高，给下方设备表格让出更多可视高度） ---------- */
.overview {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 16px;
  flex-shrink: 0;
  margin-bottom: 0.9rem;
  min-height: 0;

  /* 覆盖 smart.scss 默认内边距：上下大幅收窄 */
  .ovcard {
    padding: 0.45rem 0.9rem 0.4rem;
  }

  /* 左侧信号色条随卡高缩短 */
  .ovcard::before {
    height: 1.7rem;
  }

  .ovcard--danger {
    --accent: #e4390e;
  }

  .ovcard__badge {
    margin-top: 0.25rem;
  }

  /* 大数字同步缩小、行距收紧 */
  .ovcard__value {
    margin: 0.15rem 0 0.05rem;

    b {
      font-size: 1.6rem;
    }
  }
}

/* ---------- 信息模块：剩余高度全给卡列表滚动 ----------
   宽度由 .page-body 统一约束，这里铺满父容器即可 */
.info-module {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

/* ---------- 设备控制模块：三栏实时卡片，宽度与页面统一 ---------- */
.control-module {
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow-y: auto;
  padding-bottom: 0.4rem;
}

/* ---------- 过渡动画 ---------- */
.gate-fade-enter-active,
.gate-fade-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.gate-fade-enter-from,
.gate-fade-leave-from {
  opacity: 0;
}

/* ---------- 手机端适配 ---------- */
@media (max-width: 768px) {
  .device-setting-page {
    padding: 1rem 0.8rem 2rem;
  }

  .page-bar {
    flex-wrap: wrap;
  }

  /* 右侧组合（控制开关 + Tab）撑满整行，Tab 内按钮均分 */
  .page-bar__right {
    order: 3;
    width: 100%;

    .page-tabs {
      flex: 1;

      .page-tabs__item {
        min-width: 0;
        padding: 0.55rem 0.5rem;
        font-size: 0.88rem;
      }
    }
  }

  .overview {
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
  }

  /* 手机端只固定工具条：标题 / 总览卡随内容一起滚，
     滚动容器换成 .page-body，信息 / 控制两个模块都不再单独分区，
     内容随 page-body 滚动（工具条吸顶规则在 DeviceInfoPanel 内） */
  .page-body {
    overflow-y: auto;
  }

  .info-module {
    display: block;
    flex: none;
  }

  .control-module {
    flex: none;
    overflow: visible;
  }
}

@media (prefers-reduced-motion: reduce) {
  .gate-fade-enter-active,
  .gate-fade-leave-active {
    transition: none;
  }
}
</style>
