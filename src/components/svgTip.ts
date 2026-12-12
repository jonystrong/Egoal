/**
 * SVG 文本悬浮提示的共享状态
 *
 * el-tooltip 在 SVG 树内不可用：其 Teleport 出的 HTML div 会继承 SVG 命名空间，
 * 失去块布局（0×0）。因此 FitSvgText 只在 mouseenter 时把「完整文案 + 锚点位置」
 * 写入这里的单例状态，由挂在普通 HTML 树里的 <SvgTipHost> 统一渲染浮层。
 */
import { reactive } from 'vue'

export const svgTip = reactive({
  /** 完整文案 */
  text: '',
  /** 锚点（SVG 文本包围盒）水平中心，视口坐标 */
  x: 0,
  /** 锚点包围盒顶边，视口坐标 */
  y: 0,
  show: false,
})

export function showSvgTip(text: string, anchor: Element) {
  const r = anchor.getBoundingClientRect()
  svgTip.text = text
  svgTip.x = r.left + r.width / 2
  svgTip.y = r.top
  svgTip.show = true
}

export function hideSvgTip() {
  svgTip.show = false
}
