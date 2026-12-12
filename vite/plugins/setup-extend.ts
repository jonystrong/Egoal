import setupExtend from 'unplugin-vue-setup-extend-plus/vite'

/** 支持 <script setup name="ComponentName"> 直接为组件命名 */
export default function createSetupExtend() {
  return setupExtend({})
}
