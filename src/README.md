# 慧学开发指南

此目录是 React、TypeScript 和 Vite 工程的根目录。以下命令从仓库根目录开始执行，使用 Node.js 22.13 或更高版本和 pnpm 11。

~~~sh
cd src
pnpm install --frozen-lockfile
pnpm dev
~~~

打开 http://localhost:5173/，可切换自适应、竖屏和横屏。直接进入应用可访问 http://localhost:5173/?preview=1 。

## 源码与验证

- `src/components/` 提供首页、数学工作区、公式编辑和交互控件。
- `src/physics/mechanics/` 包含实验场景、接触求解、场与受力分析。
- `src/physics/electricity/` 包含电路编辑、拓扑求解和示波器。
- `pnpm test` 运行 Vitest 测试。部分浏览器检查另需安装 Playwright 和 Microsoft Edge，并启动开发服务。可用 `MATHSPACE_PLAYWRIGHT_MODULE` 指定 Playwright 路径。
- `pnpm build` 完成类型检查并生成 `dist/`。用 `pnpm preview` 在本机预览生产版本。
- `node scripts/build-pages.mjs` 生成 `artifacts/Study-App/docs/`。将其中的文件包括 `.nojekyll` 同步到仓库根目录的 `docs/` 后发布，站点路径为 `/Study-App/`。

## 移动端

两个移动端都使用上述 `dist/` 资源，需先执行 `pnpm build`。

### Android

在 Windows 安装 Python 3、JDK 17 和 Android SDK，设置 `JAVA_HOME`。将 Android 35 的 android.jar 放在 `.android-tools/platform/android-35-ext15/` 下，Build Tools 35 的内容放在 `.android-tools/build-tools/android-15/` 下。用个人签名材料配置环境变量 `ANDROID_KEYSTORE`（密钥库绝对路径）、`ANDROID_KEY_ALIAS`、`ANDROID_STORE_PASSWORD` 和 `ANDROID_KEY_PASSWORD`。执行 `python -X utf8 android-ui/build-apk.py`。输出位于 `artifacts/`。请将私钥与密码保存在仓库外。

### iPhone

`ios-ui/` 是实验性的 ARM64 WebKit 容器及未签名包构建脚本。Windows 环境需 Python 3 和含 clang、llvm-nm、ld64.lld 的 LLVM 19。执行 `python -X utf8 ios-ui/build.py`。目标系统为 iOS 16.4 及以上。安装前需要使用自己的 Apple 签名和描述文件，当前版本仅经过静态包结构验证。
