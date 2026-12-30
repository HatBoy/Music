# 唱谱台 · 云端全自动打包指南（Android APK + AAB / iOS & iPadOS IPA + TestFlight）

本项目已完整内置 **Capacitor 9 原生壳 + 自研 Android (Java) / iOS (Swift) 音视频底层插件（`com.changputai.app`）** 以及两条 GitHub Actions 云端自动构建流水线，完整打包最新版的**翻开总谱 + 录音红点图标**、**浅/深色及跟随系统主题**与**全端精简单行谱台布局**。无需本地安装 Android Studio 或购买 Mac/Xcode。

---

## 第一步：把最新代码同步到你的 GitHub 仓库

1. 在 AI Studio 顶部点击 GitHub 同步图标，将本项目推送至你的 GitHub 仓库（建议设为 **Private 私有仓库**）。
2. 推送完成后，在 GitHub 仓库顶部打开 **Actions** 标签页，即可看到两条云端流水线：
   - **Build Android APK & AAB (唱谱台)**
   - **Build iOS & iPadOS IPA & TestFlight (唱谱台)**

---

## 第二步：一键云端同时生成安卓 APK 与 AAB（支持零凭据测试 & 正式上架签名）

1. 打开 GitHub 仓库 → **Actions** → 左侧选择 **Build Android APK & AAB (唱谱台)**。
2. 点击右侧 **Run workflow** → 填入版本号（默认 `1.1.0`）→ 点击绿色按钮开始云端编译。
3. 等待约 5–7 分钟构建变绿后，点进该次运行记录，在底部 **Artifacts** 区域同时获取两份产物：
   - **`changputai-android-apk`**：解压即可直接发微信或安装到安卓手机/平板的 `.apk` 文件。
   - **`changputai-android-aab`**：用于提交 Google Play 或主流应用商店上架的 `.aab`（Android App Bundle）文件。

### 可选：开启安卓正式签名（上架商店前配置）
在 GitHub 仓库 `Settings → Secrets and variables → Actions` 中补充以下 4 个 Secret 后，流水线会自动切换为正式签名的 **Release APK + Release AAB**：
- `ANDROID_KEYSTORE_BASE64`（`.jks` / `.keystore` 签名文件的 Base64 编码）
- `ANDROID_KEYSTORE_PASSWORD`（签名库密码）
- `ANDROID_KEY_ALIAS`（密钥别名）
- `ANDROID_KEY_PASSWORD`（密钥密码）

---

## 第三步：一键云端构建 iPhone + iPad 通用 IPA（支持零凭据体验 & TestFlight 正式分发）

苹果端支持**两种模式自动切换**：

### 模式 A：零凭据直接出包（无需配置 Secrets、无需付费苹果开发者账号）
直接打开 GitHub → **Actions** → 选择 **Build iOS & iPadOS IPA & TestFlight (唱谱台)** → 点击 **Run workflow**。云端 `macos-15` 会自动编译出完整的 iPhone + iPad 通用未签名安装包 **`changputai-ios-ipados-ipa`**（含全部原生 AVFoundation 插件），下载后在 Windows / Mac 上使用 **Sideloadly / AltStore / 爱思助手** 配合普通免费 Apple ID 即可安装到真机。

### 模式 B：配置 7 个 Secrets 开启正式签名并自动上传 TestFlight
如需通过苹果官方 **TestFlight** 向合唱团成员免工具一键分发，在 GitHub 仓库 `Settings → Secrets and variables → Actions` 配置以下 7 个 Secret 后重新运行即可自动切换：

| Secret 名称 | 来源与填写说明 |
| :--- | :--- |
| `APPLE_TEAM_ID` | Apple Developer 后台 Membership 中的 10 位团队 ID（如 `A1B2C3D4E5`） |
| `APPLE_CERT_BASE64` | 苹果 Apple Distribution 证书导出的 `.p12` 文件的 Base64 编码 |
| `APPLE_CERT_PASSWORD` | 导出 `.p12` 证书时设置的密码 |
| `APPLE_PROVISION_PROFILE_BASE64` | 为 `com.changputai.app` 生成的 App Store Distribution 描述文件（`.mobileprovision`）的 Base64 编码 |
| `ASC_API_KEY_ID` | App Store Connect → 用户和访问 → 集成 → App Store Connect API 密钥 ID |
| `ASC_API_ISSUER_ID` | 同页面顶部的 Issuer ID（UUID 格式） |
| `ASC_API_KEY_BASE64` | 下载的 `AuthKey_xxxx.p8` 私钥文件的 Base64 编码 |

> **Windows 快捷转 Base64 命令**（在 PowerShell 中运行即可直接复制到剪贴板）：
> ```powershell
> [Convert]::ToBase64String([IO.File]::ReadAllBytes("文件路径")) | Set-Clipboard
> ```

### 获取产物与分发

1. 打开 GitHub → **Actions** → 选择 **Build iOS & iPadOS IPA & TestFlight (唱谱台)** → 点击 **Run workflow**。
2. 构建完成后，始终可在页面底部 **Artifacts** 下载 **`changputai-ios-ipados-ipa`**；若已配置苹果 Secrets，还将自动上传至你的 **App Store Connect → TestFlight**。
