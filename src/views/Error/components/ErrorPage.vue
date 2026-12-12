<script setup lang="ts">
/**
 * 通用异常页（403 / 404 / 500 共用）
 *
 * 由 code 决定文案（i18n：error.e403 / e404 / e500）与图标；
 * 视觉沿用大屏设计令牌（smart.scss --* / theme.scss --ui-*），亮暗主题自适应。
 * 动作：返回首页（/ems）、返回上一页（无浏览历史时兜底回首页）。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const props = defineProps<{
  /** HTTP 状态码：403 / 404 / 500 */
  code: number
}>()

const { t } = useI18n()
const router = useRouter()

/** 文案键前缀：error.e403 / error.e404 / error.e500 */
const keyPrefix = computed(() => `error.e${props.code}`)

/** 返回上一页；直接输入地址进入（无浏览历史）时兜底回首页 */
function goBack() {
  if (window.history.state?.back) router.back()
  else router.push('/ems')
}

/** 返回首页（EMS 大屏） */
function backHome() {
  router.push('/ems')
}
</script>

<template>
  <section class="error-page">
    <!-- 背景层：网格 + 辉光，与 EMS 大屏 .bg 同语言 -->
    <div class="error-page__bg" aria-hidden="true">
      <div class="error-page__grid"></div>
      <div class="error-page__glow"></div>
    </div>

    <div class="error-page__body">
      <!-- 六边形徽标：与顶栏品牌标同形，内部图形随状态码切换 -->
      <svg class="error-page__icon" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <path d="M24 2 43 13v22L24 46 5 35V13L24 2Z" stroke="currentColor" stroke-width="1.4" />
        <path
          d="M24 8 37.5 16v16L24 40 10.5 32V16L24 8Z"
          stroke="currentColor"
          stroke-width=".7"
          opacity=".45"
        />
        <!-- 403：挂锁 -->
        <g v-if="code === 403" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
          <path d="M18.5 22.5v-4a5.5 5.5 0 0 1 11 0v4" />
          <rect x="15.5" y="22.5" width="17" height="12" rx="1.5" />
          <path d="M24 26.5v3" />
        </g>
        <!-- 404：放大镜 + 叉 -->
        <g v-else-if="code === 404" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
          <circle cx="21.5" cy="21.5" r="8" />
          <path d="m27.5 27.5 7 7" />
          <path d="m18.8 18.8 5.4 5.4m0-5.4-5.4 5.4" />
        </g>
        <!-- 500：告警三角 -->
        <g
          v-else
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M24 10.5 38.5 36h-29L24 10.5Z" />
          <path d="M24 19.5v7.5" />
          <circle cx="24" cy="31" r="1.3" fill="currentColor" stroke="none" />
        </g>
      </svg>

      <!-- 状态码大字 -->
      <div class="error-page__code">{{ code }}</div>

      <h1 class="error-page__title">{{ t(`${keyPrefix}.title`) }}</h1>
      <p class="error-page__sub">{{ t(`${keyPrefix}.sub`) }}</p>
      <p class="error-page__desc">{{ t(`${keyPrefix}.desc`) }}</p>

      <div class="error-page__actions">
        <button type="button" class="steel-btn" @click="backHome">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path
              d="m3 10.5 9-7.5 9 7.5M5.5 9v11h13V9"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          {{ t('error.backHome') }}
        </button>
        <button type="button" class="steel-btn" @click="goBack">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path
              d="M10.5 4.5 3 12l7.5 7.5M3.5 12H20"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          {{ t('error.goBack') }}
        </button>
      </div>
    </div>

    <!-- 底部装饰线：与顶栏 wing 同语言 -->
    <div class="error-page__wing" aria-hidden="true"><span></span><span></span><span></span></div>
  </section>
</template>

<style scoped lang="scss">
/* 占满 app-main 内容区（顶栏之下），内容垂直居中 */
.error-page {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100%;
  padding: 2rem 1.5rem;
  overflow: hidden;
  background: var(--bg-1);
  color: var(--text);
}

/* ---------- 背景层 ---------- */
.error-page__bg {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.error-page__grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(color-mix(in srgb, var(--cyan) 5%, transparent) 1px, transparent 1px),
    linear-gradient(90deg, color-mix(in srgb, var(--cyan) 5%, transparent) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: radial-gradient(ellipse at 50% 45%, #000 0%, transparent 72%);
}
.error-page__glow {
  position: absolute;
  left: 50%;
  top: 42%;
  width: 620px;
  height: 460px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: radial-gradient(
    circle,
    color-mix(in srgb, var(--cyan) 14%, transparent) 0%,
    transparent 68%
  );
  filter: blur(80px);
}

/* ---------- 主体 ---------- */
.error-page__body {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.error-page__icon {
  width: 5.5rem;
  height: 5.5rem;
  margin-bottom: 0.5rem;
  color: var(--cyan);
  opacity: 0.9;
  filter: drop-shadow(0 0 12px color-mix(in srgb, var(--cyan) 40%, transparent));
}
.error-page__code {
  font-family: var(--font-num);
  font-size: clamp(6rem, 15vw, 10rem);
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: 0.06em;
  background: linear-gradient(
    180deg,
    var(--cyan) 0%,
    color-mix(in srgb, var(--cyan) 6%, transparent) 92%
  );
  background-clip: text;
  -webkit-background-clip: text;
  color: transparent;
  filter: drop-shadow(0 0 18px color-mix(in srgb, var(--cyan) 28%, transparent));
}
.error-page__title {
  margin: 0.6rem 0 0;
  font-size: 1.5rem;
  font-weight: 600;
  letter-spacing: 0.12em;
  color: var(--text);
}
.error-page__sub {
  margin: 0.5rem 0 0;
  font-family: var(--font-num);
  font-size: 0.8rem;
  letter-spacing: 0.3em;
  color: var(--cyan);
  opacity: 0.75;
}
.error-page__desc {
  max-width: 30rem;
  margin: 1rem 0 0;
  font-size: 0.9rem;
  line-height: 1.8;
  color: var(--muted);
}
.error-page__actions {
  display: flex;
  gap: 0.9rem;
  margin-top: 1.8rem;
}

/* ---------- 底部装饰 ---------- */
.error-page__wing {
  display: flex;
  gap: 5px;
  margin-top: 2.2rem;
}
.error-page__wing span {
  display: block;
  height: 3px;
  background: var(--cyan);
  opacity: 0.55;
}
.error-page__wing span:nth-child(1) {
  width: 26px;
}
.error-page__wing span:nth-child(2) {
  width: 12px;
  opacity: 0.3;
}
.error-page__wing span:nth-child(3) {
  width: 5px;
  opacity: 0.18;
}
</style>
