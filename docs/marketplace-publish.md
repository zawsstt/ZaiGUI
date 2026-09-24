# ZaiGUI · JetBrains Marketplace 上架指南

> 目标：让用户在 PyCharm/IDEA 的插件市场直接搜索 "ZaiGUI" 安装。
> 前置状态（已完成）：仓库 github.com/zawsstt/ZaiGUI、tag v0.4.0、Release 附 `ZaiGUI-0.4.0.zip`、插件独立身份 `com.zaigui.ideaplugin`。
> ⚠️ 原插件（pluginId 33622）属于原作者 csuftt；ZaiGUI 是**新插件条目**，首次上架必须走网页手动上传，不能复用原 pluginId。

## 一、一次性准备（约 10 分钟 + 审核等待）

1. **JetBrains 账号**：https://account.jetbrains.org 注册/登录（用 zawsstt 常用邮箱）。
2. **首次上传（获取新 pluginId）**：
   - 打开 https://plugins.jetbrains.com/author/me → Upload plugin
   - 上传 `ZaiGUI-0.4.0.zip`（可先用未签名包占位，见下）
   - 提交后进入人工审核（通常 1~3 个工作日），通过即获得 ZaiGUI 自己的 pluginId 与市场页。
3. **申请签名证书链**（审核通过后、正式发版前）：
   - 市场个人页 → Signature – request a certificate chain，下载 `chain.crt` + 私钥
   - 放到 `~/.zcode/plugin-signing/chain.crt` 与 `private.pem`（沿用本仓库 AGENTS.md 的签名流程约定）

## 二、正式签名发版（每次发版）

```bash
./gradlew --stop            # daemon 缓存旧环境变量，先停
export CERTIFICATE_CHAIN="$(cat ~/.zcode/plugin-signing/chain.crt)"
export PRIVATE_KEY="$(cat ~/.zcode/plugin-signing/private.pem)"
export PRIVATE_KEY_PASSWORD=""
./build.sh
./gradlew :intellij-plugin:signPlugin --rerun-tasks
# 验签（zip extra field 机制，无输出 exit 0 即通过）：
java -cp intellij-plugin/build/tools/marketplace-zip-signer-cli.jar \
  org.jetbrains.zip.signer.ZipSigningTool verify \
  -in intellij-plugin/build/distributions/ZaiGUI-<版本>-signed.zip \
  -cert ~/.zcode/plugin-signing/chain.crt
```

## 三、后续版本更新（拿到 pluginId 与 Upload Token 后）

```bash
# 市场个人页 → Upload token 生成后：
export PUBLISH_TOKEN="<你的 upload token>"
./gradlew :intellij-plugin:publishPlugin \
  -Dorg.gradle.jvmargs="-Xmx900m -XX:MaxMetaspaceSize=384m" \
  -Dkotlin.daemon.jvm.options=-Xmx700m
```

（首次网页上传后，也可继续网页拖 zip 更新；CLI 与网页二选一。）

## 四、上架质量清单（审核常见驳回点自查）

- [ ] plugin.xml：`<id>com.zaigui.ideaplugin`（唯一）、name/description/vendor 完整，change-notes 来自 CHANGELOG 最新块
- [ ] README 截图与功能描述与实际一致（0.4.0 已含官方能力融合段）
- [ ] 与原插件（ZC GUI）可并存但建议用户只启用一个——README 已注明
- [ ] 依赖声明：本机需 ZCode CLI（README 安装节已注明），插件本身无外部 runtime 依赖
- [ ] sinceBuild 241 / untilBuild 261.* 与官方 SDK 匹配（未改动）

## 五、应急通道

审核期间或网络受限时，用户可始终从 GitHub Release 手动安装：
https://github.com/zawsstt/ZaiGUI/releases —— Settings → Plugins → ⚙ → Install Plugin from Disk。
