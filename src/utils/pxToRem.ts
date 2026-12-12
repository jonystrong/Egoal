const BaseFontSize = 20 // 基础字体大小

function pxToRem() {
  const RootFontSize = document.body.clientWidth / BaseFontSize
  document.documentElement.style.fontSize = RootFontSize + '%'
}

export default pxToRem
