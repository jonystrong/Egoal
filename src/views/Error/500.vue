<script setup lang="ts">
/** 500 服务器错误页：文案与图形由 ErrorPage 按状态码切换 */
import ErrorPage from './components/ErrorPage.vue'
</script>

<template>
  <ErrorPage :code="500" />
</template>
