/**
 * 设置页密码会话（滑动过期）
 *
 * 密码验证通过的那一刻在 localStorage 记一个时间戳，之后：
 * - 有效期内再进设置页直接放行，不用重复输密码（离开页面时间戳保留）；
 * - 解锁期间应用内的点击 / 按键 / 滚轮等任意操作都会重置时间戳（滑动续期）；
 * - 超过有效期后再进设置页，清除时间戳并要求重新验证。
 *
 * 已解锁停留在页面内时，即便超时也不会被中途踢回密码门（只在进门时校验），
 * 但过期之后的操作不会「复活」会话。
 */
import { onActivated, onDeactivated, onMounted, onUnmounted, ref } from 'vue'

/** 密码有效期（毫秒）：暂设 1 分钟方便测试，测试完改为 30 * 60 * 1000（30 分钟） */
const GATE_SESSION_TTL = 30 * 60 * 1000

/** 视为「用户有操作」的事件：按下鼠标 / 触摸、敲键盘、滚动滚轮 */
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel'] as const

/**
 * @param storageKey 时间戳在 localStorage 的键；各密码门（系统设置 / 设备设置）各用一个键，会话互不影响
 */
export function useGateSession(storageKey: string) {
  /** 是否已通过密码验证（首次输入通过，或有效期内免验证放行） */
  const unlocked = ref(false)

  let watching = false

  /** 把时间戳重置为当前时刻 */
  function markActive() {
    localStorage.setItem(storageKey, String(Date.now()))
  }

  /** 会话是否仍在有效期；已过期则顺带清掉残留时间戳 */
  function isAlive() {
    const last = Number(localStorage.getItem(storageKey))
    if (!last) return false
    if (Date.now() - last < GATE_SESSION_TTL) return true
    localStorage.removeItem(storageKey)
    return false
  }

  /** 任意用户操作：只在会话仍有效时续期，过期后不再续 */
  function onActivity() {
    if (unlocked.value && isAlive()) markActive()
  }

  function startWatching() {
    if (watching) return
    watching = true
    for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onActivity, { passive: true })
  }

  function stopWatching() {
    if (!watching) return
    watching = false
    for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity)
  }

  /** 密码验证通过：记时间戳，并开始跟踪用户操作做滑动续期 */
  function unlock() {
    unlocked.value = true
    markActive()
    startWatching()
  }

  /** 进入 / 回到页面：按时间戳决定免验证放行还是重新验证 */
  function resume() {
    if (isAlive()) {
      unlocked.value = true
      startWatching()
    } else {
      unlocked.value = false
      stopWatching()
    }
  }

  // 路由 keep-alive 下 mounted / activated 在首次进入时都会触发，resume 重复执行无副作用；
  // 组件不在 keep-alive 内单独使用时由 mounted 兜底。
  // 休眠（onDeactivated）只停掉操作监听，时间戳保留——有效期内再进仍然放行。
  onMounted(resume)
  onActivated(resume)
  onDeactivated(stopWatching)
  onUnmounted(stopWatching)

  return { unlocked, unlock }
}
