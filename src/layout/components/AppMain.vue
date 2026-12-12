<template>
  <section ref="mainRef" class="app-main">
    <router-view v-slot="{ Component, route }">
      <transition name="fade-transform" mode="out-in">
        <keep-alive>
          <component v-if="!route.meta.link" :is="Component" :key="route.path" />
        </keep-alive>
      </transition>
    </router-view>
    <Copyright v-if="showCopyright" />
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Copyright from './Copyright/index.vue'

const showCopyright = ref(false)

/** 大屏模型：头部固定，滚动收敛在本容器内部；切页时回到顶部 */
const route = useRoute()
const mainRef = ref<HTMLElement>()
watch(
  () => route.path,
  () => mainRef.value?.scrollTo({ top: 0 }),
)
</script>

<style scoped lang="scss">
.app-main {
  /* 顶部栏已改为文档流内元素；容器高度 = 视口 - 顶栏，滚动发生在本容器内部 */
  height: calc(100vh - var(--header-h));
  width: 100%;
  position: relative;
  overflow-y: auto;
  overflow-x: hidden;
}
</style>
