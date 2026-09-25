// 空配置占位：截断 Vite 对上级目录 postcss 配置的搜索。
// 本项目 CSS 由 @tailwindcss/vite 插件处理（tokens.css），不需要 PostCSS 插件链；
// 不放此文件时 Vite 会一路找到 foxland 根目录的 postcss.config.js（tailwindcss v3 +
// autoprefixer），v3 的 PostCSS 语义与 v4 的 CSS-first 语法冲突直接构建失败。
// 注意：webview 非 type:module，必须用 .cjs（或 CJS 导出）——ESM 导出会加载失败
// 而静默回退到上级配置，dev 模式即复现（2026-09-26 真机反馈排查定案）。
module.exports = { plugins: {} }
