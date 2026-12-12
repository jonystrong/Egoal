<script setup lang="ts">
/**
 * 点位编辑弹窗（task_type 12 / 13 的点表「操作 → 编辑」入口）
 *
 * - 父组件控制显隐（v-model），打开时传入被编辑点位的预填数据 initial
 * - 表单字段：品牌 brand / 设备号 dev_no / 型号 mode / 地址 address（只读），
 *   功能码 function_code（下拉 04 / 06 / 10）与写入值 val（整型输入）
 * - 提交调用 api/deviceSetting 的 editPoint（POST，接口地址待后端提供）；
 *   失败时 request 封装已统一弹错提示，弹窗保持打开可修改后重试
 */
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FormInstance, FormItemRule, FormRules } from 'element-plus'

import { editPoint, type PointEditParams } from '@/api/deviceSetting'

const props = defineProps<{
  /** 弹窗可见性（v-model） */
  modelValue: boolean
  /** 打开时的表单预填数据（来自被编辑点位，null 时不预填） */
  initial: PointEditParams | null
}>()

const emit = defineEmits<{
  /** 显隐变化 */
  'update:modelValue': [value: boolean]
  /** 提交成功后通知父组件（可用于刷新列表） */
  submitted: []
}>()

const { t } = useI18n()

/** 弹窗显隐双向绑定 */
const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})

/** 功能码下拉选项（Modbus：04 读输入寄存器 / 06 写单个寄存器 / 10 写多个寄存器） */
const FUNCTION_CODE_OPTIONS = [
  { label: '04', value: 4 },
  { label: '06', value: 6 },
  { label: '10', value: 10 },
] as const

/** 表单数据：每次打开时用 initial 预填 */
const form = reactive<PointEditParams>({
  name: '',
  brand: '',
  dev_no: 0,
  mode: '',
  address: 0,
  function_code: 6,
  val: 0,
})

/** 表单实例：提交前整体验证 / 重开弹窗时清残留校验态 */
const formRef = ref<FormInstance>()

/** 必填规则：每个字段自定义提示文案（key 见语言包 deviceSetting.rule*），触发时机 blur（输入）/ change（下拉） */
const requiredRule = (messageKey: string, trigger: 'blur' | 'change'): FormItemRule[] => [
  { required: true, message: t(`deviceSetting.${messageKey}`), trigger },
]

/** 用 computed 包装：切换语言时提示文案实时跟随更新 */
const rules = computed<FormRules>(() => ({
  name: requiredRule('ruleName', 'blur'),
  brand: requiredRule('ruleBrand', 'blur'),
  dev_no: requiredRule('ruleDevNo', 'blur'),
  mode: requiredRule('ruleMode', 'blur'),
  address: requiredRule('ruleAddress', 'blur'),
  function_code: requiredRule('ruleFuncCode', 'change'),
  val: requiredRule('ruleVal', 'blur'),
}))

watch(
  () => props.modelValue,
  async (open) => {
    if (open && props.initial) {
      Object.assign(form, props.initial)
      // 预填的功能码不在选项内（如任务配置 03 读保持寄存器）时回落到 06（写单个寄存器）
      if (!FUNCTION_CODE_OPTIONS.some((opt) => opt.value === form.function_code))
        form.function_code = 6
      // 等表单挂载后清掉上次打开遗留的校验提示
      await nextTick()
      formRef.value?.clearValidate()
    }
  },
)

/** 提交中：按钮 loading 并防止重复提交 */
const submitting = ref(false)

async function submit() {
  // 先整体验证：不通过时各字段下方显示必填提示，不发起请求
  const valid = (await formRef.value?.validate().catch(() => false)) ?? false
  if (!valid || submitting.value) return
  submitting.value = true
  try {
    // name 仅作前端标识不提交；参数由 editPoint 放到 URL 查询字符串上（body 为空）
    const payload: PointEditParams = {
      brand: form.brand,
      dev_no: form.dev_no,
      mode: form.mode,
      address: form.address,
      function_code: form.function_code,
      val: form.val,
    }
    await editPoint(payload)
    ElMessage.success(t('deviceSetting.editSaved'))
    visible.value = false
    emit('submitted')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" :title="t('deviceSetting.editPoint')" width="32rem" align-center>
    <el-form ref="formRef" :model="form" :rules="rules" label-width="6rem">
      <el-form-item :label="t('deviceSetting.colName')" prop="name">
        <el-input disabled v-model="form.name" />
      </el-form-item>
      <el-form-item :label="t('deviceSetting.fBrand')" prop="brand">
        <el-input disabled v-model="form.brand" />
      </el-form-item>
      <el-form-item :label="t('deviceSetting.fDevNo')" prop="dev_no">
        <el-input disabled v-model.number="form.dev_no" />
      </el-form-item>
      <el-form-item :label="t('deviceSetting.fModel')" prop="mode">
        <el-input disabled v-model="form.mode" />
      </el-form-item>
      <el-form-item :label="t('deviceSetting.fAddress')" prop="address">
        <el-input disabled v-model.number="form.address" />
      </el-form-item>
      <el-form-item :label="t('deviceSetting.fFuncCode')" prop="function_code">
        <el-select v-model="form.function_code">
          <el-option
            v-for="opt in FUNCTION_CODE_OPTIONS"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item :label="t('deviceSetting.fVal')" prop="val">
        <!-- precision=0 限定整型输入，step=1 配合右侧步进按钮微调 -->
        <el-input-number
          align="left"
          v-model="form.val"
          :precision="0"
          :step="1"
          controls-position="right"
          class="val-input"
        />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="visible = false">{{ t('deviceSetting.cancel') }}</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">
        {{ t('deviceSetting.submit') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
/* 弹窗外观：跟随页面深色金属面板风格（Element Plus 全局皮肤之外的面板细节）。
   默认 DOM 就渲染在组件原位（未 append-to-body），scoped :deep 可直接命中 */
:deep(.el-dialog) {
  overflow: hidden;
  background: var(--ui-steel);
  border: 1px solid var(--ui-line-strong);
  border-top: 2px solid var(--ui-accent);
  border-radius: 3px;
  box-shadow: 0 0.6rem 2.4rem rgb(0 0 0 / 45%);
}

/* 标题区：展示字体 + 字距，与页面页头同一套语言 */
:deep(.el-dialog__header) {
  padding: 1rem 1.4rem;
  margin-right: 0;
  border-bottom: 1px dashed var(--ui-line);
}

:deep(.el-dialog__title) {
  font-family: var(--ui-font-disp);
  font-size: 1.05rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--ui-text);
}

:deep(.el-dialog__headerbtn) {
  top: 1.1rem;

  .el-dialog__close {
    color: var(--ui-text-3);
    transition: color 0.15s ease;

    &:hover {
      color: var(--ui-accent);
    }
  }
}

/* 表单区 / 底部按钮区：统一内边距，底部与标题区用虚线呼应 */
:deep(.el-dialog__body) {
  padding: 1.4rem 1.4rem 0.4rem;
}

:deep(.el-form-item__label) {
  color: var(--ui-text-2);
}

:deep(.el-dialog__footer) {
  padding: 0.9rem 1.4rem 1.2rem;
  border-top: 1px dashed var(--ui-line);
}

/* 写入值输入框撑满表单项宽度 */
.val-input {
  width: 100%;
}
</style>
