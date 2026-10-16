# ZaiGUI 品牌图标

当前正式图标：`zaigui-z-3d.svg`——黑圆角方底 + **3D 立体白 Z**（三块分离笔画，每块白色顶面 + 深灰厚度侧面 + 斜向光源渐变）。

## 设计概念

| 元素 | 含义 | 实现细节 |
|---|---|---|
| 黑圆角方底 | 应用底板 | `#1b1b1a`，rx=15（100×100 坐标系） |
| 3D 立体 Z | 品牌标识 | 三块分离笔画（上横梁 / 中间粗斜笔 / 下横梁），斜率 -0.72（沿袭品牌 30/42≈0.714） |
| 立体感 | 厚度与光 | 每块 = 白色顶面渐变（左上亮 → 右下略暗）+ 深灰厚度侧面（上浅 `#8A8A8A` → 下深 `#3A3A3A`），厚度朝左下挤出 |

## 文件清单

| 文件 | 用途 |
|---|---|
| `zaigui-z-3d.svg` | **正式图标源文件** |
| `gen-logo-png.cjs` | PNG 生成脚本（Edge headless 透明渲染；产出 `zaigui-logo.png` 240px + `zaigui-logo-640.png`） |
| `zaigui-logo.png` | README 头部品牌图（240px） |
| `zaigui-logo-640.png` | Marketplace 上传图（640px） |
| `zcgui-window-soft.svg` | 旧版像素斜杠图标（已弃用，保留备查） |
| `Zai.svg` | 旧版 Z.ai 官方标识存档（已弃用，保留备查） |
| `gen-png.js` | 旧版 PNG 生成脚本（路径指向历史机器，保留备查） |

## 接入（已完成）

`zaigui-z-3d.svg` 已覆盖以下全部位置：

- `intellij-plugin/src/main/resources/icons/zcgui.svg` —— ToolWindow / 菜单图标（代码引用 `ZCodeIcons.ZcGui`）
- `intellij-plugin/src/main/resources/META-INF/pluginIcon.svg` —— 插件 Logo（亮色主题）
- `intellij-plugin/src/main/resources/META-INF/pluginIcon_dark.svg` —— 插件 Logo（深色主题）
- `webview/src/components/ZaiLogo.tsx` —— 内联矢量组件（欢迎页水印 + 模型图标 fallback，含 brand/none 双形态）
- `logo/zaigui-logo.png` —— README 中英双语头部品牌图

换图标：改 `zaigui-z-3d.svg` 后覆盖以上文件、同步 `ZaiLogo.tsx` 的多边形坐标，重新构建；Marketplace 图用 `node gen-logo-png.cjs` 重生成。

## 小尺寸说明

16px 下渐变与厚度细节自然消失，剩余"黑圆角块 + 白色 Z"剪影可辨；32~48px 厚度侧面渐现；128px+ 完整立体层次呈现。

## 几何参数

- 上梁顶面：`17,24 62,24 54.5,33.5 17,33.5`（右端斜切）
- 斜笔顶面：`62,24 86,24 54,66 30,66`（斜率 -0.72）
- 下梁顶面：`54,66 88,66 88,75.5 20,75.5`（左右加长，视觉平衡上梁）
- 厚度挤出：每块侧面 = 对应边下移/右移（上梁顶点 `54.5,33.5 → 56.7,36.9`，dx≈2.2 dy≈3.4）
- 下梁跨度：x 20..88（全画布 17..86 中最宽的一笔，压住整体重心）
