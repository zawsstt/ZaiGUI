// 空配置占位：截断 Vite 对上级目录 postcss 配置的搜索。
// 本项目 CSS 由 @tailwindcss/vite 插件处理（tokens.css），不需要 PostCSS 插件链；
// 不放此文件时 Vite 会一路找到 foxland 根目录的 postcss.config.js（tailwindcss v3 +
// autoprefixer），v3 的 PostCSS 语义与 v4 的 CSS-first 语法冲突直接构建失败。
export default {
  plugins: {},
}
