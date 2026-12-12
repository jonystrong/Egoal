import type { PluginOption } from 'vite'

import compression from 'vite-plugin-compression'

/**
 * 构建产物压缩：由环境变量 VITE_BUILD_COMPRESS 控制，逗号分隔可选值（不配置则不压缩）
 * 例：VITE_BUILD_COMPRESS=gzip 或 VITE_BUILD_COMPRESS=gzip,brotli
 */
export default function createCompression(env: Record<string, string>): PluginOption[] {
  const { VITE_BUILD_COMPRESS } = env
  const plugins: PluginOption[] = []
  if (!VITE_BUILD_COMPRESS) {
    return plugins
  }
  const compressList = VITE_BUILD_COMPRESS.split(',')
  if (compressList.includes('gzip')) {
    // 产物服务器需开启 gzip 解压：https://nginx.org/en/docs/http/ngx_http_gzip_static_module.html
    plugins.push(compression({ ext: '.gz', deleteOriginFile: false }))
  }
  if (compressList.includes('brotli')) {
    plugins.push(compression({ ext: '.br', algorithm: 'brotliCompress', deleteOriginFile: false }))
  }
  return plugins
}
