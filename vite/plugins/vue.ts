import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'

/** Vue 单文件组件支持（含 JSX/TSX 语法） */
export default function createVue() {
  return [vue(), vueJsx()]
}
