import { ref } from 'vue'

/**
 * 大屏亮 / 暗主题切换
 *
 * 主题以 html 根元素上的 `dark` 类为唯一开关：
 * - Element Plus 变量（element-plus.scss）与全局令牌（smart.scss / theme.scss）都按该类提供两套值；
 * - 持久化在 localStorage（key: app-theme），index.html 内联脚本在首屏渲染前应用，避免闪烁；
 * - themeMode 为响应式引用：ECharts 等无法消费 CSS 变量的组件可据此重渲染配色。
 */

export type ThemeMode = 'dark' | 'light'

const THEME_KEY = 'app-theme'

/** 当前主题（响应式；applyTheme / setTheme 时同步） */
export const themeMode = ref<ThemeMode>('dark')

/** 当前生效的主题 */
export function currentTheme(): ThemeMode {
  return themeMode.value
}

/** 把主题应用到根元素（不持久化） */
export function applyTheme(mode: ThemeMode) {
  themeMode.value = mode
  document.documentElement.classList.toggle('dark', mode === 'dark')
}

/** 应用并持久化主题（顶栏切换按钮调用） */
export function setTheme(mode: ThemeMode) {
  applyTheme(mode)
  try {
    localStorage.setItem(THEME_KEY, mode)
  } catch {
    /* 隐私模式等存储不可用时忽略，仅本次会话生效 */
  }
}

/** 读取持久化主题；缺省 / 存储不可用时回退暗色（大屏默认） */
export function initialTheme(): ThemeMode {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}
