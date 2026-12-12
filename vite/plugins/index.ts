import type { PluginOption } from 'vite'

import createVue from './vue.ts'
import createAutoImport from './auto-import.ts'
import createComponents from './components.ts'
import createSetupExtend from './setup-extend.ts'
import createSvgIcon from './svg-icon.ts'
import createDevTools from './dev-tools.ts'
import createCompression from './compression.ts'

/**
 * 聚合 vite/plugins 下各插件模块，vite.config.ts 只需调用本函数
 * @param viteEnv loadEnv 读取的环境变量（.env.[mode]）
 * @param isBuild 是否为生产构建（command === 'build'）
 */
export default function createVitePlugins(
  viteEnv: Record<string, string>,
  isBuild = false,
): PluginOption[] {
  const vitePlugins: PluginOption[] = []

  // Vue 核心（SFC + JSX）
  vitePlugins.push(...createVue())
  // Element Plus API / 组件自动按需引入
  vitePlugins.push(createAutoImport())
  vitePlugins.push(createComponents())
  // <script setup name> 组件命名
  vitePlugins.push(createSetupExtend())
  // SVG 图标雪碧图
  vitePlugins.push(createSvgIcon(isBuild))
  // 构建压缩：仅生产环境且配置了 VITE_BUILD_COMPRESS 时启用
  if (isBuild) {
    vitePlugins.push(...createCompression(viteEnv))
  }
  // DevTools 调试面板：仅开发环境启用
  if (!isBuild) {
    vitePlugins.push(createDevTools())
  }

  return vitePlugins
}
