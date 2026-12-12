import { createI18n } from 'vue-i18n'
import zhCN from './zh-CN.json'
import enUS from './en-US.json'

/** 语言包内容结构：嵌套键值（叶子为字符串），与 zh-CN.json 对齐 */
interface MessageSchema {
  [key: string]: string | MessageSchema
}

/**
 * 语言注册表：新增语言只需两步 ——
 * 1. 在本目录新增 `<code>.json` 语言包（键结构对齐 zh-CN.json）；
 * 2. 在下方 LOCALES 登记一行（code / label / messages）。
 * 头部语言切换菜单与持久化逻辑自动生效，无需改动其它代码。
 */
export interface LocaleMeta {
  /** 语言代码：同时作为 messages 键与 localStorage 存储值（如 zh-CN / en-US / ja-JP） */
  code: string
  /** 语言自身名称：切换菜单中以其母语显示（如 English / 日本語） */
  label: string
  /** 语言包内容 */
  messages: MessageSchema
}

export const LOCALES: LocaleMeta[] = [
  { code: 'zh-CN', label: '简体中文', messages: zhCN },
  { code: 'en-US', label: 'English', messages: enUS },
  // 后续语言在此登记，例如：
  // { code: 'ja-JP', label: '日本語', messages: jaJP },
]

/** 语言代码类型（随注册表自动扩展） */
export type AppLocale = (typeof LOCALES)[number]['code']

const LOCALE_KEY = 'app-locale'

/** 默认语言：语言包缺失或存储值未登记时兜底 */
const DEFAULT_LOCALE: AppLocale = 'zh-CN'

/** 从 localStorage 恢复语言选择；未登记的值回退默认语言 */
function initialLocale(): AppLocale {
  const saved = localStorage.getItem(LOCALE_KEY)
  return LOCALES.some((l) => l.code === saved) ? (saved as AppLocale) : DEFAULT_LOCALE
}

const i18n = createI18n({
  legacy: false, // 组合式 API 模式：setup 组件统一 useI18n() 取 t；global.locale 为 Ref（切换语言靠 .value 赋值）
  locale: initialLocale(),
  fallbackLocale: DEFAULT_LOCALE,
  messages: Object.fromEntries(LOCALES.map((l) => [l.code, l.messages])),
})

/** 当前语言代码 */
export function currentLocale(): AppLocale {
  return i18n.global.locale.value as AppLocale
}

/** 切换语言并持久化到 localStorage（同步浏览器标签标题） */
export function setLocale(locale: AppLocale) {
  if (!LOCALES.some((l) => l.code === locale)) return
  i18n.global.locale.value = locale
  localStorage.setItem(LOCALE_KEY, locale)
  document.title = i18n.global.t('app.title')
}

/** 当前语言的显示名（切换菜单按钮文案） */
export function localeLabel(locale: AppLocale): string {
  return LOCALES.find((l) => l.code === locale)?.label ?? locale
}

// 首屏同步浏览器标签标题
document.title = i18n.global.t('app.title')

export default i18n
