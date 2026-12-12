<script setup lang="ts">
/** 404 页面不存在：文案与图形由 ErrorPage 按状态码切换 */
import ErrorPage from './components/ErrorPage.vue'
</script>

<template>
  <ErrorPage :code="404" />
</template>
