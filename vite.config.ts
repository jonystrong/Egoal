import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import createVitePlugins from './vite/plugins/index.ts'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // 读取 .env / .env.[mode] 中的变量，供插件模块使用（如 VITE_BUILD_COMPRESS 控制构建压缩）
  const viteEnv = loadEnv(mode, process.cwd())

  // 后端统一配置入口（见 .env）：主机与从机端口一致（HTTP 8082 / WS 8083），
  // 代理目标 = 开发联调主机（.env.development 的 VITE_API_HOST）+ 统一端口；
  // 柜体绑定后接口直连从机（src/utils/cabinet.ts）同样从这里取端口。
  const apiHost = viteEnv.VITE_API_HOST || '172.16.60.243'
  const httpPort = viteEnv.VITE_HTTP_PORT || '8082'
  const wsPort = viteEnv.VITE_WS_PORT || '8083'

  return {
    server:{
      port: 5173,
      host: true,
      open: true,
      proxy: {
        // https://cn.vitejs.dev/config/#server-proxy
        [viteEnv.VITE_API_BASEURL]: {
          target: `http://${apiHost}:${httpPort}`,
          changeOrigin: true,
          // rewrite: (p) => p.replace(new RegExp(`^${viteEnv.VITE_API_BASEURL}\/`), '')
        },
        [viteEnv.VITE_API_BASEURL_WS]: {
          target: `ws://${apiHost}:${wsPort}`,
          changeOrigin: true,
          ws: true,
          // 去掉 /ws 前缀：客户端 /ws/coreData → 后端 /coreData
          // rewrite: (p) => p.replace(new RegExp(`^${viteEnv.VITE_API_BASEURL_WS}/`), ''),
        },
      }
      
    },
    // 插件统一在 vite/plugins/ 下按模块维护，此处只做聚合调用
    plugins: createVitePlugins(viteEnv, command === 'build'),
    resolve: {
      // https://cn.vitejs.dev/config/#resolve-alias
      alias: {
        // 设置路径
        '~': fileURLToPath(new URL('./', import.meta.url)),
        // 设置别名
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
      // https://cn.vitejs.dev/config/#resolve-extensions
      extensions: ['.mjs', '.js', '.ts', '.jsx', '.tsx', '.json', '.vue'],
    },
  }
})
