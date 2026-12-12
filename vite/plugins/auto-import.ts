import AutoImport from 'unplugin-auto-import/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

/**
 * API 自动导入
 * 显式声明自动导入的 Element Plus API（同时写入 auto-imports.d.ts 供类型检查使用）
 */
export default function createAutoImport() {
  return AutoImport({
    imports: [{ 'element-plus': ['ElMessage', 'ElMessageBox'] }],
    resolvers: [ElementPlusResolver()],
  })
}
