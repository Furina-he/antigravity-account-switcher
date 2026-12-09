# Antigravity Account Switcher

面向 Antigravity 桌面客户端的轻量级多账号切换与剩余额度查看插件（基于 MIT 许可的 `antigravity-context-viewer` v0.9.9 精简重构，渲染包体积由 `7.19 MB` 降至 `~593 KB`）。

## 保留的核心体验

仅保留两处原版 v0.9.9 的 Shadow DOM UI 入口，其余界面保持 Antigravity 100% 原生：

1. **左下角账号胶囊**（`#ag-sidebar-account-host`）
   - 原汁原味保留头像、状态点、套餐徽标、**5H / 7D 双弧圆形配额环**（悬停提示与点击详情卡）、弹簧毛玻璃上拉菜单、磁吸滑动高亮胶囊、勾号描边动效与侧栏折叠紧凑模式。
   - 自动收敛左下角原生设置按钮并在卸载/销毁时完整恢复；剔除已移除的「个人用量主页」入口。
2. **原生设置页 →「账号与额度」同级独立栏**（`#ag-cm-host-settings-accounts-nav` / `#ag-cm-host-accounts-page`）
   - 仅注入**「账号与额度」**这一个标签页，自动对齐宿主设置左栏原生字体、字重与配色；剔除其余 3 个额外设置页（`Context Meter`、`压缩进度`、`输入框流光`）。
   - 支持页首当前账号身份卡、搜索、套餐筛选胶囊、隐藏邮箱、列表/卡片视图切换、分页、**2 列紧凑 5H/7D 多池配额条**（含 `Gemini 4 Neon / Hydrogen / Flash`、`Claude / 3P`、`Argon`、`Carbon` 与退零再充能刷新动效）、单账号/全部刷新（可取消）、智能切高余量、真实平滑切号浮层、OAuth 登录添加（含直连 Google 接口风险二次确认开关，默认关闭）、导入当前账号、导入 `~/.antigravity_tools/accounts.json`、停用核验与二次确认移除。
   - 页尾提供**默认折叠**的「插件更新、汉化、代理与卸载」面板，集中管理维护与可选模块：
     - **一键更新与一键卸载**（`meter-maintenance.js`）：支持自动检测本地源码变动或走代理从 GitHub 拉取最新版，后台独立 Node 进程等待客户端释放 `app.asar` 锁后自动安装/无损还原并重新拉起 Antigravity（不主动后台静默联网检查，卸载保留本地账号数据）。
     - **桌面端更新后自动恢复**（`meter-guard.js`，安装时自动开启、可随时关闭、零常驻内存）：结合 `will-quit` 退出后短时守望（立即捕捉官方更新器覆盖 `app.asar`）与系统轻量定时任务兜底（Windows 计划任务静默无黑框 / macOS LaunchAgent，每 10 分钟检查一次，补丁完好时 ~15ms 退出）；检测到覆盖将在客户端释放文件锁后自动无损重装（绝不强杀客户端），卸载插件时自动注销。
     - **客户端简体中文汉化**（`i18n/zh-CN.json` 6,358 条精确词条，`i18n/i18n-runtime.js` 纯文案翻译，不改写 `Antigravity` 品牌名，不劫持 `document.title`）。
     - **免 TUN 本地代理**（HTTP / SOCKS5 代理注入与连通性测试，受 `modules.json` 门控）。

## 已彻底剔除的内容

- 顶栏所有按钮簇、浮层与 `#ag-topbar-host-fix` / `#ag-wco-spacer` / `setTitleBarOverlay`
- 原生设置页多余的 3 个自定义标签（`Context Meter`、`压缩进度`、`输入框流光`）
- 强制隐藏 Windows 菜单栏（`autoHideMenuBar` / `setMenuBarVisibility(false)`）
- 拦截窗口关闭转系统托盘（`win.on('close')`）
- 自动切号规则引擎、Prompt Cache 保活、每轮额度统计、本机消耗对照表、Token 历史账本、52 周热力图、费用估算、个人用量主页
- 上下文解锁与二进制补丁（`meter-context-unlock.js`、`meter-enhance.js`、`unlock/`）
- CLI 启动/监控、自动守卫、压缩续写、下一句预测、在线自动更新与未签名 `cli-window-helper.exe`
- 所有主世界运行时劫持（`__JETSKI_LS_CLIENT_DECORATOR__`、`fetch` / `XMLHttpRequest` / `history` 补丁、500ms 高频轮询）

## 目录与数据兼容

完全复用 `%LOCALAPPDATA%\AntigravityContextMeter`（macOS/Linux 为对应状态目录）下的既有数据，不会破坏已保存账号与备份：

- `accounts_v1.json` / `avatars/`
- `modules.json`
- `installation.json` / `backups/`

## 安装与使用

需要 Node.js `>= 22.4.0`，零第三方 npm 依赖。安装前请**先完全退出 Antigravity 客户端**（含系统托盘）。

- **Windows 一键脚本**：双击 `install.bat` 安装/升级，双击 `uninstall.bat` 还原。
- **命令行**：

```sh
node cli.js check
node cli.js install
node cli.js status
```

其他常用命令：

```sh
node cli.js update                       # 从 GitHub 拉取最新版并重新安装（加 --local 使用本地源码）
node cli.js live                         # 向开启 CDP 的运行中窗口热注入（不改动 app.asar）
node cli.js restore                      # 从备份精确还原 app.asar
node cli.js restore --in-place           # 原位精准剥离补丁（同时清理 0.8.x / 0.9.x 遗留文件）
node cli.js accounts                     # 查看已登记账号概览
node cli.js modules                      # 查看汉化与代理模块状态
node cli.js chinese:enable               # 开启简体中文汉化（重启生效）
node cli.js chinese:disable              # 关闭汉化
node cli.js proxy:set http://127.0.0.1:7890
node cli.js proxy:enable
node cli.js proxy:test
node cli.js proxy:disable
node cli.js guard:enable                 # 开启桌面端更新后自动恢复（每 10 分钟静默检测，零常驻内存）
node cli.js guard:status                 # 查看自动恢复守护状态
node cli.js guard:check                  # 立即执行一次补丁完整性检查与按需恢复
node cli.js guard:disable                # 关闭自动恢复并注销系统定时任务
```

自定义 `app.asar` 路径可通过 `--path "<path-to-app.asar>"` 指定。

## 开发与测试

```sh
npm run build:renderer   # 从 src/renderer/*.js 构建 meter-renderer.js
npm test                 # 运行隔离临时目录单元测试（自动触发 build:renderer）
```

## 开源许可

MIT License — 详见 [LICENSE](./LICENSE)。上游基础代码源自 `antigravity-context-viewer`（MIT）。
