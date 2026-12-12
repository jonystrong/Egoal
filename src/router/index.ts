import { createRouter, createWebHistory } from 'vue-router'

import Layout from '@/layout/index.vue'

const constantRoutes = [
  {
    path: '/',
    redirect: '/ems',
    component: Layout,
    children: [
      {
        path: '/ems',
        name: 'ems',
        component: () => import('../views/EMS/index.vue'),
      },
      {
        path: '/ess/:id?',
        name: 'ess',
        component: () => import('../views/ESS/index.vue'),
      },
      {
        path: '/setting',
        name: 'setting',
        component: () => import('../views/Setting/index.vue'),
      },
      {
        path: '/device-setting',
        name: 'deviceSetting',
        component: () => import('../views/DeviceSetting/index.vue'),
      },
      {
        path: '/403',
        name: 'forbidden',
        component: () => import('../views/Error/403.vue'),
      },
      {
        path: '/404',
        name: 'notFound',
        component: () => import('../views/Error/404.vue'),
      },
      {
        path: '/500',
        name: 'serverError',
        component: () => import('../views/Error/500.vue'),
      },
    ],
  },
  // 未知路径兜底：统一重定向到 404 页
  {
    path: '/:pathMatch(.*)*',
    redirect: '/404',
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: constantRoutes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) {
      return savedPosition
    }
    return { top: 0 }
  },
})

/* ---------------- 异常兜底 ---------------- */

/** 发版后旧 chunk 失效整页刷新的一次性标记（按目标地址记录，防循环刷新） */
const CHUNK_RELOAD_FLAG = 'router:chunk-reload'

/** 动态导入组件失败（典型：线上发版后浏览器仍持有旧 hash 的 chunk）：
    整页跳转目标地址强制拉取新版资源；同一目标只自动刷一次，避免失败时循环刷新 */
router.onError((error, to) => {
  if (
    !/Failed to fetch dynamically imported module|Importing a module script failed/i.test(
      error.message,
    )
  ) {
    return
  }
  if (sessionStorage.getItem(CHUNK_RELOAD_FLAG) === to.fullPath) return
  sessionStorage.setItem(CHUNK_RELOAD_FLAG, to.fullPath)
  window.location.assign(to.fullPath)
})

/** 任一路由成功挂载后清除刷新标记，恢复后续自动刷新能力 */
router.afterEach(() => {
  sessionStorage.removeItem(CHUNK_RELOAD_FLAG)
})

export default router
