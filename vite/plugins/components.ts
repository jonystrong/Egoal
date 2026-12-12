import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

/**
 * 组件自动注册
 * Element Plus 组件按需引入，无需手动 import（同时写入 components.d.ts 供类型检查使用）
 */
export default function createComponents() {
  return Components({
    resolvers: [ElementPlusResolver()],
  })
}
