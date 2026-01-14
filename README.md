# x-wallpaper

简单的 Electron 桌面壁纸应用：每天一张壁纸，来源为 Unsplash（使用 source.unsplash.com 作为默认源），支持按关键词偏好筛选，保留近一周历史。


快速开始

1. 安装依赖：

```bash
cd /home/galileo/workspace/x-wallpaper
npm install
```

2. 开发运行：

```bash
npm start
```

在 Windows 11 上打包与发布 (electron-builder)

1) 安装打包工具（在项目根目录）：

```bash
npm install --save-dev electron-builder
```

2) 使用 `npx` 或添加脚本到 `package.json`：

```json
"scripts": {
	"start": "electron .",
	"dist": "electron-builder --win --x64"
}
```

3) 在 `package.json` 中添加最小 `build` 配置（示例）：

```json
"build": {
	"appId": "com.example.xwallpaper",
	"productName": "x-wallpaper",
	"files": ["**/*"],
	"win": {
		"target": ["nsis"]
	}
}
```

4) 生成安装包（建议在 Windows 上执行，或使用 CI）：

```bash
npm run dist
# 或
npx electron-builder --win --x64
```

注意与建议

- 在 Win11 上构建时推荐在 Windows 环境或使用官方的 Windows 构建 runner（例如 GitHub Actions 的 windows-latest），以避免签名/依赖问题。
- 在 Win11 上构建时推荐在 Windows 环境或使用官方的 Windows 构建 runner（例如 GitHub Actions 的 windows-latest），以避免签名/依赖问题。
- 如果需要在 CI 中对生成的安装包进行代码签名，请在仓库 Secrets 中配置：
	- `WIN_CSC_BASE64`：PFX 文件的 base64 编码内容（在 Actions 中会解码到临时文件并作为 `CSC_LINK` 使用）。
	- `WIN_CSC_PASSWORD`：PFX 的密码，Actions 中将被传递到 `CSC_KEY_PASSWORD`。
	- `GITHUB_TOKEN`：用于 electron-builder 将构建产物发布到 GitHub Releases（Actions 自动提供 `GITHUB_TOKEN`，无需额外设置）。

示例（在 GitHub 上添加 Secrets 后，workflow 会自动使用这些变量进行签名并发布）：

```yml
env:
	GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
	CSC_LINK: ${{ env.PFX_PATH }}
	CSC_KEY_PASSWORD: ${{ secrets.WIN_CSC_PASSWORD }}
```

- 本项目对 Win 的稳定性做了额外配置：已在 `main.js` 中禁用硬件加速并追加若干 Chromium 启动开关（`--disable-gpu`, `--no-sandbox` 等），并通过 PowerShell 调用 `SystemParametersInfo` 以更可靠地设置壁纸。
- 如果安装包在目标机器上行为异常，尝试手动运行：

```bash
"C:\\Program Files\\x-wallpaper\\x-wallpaper.exe"
```

- 常见故障排查：
	- 如果应用窗口无响应或黑屏，尝试在快捷方式目标后加上 `--disable-gpu`；
	- 若壁纸设置失败，确认当前用户权限以及图片路径为本地文件（远程 URL 会先下载到临时文件再设为壁纸）；
	- 如需开机自启，可在 Windows 上使用注册表或任务计划程序添加开机启动项（或者在后续迭代里加入托盘 + 开机自启支持）。

离线或回退图片

- 应用内置 `assets/fallback/` 作为最后回退，若远端源不可用将使用本地图片以保证始终有壁纸可用。你可以替换该目录下的示例 SVG 为你自己的图片。

后续建议

- 集成 Unsplash 官方 API（可显示作者与来源并提高稳定性）；
- 添加系统托盘、开机自启与静默后台更新；
- 打包 CI：我可以帮你添加 GitHub Actions 的 `electron-builder` 流水线。

