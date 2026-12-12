import { ref } from 'vue'
import { defineStore } from 'pinia'

import {
  getToken as getCachedToken,
  setToken as cacheToken,
  removeToken as clearCookieToken,
} from '@/utils/auth'

/** 用户登录态：token 存 Cookie（auth.ts 持久层），store 内保存响应式副本 */
export const useUserStore = defineStore('user', () => {
  /** 登录 token：初始值从 Cookie 读回（页面刷新后仍在） */
  const token = ref<string>(getCachedToken() ?? '')

  /** 保存 token：同步内存副本与 Cookie（登录成功后调用） */
  function setToken(newToken: string) {
    token.value = newToken
    cacheToken(newToken)
  }

  /** 清除登录态（登出 / token 失效时调用） */
  function clearToken() {
    token.value = ''
    clearCookieToken()
  }

  return { token, setToken, clearToken }
})
