import { fileURLToPath, URL } from 'node:url'

import { createSvgIconsPlugin } from 'vite-plugin-svg-icons'

/**
 * SVG 雪碧图
 * src/assets/icons/svg 下的图标注册为 icon-[dir]-[name]，
 * 入口处需引入 'virtual:svg-icons-register' 后配合 SvgIcon 组件使用
 */
export default function createSvgIcon(isBuild: boolean) {
  return createSvgIconsPlugin({
    iconDirs: [fileURLToPath(new URL('../../src/assets/icons/svg', import.meta.url))],
    symbolId: 'icon-[dir]-[name]',
    svgoOptions: isBuild,
  })
}
