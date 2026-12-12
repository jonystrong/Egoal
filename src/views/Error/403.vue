<script setup lang="ts">
/** 403 无权限页：文案与图形由 ErrorPage 按状态码切换 */
import ErrorPage from './components/ErrorPage.vue'
</script>

<template>
  <ErrorPage :code="403" />
</template>
