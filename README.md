# Antigravity Account Switcher

极简的 Antigravity 桌面客户端 **多账号切换与剩余额度查看** 插件，基于 [antigravity-context-viewer](https://github.com/elviscjn-cjn/antigravity-context-viewer)（MIT）大幅精简重构。

保持 Antigravity 原生外观与行为，只在 **左下角账号区** 挂载一个轻量入口，不碰顶栏、不改菜单栏、不拦截窗口关闭、不劫持页面网络请求。

## 保留的功能

- **多账号切换**：Google OAuth 登录添加、导入当前已登录客户端账号、导入 `~/.antigravity_tools/accounts.json`（存在时自动显示）、移除账号（二次确认）。
- **安全切号与自动回滚**：同步写入系统凭据（Windows Credential Manager / macOS Keychain）、`state.vscdb` 与 `~/.gemini`，重启后台 `language_server` 并通过 `GetUserStatus` 校验生效；失败或超时自动回滚原凭据。
- **各账号剩余额度查看**：卡片内展示 `Hydrogen`、`Claude / 3P`、`Argon`、`Carbon`（有权限时）的 `5h` / `7d` 剩余比例与重置倒计时，支持单账号或全部刷新。
- **客户端简体中文汉化（默认关闭）**：纯界面翻译，不修改左上角 `Antigravity` 品牌名，不劫持 `document.title`。
- **免 TUN 本地代理（默认关闭）**：支持 HTTP / SOCKS5 代理配置与连通性测试（通过 `modules.json` 控制开关）。

## 已彻底砍掉的部分

- 顶栏全部 6 组注入按钮、悬停气泡、3 个大面板及全局 CSS（`#ag-topbar-host-fix` / `#ag-wco-spacer`）
- 强制隐藏 Windows 菜单栏（`autoHideMenuBar` / `setMenuBarVisibility(false)`）与 `setTitleBarOverlay` 改写
- 窗口关闭拦截（托盘常驻劫持）与 `storageManager` 全局补丁
- 上下文监控、生成速度统计、历史 Token 账本、52 周热力图、API 费用估算与 Python 附件扫描
- 低额度自动切号、ELV-57 配额对照表、ELV-52 Prompt Cache 保活实验
- 上下文解锁 / 提示词增强 / 中文标题等所有二进制修补代码（`unlock/`）
- CLI 启动器、独立 CLI 监视器及未签名 `.exe` 辅助程序（`cli-window-helper.exe`）
- 主世界装饰器与 `fetch` / `XMLHttpRequest` / `history` 猴补丁拦截、500ms 高频轮询、联网自动更新

## 兼容性

- **零外部依赖**：仅使用 Node.js >= 22.4 内置模块与自带 ASAR 引擎，无需 `npm install`。
- **无缝覆盖升级**：沿用 `%LOCALAPPDATA%\AntigravityContextMeter` 状态目录，直接继承已保存的 `accounts_v1.json` 账号列表、`modules.json` 汉化/代理配置与原版 `app.asar` 备份；安装时会自动原位清洗旧版 `0.8.x` 的所有注入与残留文件。

## 快速开始

### Windows 一键脚本

- **安装 / 覆盖升级**：先彻底退出 Antigravity（含系统托盘），再双击 `install.bat`
- **卸载 / 无损还原**：先彻底退出 Antigravity，再双击 `uninstall.bat`

### 命令行 (CLI)

```bash
# 环境预检
node cli.js check

# 持久化安装（支持自定义路径 --path "<path-to-app.asar>"）
node cli.js install

# 查看磁盘与运行中窗口状态
node cli.js status

# 仅对开启 CDP 的运行中窗口免改盘热挂载
node cli.js live

# 一键无损还原原版 app.asar（或追加 --in-place 原位剥离）
node cli.js restore

# 在终端查看已保存账号与缓存额度
node cli.js accounts

# 管理可选汉化与免 TUN 代理（修改后需重启客户端生效）
node cli.js modules
node cli.js chinese:enable
node cli.js chinese:disable
node cli.js proxy:set http://127.0.0.1:7897
node cli.js proxy:enable
node cli.js proxy:disable
node cli.js proxy:test
```

## 开发与测试

```bash
# 重新打包渲染层（src/renderer/* -> meter-renderer.js）
npm run build:renderer

# 运行自动化测试（自动先构建渲染层，全部在临时目录隔离执行）
npm test
```

## 开源致谢与许可

本项目遵循 **MIT License**（见 [LICENSE](LICENSE)）：

- 精简自 [elviscjn-cjn/antigravity-context-viewer](https://github.com/elviscjn-cjn/antigravity-context-viewer)（MIT License）。
- Google OAuth2 回环授权与 CloudCode 额度接口参考自 [jlcodes99/vscode-antigravity-cockpit](https://github.com/jlcodes99/vscode-antigravity-cockpit)（MIT License）。
