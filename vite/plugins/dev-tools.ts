import vueDevTools from 'vite-plugin-vue-devtools'

/** Vue DevTools 调试面板（仅开发环境生效） */
export default function createDevTools() {
  return vueDevTools()
}
