import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import './assets/styles/index.scss'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import i18n from './locales'
import { applyTheme, initialTheme } from './utils/theme'

// 应用持久化的亮 / 暗主题（index.html 内联脚本已先行应用，此处兜底并保持单一出口）
applyTheme(initialTheme())

const app = createApp(App)

app.use(createPinia())
app.use(router)
app.use(i18n)

app.mount('#app')
