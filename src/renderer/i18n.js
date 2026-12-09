/**
 * Antigravity Account Switcher — 面板多语言词典 (zh-CN / zh-TW / en)
 * 仅保留左下角账号胶囊、「账号与额度」设置页、切号浮层与汉化/代理开关所需词条。
 */
const PANEL_I18N = {
  "accounts.actionBusy": {
    "zh-CN": "正在处理…",
    "zh-TW": "處理中…",
    "en": "Processing…"
  },
  "accounts.actionDone": {
    "zh-CN": "操作已完成",
    "zh-TW": "操作已完成",
    "en": "Completed"
  },
  "accounts.actionFail": {
    "zh-CN": "操作失败",
    "zh-TW": "操作失敗",
    "en": "Operation failed"
  },
  "accounts.activeTag": {
    "zh-CN": "当前",
    "zh-TW": "目前",
    "en": "Active"
  },
  "accounts.addBlockedBody": {
    "zh-CN": "用 Google 登录添加账号需要开启「允许插件直接请求 Google 接口（有封号风险）」。也可以先在 Antigravity 里登录这个账号，再点「导入当前账号」，不需要开启。",
    "zh-TW": "使用 Google 登入新增帳號需要開啟「允許外掛直接請求 Google 介面（有封號風險）」。也可以先在 Antigravity 中登入這個帳號，再點「匯入目前帳號」，不需要開啟。",
    "en": "Adding an account via Google Sign-In requires enabling \"Allow plugin to call Google APIs directly (ban risk)\". You can also sign in inside Antigravity first and click \"Import Current Account\" without enabling it."
  },
  "accounts.addBlockedCancelBtn": {
    "zh-CN": "取消",
    "zh-TW": "取消",
    "en": "Cancel"
  },
  "accounts.addBlockedEnableBtn": {
    "zh-CN": "开启直接请求并登录",
    "zh-TW": "開啟直接請求並登入",
    "en": "Enable Direct API & Sign In"
  },
  "accounts.addBlockedImportBtn": {
    "zh-CN": "导入当前账号",
    "zh-TW": "匯入目前帳號",
    "en": "Import Current Account"
  },
  "accounts.addBlockedTitle": {
    "zh-CN": "需要开启直接请求，或改用导入当前账号",
    "zh-TW": "需要開啟直接請求，或改用匯入目前帳號",
    "en": "Enable direct Google API access or import current account"
  },
  "accounts.autoSwitchBackupNote": {
    "zh-CN": "备用账号的额度是上次使用时的记录，可能不准。",
    "zh-TW": "備用帳號的額度是上次使用時的記錄，可能不準。",
    "en": "Backup account quotas are from their last active session and may be outdated."
  },
  "accounts.autoSwitchEnable": {
    "zh-CN": "启用阈值自动切号，默认关闭",
    "zh-TW": "啟用閾值自動切號，預設關閉",
    "en": "Enable threshold auto-switch, off by default"
  },
  "accounts.backupAssumedReset": {
    "zh-CN": "≈ 已重置",
    "zh-TW": "≈ 已重設",
    "en": "≈ Reset"
  },
  "accounts.backupLastRecordTag": {
    "zh-CN": "{age} · 切换到该账号后更新",
    "zh-TW": "{age} · 切換至該帳號後更新",
    "en": "{age} · Updates when switched"
  },
  "accounts.backupRefreshNeedDirect": {
    "zh-CN": "需要开启「允许插件直接请求 Google 接口（有封号风险）」，或者切换到该账号",
    "zh-TW": "需要開啟「允許外掛直接請求 Google 介面（有封號風險）」，或切換至該帳號",
    "en": "Enable \"Allow plugin to call Google APIs directly (ban risk)\" or switch to this account"
  },
  "accounts.blockedReason.account_mismatch": {
    "zh-CN": "最新额度快照所属账号与当前活跃账号不一致，已跳过自动切号",
    "zh-TW": "最新額度快照所屬帳號與目前使用中帳號不一致，已略過自動切號",
    "en": "Quota snapshot account mismatches active account; auto-switch skipped"
  },
  "accounts.blockedReason.all_candidates_exhausted": {
    "zh-CN": "所有候选账号的 {pool} 额度也低于阈值，请补充候选账号或调低阈值",
    "zh-TW": "所有候選帳號的 {pool} 額度亦低於閾值，請補充候選帳號或調低閾值",
    "en": "All candidates are also below threshold on {pool}; add candidates or lower threshold"
  },
  "accounts.blockedReason.candidates_missing_window": {
    "zh-CN": "候选账号缺少 {window} 额度数据，无法自动切号",
    "zh-TW": "候選帳號缺少 {window} 額度資料，無法自動切號",
    "en": "Candidate accounts are missing {window} quota data; auto-switch cannot run"
  },
  "accounts.blockedReason.candidates_reauth_and_missing_window": {
    "zh-CN": "候选账号 {accounts} 需要重新登录，且候选账号缺少 {window} 额度数据，无法自动切号",
    "zh-TW": "候選帳號 {accounts} 需要重新登入，且候選帳號缺少 {window} 額度資料，無法自動切號",
    "en": "Candidate account(s) {accounts} require re-login and candidate {window} quota data is missing; auto-switch cannot run"
  },
  "accounts.blockedReason.candidates_reauth_required": {
    "zh-CN": "候选账号 {accounts} 需要重新登录，无法自动切号",
    "zh-TW": "候選帳號 {accounts} 需要重新登入，無法自動切號",
    "en": "Candidate account(s) {accounts} require re-login; auto-switch cannot run"
  },
  "accounts.blockedReason.cooldown": {
    "zh-CN": "处于切号冷却保护期内，稍后自动恢复监测",
    "zh-TW": "處於切號冷卻保護期內，稍後自動恢復監測",
    "en": "In switch cooldown protection; monitoring will resume automatically"
  },
  "accounts.blockedReason.legacy_rule": {
    "zh-CN": "旧规则使用了已移除的共享池或未指定周期，原有候选账号已保留，请从四项具体监控额度中重选并保存",
    "zh-TW": "舊規則使用了已移除的共享池或未指定週期，原有候選帳號已保留，請從四項具體監控額度中重選並儲存",
    "en": "Legacy rule uses a removed pool or ambiguous window. Candidates are preserved; select one of the 4 specific targets and save."
  },
  "accounts.blockedReason.live_mode_cannot_auto_restart": {
    "zh-CN": "免改盘模式下无法自动重启客户端，请在桌面安装模式下使用或手动重启",
    "zh-TW": "免改盤模式下無法自動重啟用戶端，請在桌面安裝模式下使用或手動重啟",
    "en": "Cannot auto-restart host in patch-free live mode. Restart manually or use installed mode."
  },
  "accounts.blockedReason.missing_active_account": {
    "zh-CN": "未识别当前活跃账号，请点击“导入当前”或刷新配额",
    "zh-TW": "未識別目前使用中帳號，請點擊「匯入目前帳號」或重新整理配額",
    "en": "Active account unresolved; click Import Current or refresh quota"
  },
  "accounts.blockedReason.missing_pool": {
    "zh-CN": "当前账号 {email} 尚未返回监控池 {pool}，请刷新配额或改选其他共享池",
    "zh-TW": "目前帳號 {email} 尚未回傳監控池 {pool}，請重新整理配額或改選其他池",
    "en": "{email} has no {pool} data; refresh quota or pick another pool"
  },
  "accounts.blockedReason.missing_value": {
    "zh-CN": "当前账号 {email} 在 {pool} 缺少有效剩余额度数值，等待刷新确认",
    "zh-TW": "目前帳號 {email} 在 {pool} 缺少有效剩餘額度數值，等待重新整理確認",
    "en": "{email} lacks a valid fraction on {pool}; awaiting refresh"
  },
  "accounts.blockedReason.missing_window": {
    "zh-CN": "当前账号 {email} 的 {pool} 暂未返回所选限额窗口 {window}，已等待有效数据，请刷新配额或改选其他具体监控额度",
    "zh-TW": "目前帳號 {email} 的 {pool} 尚未回傳所選視窗 {window}，已等待有效資料，請重新整理配額或改選其他具體監控額度",
    "en": "{email} {pool} lacks {window} window data; awaiting valid data or pick another specific target"
  },
  "accounts.blockedReason.multi_window_open": {
    "zh-CN": "检测到多个活跃窗口，等待仅剩单个空闲窗口后重启切换",
    "zh-TW": "偵測到多個活躍視窗，等待僅剩單個閒置視窗後重啟切換",
    "en": "Multiple active windows open. Waiting for a single idle window to restart and switch."
  },
  "accounts.blockedReason.no_candidates": {
    "zh-CN": "尚未勾选或添加可切入的候选账号，请至少勾选一个备选账号",
    "zh-TW": "尚未勾選或新增可切入的候選帳號，請至少勾選一個備選帳號",
    "en": "No backup candidate accounts enabled; select at least one candidate"
  },
  "accounts.blockedReason.no_permission": {
    "zh-CN": "当前账号 {email} 对监控池 {pool} 无模型权限，请切换监测池或改用兼容账号",
    "zh-TW": "目前帳號 {email} 對監控池 {pool} 無模型權限，請切換監測池或改用相容帳號",
    "en": "{email} has no access to {pool}; switch pool or use a compatible account"
  },
  "accounts.blockedReason.partial_missing_window_hint": {
    "zh-CN": "候选账号 {accounts} 缺少 {window} 额度数据",
    "zh-TW": "候選帳號 {accounts} 缺少 {window} 額度資料",
    "en": "Candidate account(s) {accounts} missing {window} quota data"
  },
  "accounts.blockedReason.partial_reauth_hint": {
    "zh-CN": "候选账号 {accounts} 需要重新登录",
    "zh-TW": "候選帳號 {accounts} 需要重新登入",
    "en": "Candidate account(s) {accounts} require re-login"
  },
  "accounts.blockedReason.pending_debounce": {
    "zh-CN": "已触发阈值 · 防抖确认中",
    "zh-TW": "已觸發閾值 · 防抖確認中",
    "en": "Threshold met · Debouncing"
  },
  "accounts.blockedReason.reset_passed": {
    "zh-CN": "{pool} 的 {window} 重置时间已过且新周期余量待刷新，已暂停自动切号",
    "zh-TW": "{pool} 的 {window} 重設時間已過且新週期餘量待重新整理，已暫停自動切號",
    "en": "{pool} {window} reset passed and awaits fresh balance; auto-switch paused"
  },
  "accounts.blockedReason.restartWindow": {
    "zh-CN": "当前需要重启才能切号。等待只剩一个空闲窗口。",
    "zh-TW": "目前需要重新啟動才能切號。等待只剩一個閒置視窗。",
    "en": "Switch requires a restart. Waiting for a single idle window."
  },
  "accounts.blockedReason.rule_changed": {
    "zh-CN": "切号过程中规则已变化，已取消旧切换并按新规则继续监控",
    "zh-TW": "切號過程中規則已變化，已取消舊切換並依新規則繼續監控",
    "en": "Auto-switch rule changed in flight; aborted stale switch and resumed watching"
  },
  "accounts.blockedReason.unsaved_draft": {
    "zh-CN": "检测到未保存规则草稿，请先保存后再触发自动切号",
    "zh-TW": "偵測到未儲存規則草稿，請先儲存後再觸發自動切號",
    "en": "Unsaved rule draft pending; save before triggering auto-switch"
  },
  "accounts.blockedReason.untrusted_quota": {
    "zh-CN": "当前配额快照过期或刷新失败，已暂停自动切号，刷新恢复后自动继续",
    "zh-TW": "目前配額快照過期或重新整理失敗，已暫停自動切號，重新整理恢復後自動繼續",
    "en": "Quota snapshot stale or failed; auto-switch paused until a clean refresh"
  },
  "accounts.blockedReason.untrusted_timestamp": {
    "zh-CN": "当前额度快照采样时间缺失或异常，已暂停自动切号并等待有效采样",
    "zh-TW": "目前額度快照採樣時間缺失或異常，已暫停自動切號並等待有效採樣",
    "en": "Quota snapshot timestamp is missing or invalid; awaiting valid sample"
  },
  "accounts.blockedReason.unverified_account": {
    "zh-CN": "当前额度响应缺少有效账号身份校验，已暂停自动切号并等待完整同步",
    "zh-TW": "目前額度回應缺少有效帳號身分校驗，已暫停自動切號並等待完整同步",
    "en": "Quota response lacks verified account identity; waiting for clean sync"
  },
  "accounts.blockedReason.waiting_idle": {
    "zh-CN": "已达切号阈值，正在等待当前对话生成结束后切换",
    "zh-TW": "已達切號閾值，正在等待目前對話生成結束後切換",
    "en": "Threshold met; waiting for current generation to finish before switching"
  },
  "accounts.candidatesLabel": {
    "zh-CN": "允许切入的候选账号：",
    "zh-TW": "允許切入的候選帳號：",
    "en": "Candidate accounts allowed:"
  },
  "accounts.editRulesBtn": {
    "zh-CN": "编辑自动切号规则",
    "zh-TW": "編輯自動切號規則",
    "en": "Edit Auto-Switch Rules"
  },
  "accounts.empty": {
    "zh-CN": "暂无已登记账号，可点击“导入当前”或“登录添加”。",
    "zh-TW": "暫無已登記帳號，可點擊「匯入目前帳號」或「登入新增」。",
    "en": "No accounts saved yet. Click Import Current or Google Sign-In."
  },
  "accounts.entryActiveLabel": {
    "zh-CN": "当前账号：{email} · 已登记 {count} 个",
    "zh-TW": "目前帳號：{email} · 已登記 {count} 個",
    "en": "Active: {email} · {count} saved"
  },
  "accounts.entryNoActive": {
    "zh-CN": "暂未识别活跃账号 · 已登记 {count} 个",
    "zh-TW": "暫未識別目前帳號 · 已登記 {count} 個",
    "en": "No active account · {count} saved"
  },
  "accounts.entryRuleSummary": {
    "zh-CN": "自动切号：{state} · 阈值 {threshold}%",
    "zh-TW": "自動切號：{state} · 閾值 {threshold}%",
    "en": "Auto-switch: {state} · Threshold {threshold}%"
  },
  "accounts.entryRuleUnsaved": {
    "zh-CN": "检测到未保存的自动切号草稿，前往设置页查看或保存",
    "zh-TW": "偵測到未儲存的自動切號草稿，前往設定頁檢視或儲存",
    "en": "Unsaved auto-switch draft pending in Settings"
  },
  "accounts.filterAll": {
    "zh-CN": "全部已记用量含未归属",
    "zh-TW": "全部已記用量含未歸屬",
    "en": "All Recorded incl. Unattributed"
  },
  "accounts.filterAria": {
    "zh-CN": "按账号筛选统计账本",
    "zh-TW": "依帳號篩選統計帳本",
    "en": "Filter ledger by account"
  },
  "accounts.filterKeepaliveNote": {
    "zh-CN": "含独立保活消耗 {reqs} 次 · {tok}。",
    "zh-TW": "含獨立保活消耗 {reqs} 次 · {tok}。",
    "en": "Includes {reqs} keepalive reqs · {tok} tracked separately."
  },
  "accounts.filterLabel": {
    "zh-CN": "账本范围:",
    "zh-TW": "帳本範圍:",
    "en": "Account Scope:"
  },
  "accounts.filterNoData": {
    "zh-CN": "该账号在本机尚无已归属 Token 记录。",
    "zh-TW": "此帳號在本機尚無已歸屬 Token 記錄。",
    "en": "No attributed local usage records for this account."
  },
  "accounts.filterUnattributed": {
    "zh-CN": "历史未归属 · 无可靠账号依据",
    "zh-TW": "歷史未歸屬 · 無可靠帳號依據",
    "en": "Unattributed History · No Verified Account"
  },
  "accounts.importActiveTokenBtn": {
    "zh-CN": "导入凭据",
    "zh-TW": "匯入憑證",
    "en": "Import Token"
  },
  "accounts.importCurrent": {
    "zh-CN": "导入当前",
    "zh-TW": "匯入目前帳號",
    "en": "Import Current"
  },
  "accounts.importCurrentTip": {
    "zh-CN": "从本机当前已登录的 Antigravity 导入刷新凭据，保存后可随时切回此账号",
    "zh-TW": "從本機目前登入的 Antigravity 匯入重新整理憑證，儲存後可隨時切回此帳號",
    "en": "Import refresh token from the currently signed-in Antigravity host so you can switch back later."
  },
  "accounts.importTools": {
    "zh-CN": "导入 Tools",
    "zh-TW": "匯入 Tools",
    "en": "Import Tools"
  },
  "accounts.keepaliveOff": {
    "zh-CN": "默认关闭",
    "zh-TW": "預設關閉",
    "en": "Off"
  },
  "accounts.lastSnapshotTime": {
    "zh-CN": "上次快照 {time}",
    "zh-TW": "上次快照 {time}",
    "en": "Last snapshot {time}"
  },
  "accounts.lastSwitchRolledBack": {
    "zh-CN": "已自动回滚：{detail}",
    "zh-TW": "已自動回滾：{detail}",
    "en": "Rolled back: {detail}"
  },
  "accounts.lastSwitchedTo": {
    "zh-CN": "上次切至 {email}",
    "zh-TW": "上次切至 {email}",
    "en": "Last switched to {email}"
  },
  "accounts.liveMetricLegacy": {
    "zh-CN": "旧规则未指定具体周期，已保留原有候选账号，请重选四项监控额度之一并保存",
    "zh-TW": "舊規則未指定具體週期，已保留原有候選帳號，請重選四項監控額度之一並儲存",
    "en": "Legacy rule lacks a specific target. Candidates are kept; select one of the 4 targets and save."
  },
  "accounts.liveMetricSummary": {
    "zh-CN": "{target} · {cond} · 当前已用 {used}% · 剩余 {rem}%",
    "zh-TW": "{target} · {cond} · 目前已用 {used}% · 剩餘 {rem}%",
    "en": "{target} · {cond} · Used {used}% · Remaining {rem}%"
  },
  "accounts.liveMetricUnavailable": {
    "zh-CN": "{target} · {cond} · 当前窗口暂不可用，等待有效数据",
    "zh-TW": "{target} · {cond} · 目前視窗暫不可用，等待有效資料",
    "en": "{target} · {cond} · Window unavailable, awaiting valid data"
  },
  "accounts.loadErrorSummary": {
    "zh-CN": "账号列表读取失败 · {reason}",
    "zh-TW": "帳號清單讀取失敗 · {reason}",
    "en": "Failed to load accounts · {reason}"
  },
  "accounts.loginMode.hostDetected": {
    "zh-CN": "宿主探测 · 无凭据",
    "zh-TW": "宿主偵測 · 無憑證",
    "en": "Host Detected · No Token"
  },
  "accounts.loginMode.hostDetectedTip": {
    "zh-CN": "仅从运行中的宿主探测到邮箱，未保存 OAuth 刷新凭据；授权或导入凭据后才可一键切号",
    "zh-TW": "僅從執行中的宿主偵測到信箱，未儲存 OAuth 重新整理憑證；授權或匯入憑證後才可一鍵切號",
    "en": "Email auto-detected from running host without a saved OAuth refresh token. Sign in or import token to enable switching."
  },
  "accounts.loginMode.imported": {
    "zh-CN": "已导入凭据",
    "zh-TW": "已匯入憑證",
    "en": "Imported Token"
  },
  "accounts.loginMode.importedTip": {
    "zh-CN": "已从本机客户端导入刷新凭据，支持独立刷新额度与一键切号",
    "zh-TW": "已從本機用戶端匯入重新整理憑證，支援獨立重新整理額度與一鍵切號",
    "en": "Refresh token imported from local client; supports quota refresh and one-click switching."
  },
  "accounts.loginMode.oauth": {
    "zh-CN": "OAuth 授权",
    "zh-TW": "OAuth 授權",
    "en": "OAuth Token"
  },
  "accounts.loginMode.oauthTip": {
    "zh-CN": "已通过 Google OAuth 保存刷新凭据，支持独立刷新额度与一键切号",
    "zh-TW": "已透過 Google OAuth 儲存重新整理憑證，支援獨立重新整理額度與一鍵切號",
    "en": "OAuth refresh token saved via Google Sign-In; supports quota refresh and one-click switching."
  },
  "accounts.manageBtn": {
    "zh-CN": "管理账号",
    "zh-TW": "管理帳號",
    "en": "Manage Accounts"
  },
  "accounts.metricLabel": {
    "zh-CN": "判断口径",
    "zh-TW": "判斷口徑",
    "en": "Trigger Metric"
  },
  "accounts.missingCredential": {
    "zh-CN": "未保存登录凭据（请先登录添加或导入当前）",
    "zh-TW": "未儲存登入憑證（請先登入新增或匯入目前帳號）",
    "en": "No saved credential (Sign in or Import Current first)"
  },
  "accounts.modeRemaining": {
    "zh-CN": "剩余额度低于或等于",
    "zh-TW": "剩餘額度低於或等於",
    "en": "Remaining at or below"
  },
  "accounts.modeUsed": {
    "zh-CN": "已用额度达到或超过",
    "zh-TW": "已用額度達到或超過",
    "en": "Used at or above"
  },
  "accounts.needAutoQuotaEnabled": {
    "zh-CN": "需开启自动查询额度",
    "zh-TW": "需開啟自動查詢額度",
    "en": "Requires auto-query quota enabled"
  },
  "accounts.oauthAdd": {
    "zh-CN": "+ 登录添加",
    "zh-TW": "+ 登入新增",
    "en": "+ Google Sign-In"
  },
  "accounts.oauthAddTip": {
    "zh-CN": "通过浏览器 Google OAuth 登录并保存刷新凭据，支持一键切号与独立刷新额度",
    "zh-TW": "透過瀏覽器 Google OAuth 登入並儲存重新整理憑證，支援一鍵切號與獨立重新整理額度",
    "en": "Sign in with Google OAuth in your browser to save a refresh token for one-click switching."
  },
  "accounts.panelTitle": {
    "zh-CN": "👤 多账号切换与阈值自动切号",
    "zh-TW": "👤 多帳號切換與閾值自動切號",
    "en": "👤 Accounts & Threshold Auto-Switch"
  },
  "accounts.poolLabel": {
    "zh-CN": "监控共享池",
    "zh-TW": "監控共享池",
    "en": "Target Pool"
  },
  "accounts.poolNoAccess": {
    "zh-CN": "无模型权限",
    "zh-TW": "無模型權限",
    "en": "No model access"
  },
  "accounts.poolPending": {
    "zh-CN": "额度暂不可用",
    "zh-TW": "額度暫不可用",
    "en": "Quota unavailable"
  },
  "accounts.poolUnknown": {
    "zh-CN": "权限/额度未知",
    "zh-TW": "權限/額度未知",
    "en": "Quota unknown"
  },
  "accounts.preRestartNotice": {
    "zh-CN": "已达切号阈值 · {target} · {metric} · 阈值 {threshold}% · 即将切至 {email} 并自动重启客户端",
    "zh-TW": "已達切號閾值 · {target} · {metric} · 閾值 {threshold}% · 即將切至 {email} 並自動重啟用戶端",
    "en": "Threshold reached · {target} · {metric} · Limit {threshold}% · Switching to {email} and restarting client"
  },
  "accounts.quotaStageErr": {
    "zh-CN": "本次刷新失败 · 上次快照已保留：{detail}",
    "zh-TW": "本次重新整理失敗 · 上次快照已保留：{detail}",
    "en": "Quota fetch failed, previous snapshot kept: {detail}"
  },
  "accounts.quotaTargetLabel": {
    "zh-CN": "监控额度",
    "zh-TW": "監控額度",
    "en": "Monitored Quota"
  },
  "accounts.reauthRequired": {
    "zh-CN": "需要重新登录",
    "zh-TW": "需要重新登入",
    "en": "Re-login required"
  },
  "accounts.refreshEntry": {
    "zh-CN": "刷新账号",
    "zh-TW": "重新整理帳號",
    "en": "Refresh Accounts"
  },
  "accounts.removeBtn": {
    "zh-CN": "移除账号",
    "zh-TW": "移除帳號",
    "en": "Remove"
  },
  "accounts.removeModal.body": {
    "zh-CN": "确定移除 {email} 吗？这会移除插件保存的登录凭据和自动切号候选，本机历史用量与原有账号归属会保留。",
    "zh-TW": "確定移除 {email} 嗎？這會移除外掛儲存的登入憑證與自動切號候選，本機歷史用量與原有帳號歸屬會保留。",
    "en": "Remove {email}? Stored plugin credentials and auto-switch candidacy will be removed. Local usage history and existing attribution are preserved."
  },
  "accounts.removeModal.bodyActive": {
    "zh-CN": "确定移除当前活跃账号 {email} 吗？这会移除插件保存的登录凭据和自动切号候选，本机历史用量与原有账号归属会保留，不会自动切换其他账号。",
    "zh-TW": "確定移除目前使用中的帳號 {email} 嗎？這會移除外掛儲存的登入憑證與自動切號候選，本機歷史用量與原有帳號歸屬會保留，不會自動切換其他帳號。",
    "en": "Remove currently active account {email}? Stored plugin credentials and auto-switch candidacy will be removed. Local usage history and existing attribution are preserved without switching accounts."
  },
  "accounts.removeModal.cancel": {
    "zh-CN": "取消",
    "zh-TW": "取消",
    "en": "Cancel"
  },
  "accounts.removeModal.confirm": {
    "zh-CN": "确认移除",
    "zh-TW": "確認移除",
    "en": "Confirm Remove"
  },
  "accounts.removeModal.failed": {
    "zh-CN": "移除失败：{detail}",
    "zh-TW": "移除失敗：{detail}",
    "en": "Remove failed: {detail}"
  },
  "accounts.removeModal.removing": {
    "zh-CN": "移除中…",
    "zh-TW": "移除中…",
    "en": "Removing…"
  },
  "accounts.removeModal.title": {
    "zh-CN": "移除账号",
    "zh-TW": "移除帳號",
    "en": "Remove account"
  },
  "accounts.removeSuccess": {
    "zh-CN": "已移除 {email}，历史用量及归属已保留.",
    "zh-TW": "已移除 {email}，歷史用量與歸屬已保留.",
    "en": "Removed {email}; historical usage and attribution preserved."
  },
  "accounts.retryQuota": {
    "zh-CN": "刷新/重试额度",
    "zh-TW": "重試額度",
    "en": "Retry quota"
  },
  "accounts.ruleSavedOff": {
    "zh-CN": "规则已保存，自动切号已关闭",
    "zh-TW": "規則已儲存，自動切號已關閉",
    "en": "Rule saved. Auto-switch is off."
  },
  "accounts.ruleSavedOn": {
    "zh-CN": "规则已保存，自动切号已启用",
    "zh-TW": "規則已儲存，自動切號已啟用",
    "en": "Rule saved. Auto-switch is on."
  },
  "accounts.ruleThreshold": {
    "zh-CN": "阈值需要在 1% 到 95% 之间",
    "zh-TW": "閾值需在 1% 到 95% 之間",
    "en": "Enter a threshold from 1% to 95%."
  },
  "accounts.ruleUnsaved": {
    "zh-CN": "有未保存的切号规则",
    "zh-TW": "有未儲存的切號規則",
    "en": "Unsaved switching rule"
  },
  "accounts.saveRule": {
    "zh-CN": "保存切号规则",
    "zh-TW": "儲存切號規則",
    "en": "Save Rule"
  },
  "accounts.status.all_candidates_exhausted": {
    "zh-CN": "已开启 · 受阻 · 备选账号均不足",
    "zh-TW": "已開啟 · 受阻 · 備選帳號皆不足",
    "en": "Enabled · Blocked · Exhausted"
  },
  "accounts.status.blocked_legacy_rule": {
    "zh-CN": "待迁移 · 需重选具体监控额度",
    "zh-TW": "待遷移 · 需重選具體監控額度",
    "en": "Migration Needed · Re-select Quota"
  },
  "accounts.status.blocked_missing_account": {
    "zh-CN": "已开启 · 受阻 · 未识别当前账号",
    "zh-TW": "已開啟 · 受阻 · 未識別目前帳號",
    "en": "Enabled · Blocked · Unknown account"
  },
  "accounts.status.blocked_missing_pool": {
    "zh-CN": "已开启 · 受阻 · 所选池不可用",
    "zh-TW": "已開啟 · 受阻 · 所選池無法使用",
    "en": "Enabled · Blocked · Missing pool"
  },
  "accounts.status.blocked_untrusted_quota": {
    "zh-CN": "已开启 · 受阻 · 数据不可信已跳过",
    "zh-TW": "已開啟 · 受阻 · 資料不可信已跳過",
    "en": "Enabled · Blocked · Untrusted"
  },
  "accounts.status.cooldown": {
    "zh-CN": "已开启 · 冷却保护中",
    "zh-TW": "已開啟 · 冷卻保護中",
    "en": "Enabled · Cooldown"
  },
  "accounts.status.disabled": {
    "zh-CN": "已关闭",
    "zh-TW": "已關閉",
    "en": "Off"
  },
  "accounts.status.error": {
    "zh-CN": "已停用 · 失败已停用",
    "zh-TW": "已停用 · 失敗已停用",
    "en": "Halted · Failed"
  },
  "accounts.status.no_candidates": {
    "zh-CN": "已开启 · 受阻 · 缺少候选账号",
    "zh-TW": "已開啟 · 受阻 · 缺少候選帳號",
    "en": "Enabled · Blocked · No candidates"
  },
  "accounts.status.pending_debounce": {
    "zh-CN": "已开启 · 防抖确认中",
    "zh-TW": "已開啟 · 防抖確認中",
    "en": "Enabled · Debouncing"
  },
  "accounts.status.restarting": {
    "zh-CN": "已开启 · 重启生效中",
    "zh-TW": "已開啟 · 重啟生效中",
    "en": "Enabled · Restarting"
  },
  "accounts.status.save_failed": {
    "zh-CN": "保存失败",
    "zh-TW": "儲存失敗",
    "en": "Save Failed"
  },
  "accounts.status.saving": {
    "zh-CN": "正在保存",
    "zh-TW": "正在儲存",
    "en": "Saving"
  },
  "accounts.status.switching": {
    "zh-CN": "已开启 · 切号中",
    "zh-TW": "已開啟 · 切號中",
    "en": "Enabled · Switching"
  },
  "accounts.status.unsaved": {
    "zh-CN": "待保存",
    "zh-TW": "待儲存",
    "en": "Unsaved"
  },
  "accounts.status.waiting_idle": {
    "zh-CN": "已开启 · 等待当前生成完成",
    "zh-TW": "已開啟 · 等待目前生成完成",
    "en": "Enabled · Waiting idle"
  },
  "accounts.status.watching": {
    "zh-CN": "已开启 · 监控中",
    "zh-TW": "已開啟 · 監控中",
    "en": "Enabled · Watching"
  },
  "accounts.switchBtn": {
    "zh-CN": "切号",
    "zh-TW": "切號",
    "en": "Switch"
  },
  "accounts.switchDisabledNoCred": {
    "zh-CN": "该账号未保存登录凭据，请先点击“+ 登录添加”或登录后“导入当前”",
    "zh-TW": "該帳號未儲存登入憑證，請先點擊「+ 登入新增」或登入後「匯入目前帳號」",
    "en": "No saved login credential for this account. Use \"+ Google Sign-In\" or \"Import Current\" first."
  },
  "accounts.switchNeedAuthBtn": {
    "zh-CN": "去登录授权",
    "zh-TW": "去登入授權",
    "en": "Sign in to switch"
  },
  "accounts.target.claude5h": {
    "zh-CN": "Claude / GPT 5H 额度",
    "zh-TW": "Claude / GPT 5H 額度",
    "en": "Claude / GPT 5H Quota"
  },
  "accounts.target.claude7d": {
    "zh-CN": "Claude / GPT 7D 额度",
    "zh-TW": "Claude / GPT 7D 額度",
    "en": "Claude / GPT 7D Quota"
  },
  "accounts.target.gemini5h": {
    "zh-CN": "Gemini 5H 额度",
    "zh-TW": "Gemini 5H 額度",
    "en": "Gemini 5H Quota"
  },
  "accounts.target.gemini7d": {
    "zh-CN": "Gemini 7D 额度",
    "zh-TW": "Gemini 7D 額度",
    "en": "Gemini 7D Quota"
  },
  "accounts.target.group3p": {
    "zh-CN": "Claude / GPT 共享池",
    "zh-TW": "Claude / GPT 共享池",
    "en": "Claude / GPT Pool"
  },
  "accounts.target.groupGemini": {
    "zh-CN": "Gemini 共享池",
    "zh-TW": "Gemini 共享池",
    "en": "Gemini Pool"
  },
  "accounts.target.legacyPlaceholder": {
    "zh-CN": "旧规则待重选 · 请选择具体监控额度",
    "zh-TW": "舊規則待重選 · 請選擇具體監控額度",
    "en": "Legacy rule · Select a specific quota target"
  },
  "accounts.thresholdLabel": {
    "zh-CN": "阈值百分比",
    "zh-TW": "閾值百分比",
    "en": "Threshold Pct"
  },
  "accounts.toggleNeedCandidates": {
    "zh-CN": "启用自动切号前请先勾选至少 1 个备选账号",
    "zh-TW": "啟用自動切號前請先勾選至少 1 個備選帳號",
    "en": "Select at least 1 candidate account before enabling auto-switch."
  },
  "accounts.toggleNeedSaveDraft": {
    "zh-CN": "规则有未保存修改，请先点击保存规则",
    "zh-TW": "規則有未儲存修改，請先點擊儲存規則",
    "en": "Save pending rule edits before toggling auto-switch."
  },
  "accounts.toggleNeedValidTarget": {
    "zh-CN": "当前规则为旧版配置，请先从四项具体监控额度中选择一项并保存",
    "zh-TW": "目前規則為舊版設定，請先從四項具體監控額度中選擇一項並儲存",
    "en": "Legacy rule detected. Pick one of the 4 specific quota targets and save first."
  },
  "accounts.verifiedAutoSwitchedNotice": {
    "zh-CN": "已自动切换至 {email} · 重开后已通过 GetUserStatus 核验生效",
    "zh-TW": "已自動切換至 {email} · 重開後已通過 GetUserStatus 核驗生效",
    "en": "Auto-switched to {email} · Verified via GetUserStatus after restart"
  },
  "accounts.winPrimary": {
    "zh-CN": "主窗口最紧缩",
    "zh-TW": "主視窗最緊縮",
    "en": "Primary Tightest"
  },
  "accounts.windowLabel": {
    "zh-CN": "限额窗口",
    "zh-TW": "限額視窗",
    "en": "Window"
  },
  "accountsPage.activeUse": {
    "zh-CN": "当前使用",
    "zh-TW": "目前使用",
    "en": "Active"
  },
  "accountsPage.btnAddAccount": {
    "zh-CN": "添加账号",
    "zh-TW": "新增帳號",
    "en": "Add Account"
  },
  "accountsPage.btnImportTools": {
    "zh-CN": "导入 Tools",
    "zh-TW": "匯入 Tools",
    "en": "Import Tools"
  },
  "accountsPage.btnRefreshCurrent": {
    "zh-CN": "刷新当前账号",
    "zh-TW": "重新整理目前帳號",
    "en": "Refresh Active"
  },
  "accountsPage.cancelBtn": {
    "zh-CN": "取消",
    "zh-TW": "取消",
    "en": "Cancel"
  },
  "accountsPage.candCounts": {
    "zh-CN": "已登记 {total} · 可选 {selectable} · 已选 {selected} · 当次可切 {switchable}",
    "zh-TW": "已登記 {total} · 可選 {selectable} · 已選 {selected} · 當次可切 {switchable}",
    "en": "Registered {total} · Selectable {selectable} · Selected {selected} · Switchable {switchable}"
  },
  "accountsPage.colAccount": {
    "zh-CN": "账号",
    "zh-TW": "帳號",
    "en": "Account"
  },
  "accountsPage.colActions": {
    "zh-CN": "操作",
    "zh-TW": "操作",
    "en": "Actions"
  },
  "accountsPage.colLastUsed": {
    "zh-CN": "最后使用",
    "zh-TW": "最後使用",
    "en": "Last Used"
  },
  "accountsPage.colQuota": {
    "zh-CN": "模型配额",
    "zh-TW": "模型配額",
    "en": "Model Quota"
  },
  "accountsPage.collapse": {
    "zh-CN": "收起",
    "zh-TW": "收起",
    "en": "Hide"
  },
  "accountsPage.confirmRemoveActiveBody": {
    "zh-CN": "确认移除当前活跃账号 {email} 吗，不会自动退出客户端登录",
    "zh-TW": "確認移除目前活躍帳號 {email} 嗎，不會自動登出用戶端",
    "en": "Remove active account {email}; client session stays signed in"
  },
  "accountsPage.confirmRemoveBody": {
    "zh-CN": "确认移除账号 {email} 吗，历史用量记录会保留",
    "zh-TW": "確認移除帳號 {email} 嗎，歷史用量紀錄會保留",
    "en": "Remove account {email}; local usage history is preserved"
  },
  "accountsPage.confirmRemoveBtn": {
    "zh-CN": "确认移除",
    "zh-TW": "確認移除",
    "en": "Remove Now"
  },
  "accountsPage.confirmSwitchBody": {
    "zh-CN": "确认切换当前账号至 {email} 吗",
    "zh-TW": "確認切換目前帳號至 {email} 嗎",
    "en": "Switch active account to {email}"
  },
  "accountsPage.confirmSwitchBtn": {
    "zh-CN": "确认切换",
    "zh-TW": "確認切換",
    "en": "Switch Now"
  },
  "accountsPage.emailCopied": {
    "zh-CN": "已复制邮箱",
    "zh-TW": "已複製信箱",
    "en": "Email copied"
  },
  "accountsPage.emptyCompare": {
    "zh-CN": "暂无本机消耗对照记录",
    "zh-TW": "暫無本機消耗對照紀錄",
    "en": "No local comparison intervals recorded yet"
  },
  "accountsPage.emptyPools": {
    "zh-CN": "当前账号暂无共享池快照",
    "zh-TW": "目前帳號暫無共用池快照",
    "en": "No shared pool snapshot for active account"
  },
  "accountsPage.expand": {
    "zh-CN": "展开",
    "zh-TW": "展開",
    "en": "Details"
  },
  "accountsPage.filterAll": {
    "zh-CN": "全部",
    "zh-TW": "全部",
    "en": "All"
  },
  "accountsPage.heading": {
    "zh-CN": "账号管理与切换",
    "zh-TW": "帳號管理與切換",
    "en": "Accounts and Switching"
  },
  "accountsPage.hideEmail": {
    "zh-CN": "隐藏邮箱",
    "zh-TW": "隱藏信箱",
    "en": "Hide Email"
  },
  "accountsPage.hideEmailOffToast": {
    "zh-CN": "已恢复显示完整邮箱",
    "zh-TW": "已恢復顯示完整信箱",
    "en": "Full email display restored"
  },
  "accountsPage.hideEmailOnToast": {
    "zh-CN": "已开启邮箱隐私脱敏",
    "zh-TW": "已開啟信箱隱私脫敏",
    "en": "Email privacy masking enabled"
  },
  "accountsPage.importToolsDisabled": {
    "zh-CN": "生产环境已停用跨工具凭据导入，请使用宿主原生登录并同步当前账号",
    "zh-TW": "正式環境已停用跨工具憑證匯入，請使用宿主原生登入並同步目前帳號",
    "en": "Cross-tool credential import is disabled; sign in via Antigravity and sync"
  },
  "accountsPage.nativeLoginDetail": {
    "zh-CN": "请在 Antigravity 原生设置中完成登录，返回后点击核实当前身份以更新列表",
    "zh-TW": "請於 Antigravity 原生設定中完成登入，返回後點擊核實目前身分以更新清單",
    "en": "Sign in via Antigravity Settings, then click Verify Identity to update the list"
  },
  "accountsPage.nativeLoginTitle": {
    "zh-CN": "通过宿主原生入口添加账号",
    "zh-TW": "透過宿主原生入口新增帳號",
    "en": "Add Account via Antigravity"
  },
  "accountsPage.nativeLoginVerified": {
    "zh-CN": "已核实宿主当前账号 {account} 并更新列表",
    "zh-TW": "已核實宿主目前帳號 {account} 並更新清單",
    "en": "Verified active host account {account} and updated list"
  },
  "accountsPage.navLabel": {
    "zh-CN": "账号与额度",
    "zh-TW": "帳號與額度",
    "en": "Accounts & Quota"
  },
  "accountsPage.noMatches": {
    "zh-CN": "未找到匹配的账号",
    "zh-TW": "找不到相符的帳號",
    "en": "No matching accounts"
  },
  "accountsPage.noRefreshCredHint": {
    "zh-CN": "缺少可刷新凭据，请先重新授权或导入",
    "zh-TW": "缺少可重新整理憑證，請先重新授權或匯入",
    "en": "Missing refresh credential; reauthorize or import first"
  },
  "accountsPage.pageNext": {
    "zh-CN": "下一页",
    "zh-TW": "下一頁",
    "en": "Next"
  },
  "accountsPage.pagePrev": {
    "zh-CN": "上一页",
    "zh-TW": "上一頁",
    "en": "Prev"
  },
  "accountsPage.pageSummary": {
    "zh-CN": "显示第 {start} 到 {end} 条 · 共 {total} 条",
    "zh-TW": "顯示第 {start} 到 {end} 筆 · 共 {total} 筆",
    "en": "Showing {start} to {end} of {total}"
  },
  "accountsPage.planUnknown": {
    "zh-CN": "套餐未知",
    "zh-TW": "方案未知",
    "en": "Plan Unknown"
  },
  "accountsPage.poolArgonWeekly": {
    "zh-CN": "Gemini 4 Argon 周配额",
    "zh-TW": "Gemini 4 Argon 週配額",
    "en": "Gemini 4 Argon Weekly"
  },
  "accountsPage.poolCarbonWeekly": {
    "zh-CN": "Gemini 4 Carbon 周配额",
    "zh-TW": "Gemini 4 Carbon 週配額",
    "en": "Gemini 4 Carbon Weekly"
  },
  "accountsPage.poolClaude5h": {
    "zh-CN": "Claude / GPT 5H",
    "zh-TW": "Claude / GPT 5H",
    "en": "Claude / GPT 5H"
  },
  "accountsPage.poolClaudeWeekly": {
    "zh-CN": "Claude / GPT 周配额",
    "zh-TW": "Claude / GPT 週配額",
    "en": "Claude / GPT Weekly"
  },
  "accountsPage.poolGemini5h": {
    "zh-CN": "Gemini 5H",
    "zh-TW": "Gemini 5H",
    "en": "Gemini 5H"
  },
  "accountsPage.poolGeminiWeekly": {
    "zh-CN": "Gemini 周配额",
    "zh-TW": "Gemini 週配額",
    "en": "Gemini Weekly"
  },
  "accountsPage.prodAlertOnlyBadge": {
    "zh-CN": "本地提醒模式",
    "zh-TW": "本機提醒模式",
    "en": "Local Alerts Only"
  },
  "accountsPage.prodAutoSwitchNotice": {
    "zh-CN": "消费版已停用自动切号后台派发与缓存保活外发，以下规则仅保留本地阈值提醒与离线回归验证",
    "zh-TW": "消費版已停用自動切號背景派發與快取保活外發，以下規則僅保留本機閾值提醒與離線回歸驗證",
    "en": "Auto-switch dispatch and keepalive outbound traffic are disabled in consumer builds; rules run as local alerts only"
  },
  "accountsPage.quotaFailed": {
    "zh-CN": "刷新失败",
    "zh-TW": "重新整理失敗",
    "en": "Refresh Failed"
  },
  "accountsPage.quotaIncompleteLabel": {
    "zh-CN": "额度（来源不完整）",
    "zh-TW": "額度（來源不完整）",
    "en": "Quota (incomplete source)"
  },
  "accountsPage.quotaUnknown": {
    "zh-CN": "未知",
    "zh-TW": "未知",
    "en": "Unknown"
  },
  "accountsPage.quotaUnsynced": {
    "zh-CN": "未同步",
    "zh-TW": "未同步",
    "en": "Not Synced"
  },
  "accountsPage.refreshDone": {
    "zh-CN": "配额已更新",
    "zh-TW": "配額已更新",
    "en": "Quota updated"
  },
  "accountsPage.refreshing": {
    "zh-CN": "正在刷新配额…",
    "zh-TW": "正在重新整理配額…",
    "en": "Refreshing quota…"
  },
  "accountsPage.revealEmailHint": {
    "zh-CN": "点击复制完整邮箱",
    "zh-TW": "點擊複製完整信箱",
    "en": "Click to copy full email"
  },
  "accountsPage.searchPlaceholder": {
    "zh-CN": "搜索账号名、邮箱或备注",
    "zh-TW": "搜尋帳號名、信箱或備註",
    "en": "Search account name, email, or note"
  },
  "accountsPage.secCompare": {
    "zh-CN": "本机消耗与共享账号额度对照",
    "zh-TW": "本機消耗與共用帳號額度對照",
    "en": "Local Usage and Shared Quota Comparison"
  },
  "accountsPage.secPools": {
    "zh-CN": "共享额度池",
    "zh-TW": "共用額度池",
    "en": "Shared Quota Pools"
  },
  "accountsPage.secRules": {
    "zh-CN": "阈值提醒与历史规则",
    "zh-TW": "閾值提醒與歷史規則",
    "en": "Threshold Alerts and Legacy Rules"
  },
  "accountsPage.showEmail": {
    "zh-CN": "显示邮箱",
    "zh-TW": "顯示信箱",
    "en": "Show Email"
  },
  "accountsPage.sortHighQuota": {
    "zh-CN": "高余量优先",
    "zh-TW": "高餘量優先",
    "en": "High Quota First"
  },
  "accountsPage.sortHighQuotaOff": {
    "zh-CN": "已恢复默认排序",
    "zh-TW": "已恢復預設排序",
    "en": "Restored default order"
  },
  "accountsPage.sortHighQuotaOn": {
    "zh-CN": "已按最高剩余额度优先排序",
    "zh-TW": "已依最高剩餘額度優先排序",
    "en": "Sorted by highest remaining quota"
  },
  "accountsPage.statusSuspended": {
    "zh-CN": "服务停用",
    "zh-TW": "服務停用",
    "en": "Suspended"
  },
  "accountsPage.subtitle": {
    "zh-CN": "管理已登记账号、查看 5H 与 7D 剩余配额快照并一键安全切换",
    "zh-TW": "管理已登記帳號、檢視 5H 與 7D 剩餘配額快照並一鍵安全切換",
    "en": "Manage saved accounts, inspect 5H & 7D quota snapshots, and switch safely"
  },
  "accountsPage.supportBtn": {
    "zh-CN": "官方支持",
    "zh-TW": "官方支援",
    "en": "Support"
  },
  "accountsPage.switchGuardAttachments": {
    "zh-CN": "输入框仍有待发送附件，请先处理后再切换账号",
    "zh-TW": "輸入框仍有待傳送附件，請先處理後再切換帳號",
    "en": "Remove or send attached files before switching accounts"
  },
  "accountsPage.switchGuardDraft": {
    "zh-CN": "输入框仍有未发送草稿，请先清空或发送后再切换账号",
    "zh-TW": "輸入框仍有未傳送草稿，請先清空或傳送後再切換帳號",
    "en": "Clear or send the active draft before switching accounts"
  },
  "accountsPage.switchGuardGenerating": {
    "zh-CN": "当前会话仍在生成或压缩中，请完成后再切换账号",
    "zh-TW": "目前工作階段仍在生成或壓縮中，請完成後再切換帳號",
    "en": "Wait for active generation or compaction to finish before switching"
  },
  "accountsPage.switchGuardMultiWindow": {
    "zh-CN": "检测到多个 Antigravity 窗口正在使用当前账号，请先收拢多余窗口后再切换",
    "zh-TW": "偵測到多個 Antigravity 視窗正使用目前帳號，請先關閉多餘視窗後再切換",
    "en": "Multiple Antigravity windows are using the current account; close extra windows first"
  },
  "accountsPage.switchGuardQueued": {
    "zh-CN": "当前仍有排队中的请求，请等待结束后再切换账号",
    "zh-TW": "目前仍有排隊中的請求，請等待結束後再切換帳號",
    "en": "Wait for queued requests to finish before switching"
  },
  "accountsPage.switchOverlayCancel": {
    "zh-CN": "取消",
    "zh-TW": "取消",
    "en": "Cancel"
  },
  "accountsPage.switchOverlayDone": {
    "zh-CN": "账号切换已核实生效",
    "zh-TW": "帳號切換已核實生效",
    "en": "Account switch verified"
  },
  "accountsPage.switchOverlayManual": {
    "zh-CN": "请在 Antigravity 原生设置中退出并重新登录目标账号，当前账号保持不变",
    "zh-TW": "請於 Antigravity 原生設定中登出並重新登入目標帳號，目前帳號維持不變",
    "en": "Sign out and sign in via Antigravity Settings; active account remains unchanged"
  },
  "accountsPage.switchOverlayNativeGuideDetail": {
    "zh-CN": "当前 {from} 至目标 {to} · 请在 Antigravity 原生设置中退出并登录，插件不写入凭据也不强制重启",
    "zh-TW": "目前 {from} 至目標 {to} · 請於 Antigravity 原生設定中登出並登入，外掛不寫入憑證亦不強制重啟",
    "en": "Current {from} to {to} · Sign out and sign in via Antigravity Settings; no credentials written"
  },
  "accountsPage.switchOverlayNativeGuideTitle": {
    "zh-CN": "请通过宿主原生入口切换账号",
    "zh-TW": "請透過宿主原生入口切換帳號",
    "en": "Switch Account via Host Settings"
  },
  "accountsPage.switchOverlayOpenSettings": {
    "zh-CN": "打开原生设置",
    "zh-TW": "開啟原生設定",
    "en": "Open Settings"
  },
  "accountsPage.switchOverlayRestartLater": {
    "zh-CN": "取消",
    "zh-TW": "取消",
    "en": "Cancel"
  },
  "accountsPage.switchOverlayRestarting": {
    "zh-CN": "正在切换账号并重启窗口…",
    "zh-TW": "正在切換帳號並重啟視窗…",
    "en": "Switching account and restarting window…"
  },
  "accountsPage.switchOverlayStillOriginal": {
    "zh-CN": "宿主当前仍为 {current}，尚未检测到目标账号生效",
    "zh-TW": "宿主目前仍為 {current}，尚未偵測到目標帳號生效",
    "en": "Host is still signed in as {current}; target account not verified yet"
  },
  "accountsPage.switchOverlayTitle": {
    "zh-CN": "切换账号",
    "zh-TW": "切換帳號",
    "en": "Switch Account"
  },
  "accountsPage.switchOverlayVerify": {
    "zh-CN": "核实当前身份",
    "zh-TW": "核實目前身分",
    "en": "Verify Identity"
  },
  "accountsPage.updatedAt": {
    "zh-CN": "更新于",
    "zh-TW": "更新於",
    "en": "Updated"
  },
  "accountsPage.verifyBtn": {
    "zh-CN": "手动核验",
    "zh-TW": "手動核驗",
    "en": "Verify Now"
  },
  "accountsPage.viewCards": {
    "zh-CN": "卡片",
    "zh-TW": "卡片",
    "en": "Cards"
  },
  "accountsPage.viewList": {
    "zh-CN": "列表",
    "zh-TW": "清單",
    "en": "List"
  },
  "accountsPage.weeklyShort": {
    "zh-CN": "周配额",
    "zh-TW": "週配額",
    "en": "Weekly"
  },
  "client.restart.hostNotSupported": {
    "zh-CN": "当前窗口为热注入或预览模式，不支持一键重启客户端，请手动完全退出后重新打开。",
    "zh-TW": "目前視窗為熱注入或預覽模式，不支援一鍵重啟用戶端，請手動完全結束後重新開啟。",
    "en": "Current mode does not support one-click host restart. Fully quit and reopen Antigravity manually."
  },
  "compactProgress.navLabel": {
    "zh-CN": "压缩进度",
    "zh-TW": "壓縮進度",
    "en": "Compaction Progress"
  },
  "composerGlow.advanced.collapse": {
    "zh-CN": "收起参数",
    "zh-TW": "收起參數",
    "en": "Collapse"
  },
  "composerGlow.advanced.expand": {
    "zh-CN": "展开参数",
    "zh-TW": "展開參數",
    "en": "Expand"
  },
  "composerGlow.navLabel": {
    "zh-CN": "输入框流光",
    "zh-TW": "輸入框流光",
    "en": "Composer Glow"
  },
  "hostSettings.btn.check": {
    "zh-CN": "检查更新",
    "zh-TW": "檢查更新",
    "en": "Check for Updates"
  },
  "hostSettings.btn.copyDiag": {
    "zh-CN": "复制诊断信息",
    "zh-TW": "複製診斷資訊",
    "en": "Copy Diagnostics"
  },
  "hostSettings.btn.quota": {
    "zh-CN": "模型额度看板",
    "zh-TW": "模型額度看板",
    "en": "Model Quota"
  },
  "hostSettings.btn.tokens": {
    "zh-CN": "已记录用量",
    "zh-TW": "已記錄用量",
    "en": "Recorded Usage"
  },
  "hostSettings.btn.verify": {
    "zh-CN": "核验前后台版本",
    "zh-TW": "核驗前後台版本",
    "en": "Verify Runtime"
  },
  "hostSettings.diag.lastErr": {
    "zh-CN": "最近错误",
    "zh-TW": "最近錯誤",
    "en": "Last Error"
  },
  "hostSettings.diag.latency": {
    "zh-CN": "最近额度耗时",
    "zh-TW": "最近額度耗時",
    "en": "Last Quota Latency"
  },
  "hostSettings.diag.mismatch": {
    "zh-CN": "版本差异",
    "zh-TW": "版本差異",
    "en": "Version Mismatch"
  },
  "hostSettings.diag.no": {
    "zh-CN": "已对齐",
    "zh-TW": "已對齊",
    "en": "Aligned"
  },
  "hostSettings.diag.route": {
    "zh-CN": "当前会话",
    "zh-TW": "目前會話",
    "en": "Active Route"
  },
  "hostSettings.diag.yes": {
    "zh-CN": "存在差异",
    "zh-TW": "存在差異",
    "en": "Yes"
  },
  "hostSettings.lbl.backend": {
    "zh-CN": "实际运行后台",
    "zh-TW": "實際執行後台",
    "en": "Running Backend"
  },
  "hostSettings.lbl.bridge": {
    "zh-CN": "通信桥接通道",
    "zh-TW": "通訊橋接通道",
    "en": "Bridge Channel"
  },
  "hostSettings.lbl.frontend": {
    "zh-CN": "当前界面版本",
    "zh-TW": "目前介面版本",
    "en": "Frontend Version"
  },
  "hostSettings.lbl.target": {
    "zh-CN": "目标版本",
    "zh-TW": "目標版本",
    "en": "Target Version"
  },
  "hostSettings.navLabel": {
    "zh-CN": "Context Meter",
    "zh-TW": "Context Meter",
    "en": "Context Meter"
  },
  "hostSettings.notDetected": {
    "zh-CN": "未核实到版本号",
    "zh-TW": "未核實到版本號",
    "en": "Version Unverified"
  },
  "hostSettings.sec.diag": {
    "zh-CN": "连接与诊断摘要",
    "zh-TW": "連線與診斷摘要",
    "en": "Connection & Diagnostics"
  },
  "hostSettings.sec.version": {
    "zh-CN": "运行版本与在线更新",
    "zh-TW": "執行版本與線上更新",
    "en": "Runtime Versions & Online Update"
  },
  "hostSettings.sourceUnknown": {
    "zh-CN": "未连接",
    "zh-TW": "未連線",
    "en": "Disconnected"
  },
  "hostSettings.stage.idleHint": {
    "zh-CN": "点击检查更新以向 GitHub Releases 核对最新正式版或测试版.",
    "zh-TW": "點擊檢查更新以向 GitHub Releases 核對最新正式版或測試版.",
    "en": "Click Check for Updates to query latest release info."
  },
  "hostSettings.subtitle": {
    "zh-CN": "与插件共享状态 · 在此查看前后台版本、在线更新与常用开关",
    "zh-TW": "與外掛共用狀態 · 在此檢視前後台版本、線上更新與常用開關",
    "en": "Shared plugin state · inspect frontend/backend versions, updates and preferences"
  },
  "hostSettings.versionMismatchShort": {
    "zh-CN": "前后台版本未对齐",
    "zh-TW": "前後台版本未對齊",
    "en": "Version Mismatch"
  },
  "models.list.currentTag": {
    "zh-CN": "当前",
    "zh-TW": "目前",
    "en": "Current"
  },
  "msg.saveFail": {
    "zh-CN": "保存失败",
    "zh-TW": "儲存失敗",
    "en": "Save failed"
  },
  "msg.unknownErr": {
    "zh-CN": "未知错误",
    "zh-TW": "未知錯誤",
    "en": "Unknown error"
  },
  "ns.colors.collapse": {
    "zh-CN": "收起设置",
    "zh-TW": "收起設定",
    "en": "Collapse"
  },
  "ns.colors.expand": {
    "zh-CN": "展开设置",
    "zh-TW": "展開設定",
    "en": "Customize"
  },
  "ns.directBackupQuota.confirmBody": {
    "zh-CN": "开启后，插件会自己请求 Google 的接口（cloudcode-pa.googleapis.com / oauth2.googleapis.com），用于：查询备用账号额度、用 Google 登录添加账号。Google 曾告知其他第三方工具，这类请求可能导致账号被标记或受限。开启后仍受全局频率限制约束，是否确认承担风险并开启？",
    "zh-TW": "開啟後，外掛會自行請求 Google 的介面（cloudcode-pa.googleapis.com / oauth2.googleapis.com），用於：查詢備用帳號額度、使用 Google 登入新增帳號。Google 曾告知其他第三方工具，這類請求可能導致帳號被標記或受限。開啟後仍受全域頻率限制約束，是否確認承擔風險並開啟？",
    "en": "When enabled, the plugin will call Google APIs directly (cloudcode-pa.googleapis.com / oauth2.googleapis.com) for checking backup account quotas, adding accounts via Google Sign-In. Google has warned other third-party tools that such requests may flag or restrict accounts. Global rate limits still apply. Enable anyway?"
  },
  "ns.directBackupQuota.confirmCancel": {
    "zh-CN": "保持关闭",
    "zh-TW": "保持關閉",
    "en": "Keep off"
  },
  "ns.directBackupQuota.confirmNextPromptBody": {
    "zh-CN": "下一句预测会使用当前账号的额度直接请求 Google 模型接口，需要先开启「允许插件直接请求 Google 接口（有封号风险）」。Google 曾告知其他第三方工具，这类请求可能导致账号被标记或受限。确认后将同时开启这两个开关；取消则两个都保持关闭。",
    "zh-TW": "下一句預測會使用目前帳號的額度直接請求 Google 模型介面，需要先開啟「允許外掛直接請求 Google 介面（有封號風險）」。Google 曾告知其他第三方工具，這類請求可能導致帳號被標記或受限。確認後將同時開啟這兩個開關；取消則兩個都保持關閉。",
    "en": " uses your current account quota to call Google model APIs directly, which requires enabling \"Allow plugin to call Google APIs directly (ban risk)\". Google has warned other third-party tools that direct calls may flag or restrict accounts. Confirming enables both switches; cancelling keeps both off."
  },
  "ns.directBackupQuota.confirmOk": {
    "zh-CN": "我已知晓风险，确认开启",
    "zh-TW": "我已知悉風險，確認開啟",
    "en": "I understand the risk, enable"
  },
  "ns.directBackupQuota.confirmTitle": {
    "zh-CN": "确认开启「允许插件直接请求 Google 接口（有封号风险）」？",
    "zh-TW": "確認開啟「允許外掛直接請求 Google 介面（有封號風險）」？",
    "en": "Enable \"Allow plugin to call Google APIs directly (ban risk)\"?"
  },
  "ns.directBackupQuota.desc": {
    "zh-CN": "开启后，插件会自己请求 Google 的接口，用于：查询备用账号额度、用 Google 登录添加账号。Google 曾告知其他第三方工具，这类请求可能导致账号被标记。默认关闭，请自行判断是否开启。",
    "zh-TW": "開啟後，外掛會自行請求 Google 的介面，用於：查詢備用帳號額度、使用 Google 登入新增帳號。Google 曾告知其他第三方工具，此類請求可能導致帳號被標記。預設關閉，請自行判斷是否開啟。",
    "en": "When enabled, the plugin calls Google APIs directly for: checking backup account quotas, adding accounts via Google Sign-In. Google has warned other third-party tools that such requests may flag accounts. Off by default; enable at your own discretion."
  },
  "ns.directBackupQuota.disabledNextPromptNotice": {
    "zh-CN": "已关闭直接请求 Google 接口，并同步关闭下一句预测",
    "zh-TW": "已關閉直接請求 Google 介面，並同步關閉下一句預測",
    "en": "Direct Google API access disabled; also turned off"
  },
  "ns.directBackupQuota.title": {
    "zh-CN": "允许插件直接请求 Google 接口（有封号风险）",
    "zh-TW": "允許外掛直接請求 Google 介面（有封號風險）",
    "en": "Allow plugin to call Google APIs directly (ban risk)"
  },
  "prefs.saveError": {
    "zh-CN": "未保存 · {reason}",
    "zh-TW": "未儲存 · {reason}",
    "en": "Save failed · {reason}"
  },
  "prefs.saved": {
    "zh-CN": "已保存",
    "zh-TW": "已儲存",
    "en": "Saved"
  },
  "prefs.stateOff": {
    "zh-CN": "已关闭",
    "zh-TW": "已關閉",
    "en": "Off"
  },
  "prefs.stateOn": {
    "zh-CN": "已开启",
    "zh-TW": "已開啟",
    "en": "On"
  },
  "quota.autoOffClickRefresh": {
    "zh-CN": "自动查询已关闭，点击刷新",
    "zh-TW": "自動查詢已關閉，點擊重新整理",
    "en": "Auto-query off, click to refresh"
  },
  "quota.retry": {
    "zh-CN": "重试",
    "zh-TW": "重試",
    "en": "Retry"
  },
  "session.ov.refresh": {
    "zh-CN": "刷新",
    "zh-TW": "重新整理",
    "en": "Refresh"
  },
  "settings.proxy.bypassLabel": {
    "zh-CN": "绕过代理列表 NO_PROXY：",
    "zh-TW": "略過代理清單 NO_PROXY：",
    "en": "Bypass list NO_PROXY:"
  },
  "settings.proxy.checking": {
    "zh-CN": "正在核对代理设置…",
    "zh-TW": "正在核對代理設定…",
    "en": "Checking proxy settings…"
  },
  "settings.proxy.enableBtn": {
    "zh-CN": "开启免 TUN 直连",
    "zh-TW": "開啟免 TUN 直連",
    "en": "Enable No-TUN Direct"
  },
  "settings.proxy.resFmt": {
    "zh-CN": "配置格式",
    "zh-TW": "設定格式",
    "en": "Config format"
  },
  "settings.proxy.resInvalid": {
    "zh-CN": "❌ 无效",
    "zh-TW": "❌ 無效",
    "en": "❌ Invalid"
  },
  "settings.proxy.resModel": {
    "zh-CN": "模型请求",
    "zh-TW": "模型請求",
    "en": "Model request"
  },
  "settings.proxy.resNet": {
    "zh-CN": "公网连通",
    "zh-TW": "公網連通",
    "en": "Internet"
  },
  "settings.proxy.resOffline": {
    "zh-CN": "⚠️ 无法访问公网，可能无境外连通",
    "zh-TW": "⚠️ 無法存取公網，可能無境外連通",
    "en": "⚠️ Public internet unreachable"
  },
  "settings.proxy.resOnline": {
    "zh-CN": "✅ 可访问",
    "zh-TW": "✅ 可存取",
    "en": "✅ Reachable"
  },
  "settings.proxy.resPending": {
    "zh-CN": "待通过真实在线会话分层标定验证",
    "zh-TW": "待透過真實線上會話分層標定驗證",
    "en": "Pending live chat verification"
  },
  "settings.proxy.resPort": {
    "zh-CN": "本地端口",
    "zh-TW": "本機連接埠",
    "en": "Local port"
  },
  "settings.proxy.resReachable": {
    "zh-CN": "✅ 可连接",
    "zh-TW": "✅ 可連線",
    "en": "✅ Reachable"
  },
  "settings.proxy.resUnreachable": {
    "zh-CN": "❌ 无法连接",
    "zh-TW": "❌ 無法連線",
    "en": "❌ Unreachable"
  },
  "settings.proxy.resValid": {
    "zh-CN": "✅ 合法",
    "zh-TW": "✅ 合法",
    "en": "✅ Valid"
  },
  "settings.proxy.statusLabel": {
    "zh-CN": "代理直连配置与状态",
    "zh-TW": "代理直連設定與狀態",
    "en": "Proxy configuration & status"
  },
  "settings.proxy.testBtn": {
    "zh-CN": "🔍 测试代理连通性",
    "zh-TW": "🔍 測試代理連通性",
    "en": "🔍 Test Proxy Connectivity"
  },
  "settings.proxy.testErr": {
    "zh-CN": "❌ 测试异常: {err}",
    "zh-TW": "❌ 測試異常: {err}",
    "en": "❌ Test error: {err}"
  },
  "settings.proxy.testFail": {
    "zh-CN": "❌ 测试失败: {err}",
    "zh-TW": "❌ 測試失敗: {err}",
    "en": "❌ Test failed: {err}"
  },
  "settings.proxy.testing": {
    "zh-CN": "正在测试…",
    "zh-TW": "正在測試…",
    "en": "Testing…"
  },
  "settings.proxy.testingDetail": {
    "zh-CN": "正在发起本地与网络连通性测试…",
    "zh-TW": "正在發起本機與網路連通性測試…",
    "en": "Running local & network connectivity test…"
  },
  "settings.proxy.title": {
    "zh-CN": "🌐 免 TUN 网络直连与本地代理",
    "zh-TW": "🌐 免 TUN 網路直連與本機代理",
    "en": "🌐 TUN-free Local Proxy"
  },
  "settings.proxy.urlLabel": {
    "zh-CN": "本地代理地址，如 http://127.0.0.1:7897：",
    "zh-TW": "本機代理位址，如 http://127.0.0.1:7897：",
    "en": "Local proxy URL, e.g. http://127.0.0.1:7897:"
  },
  "sidebarAccount.addAccount": {
    "zh-CN": "添加账号",
    "zh-TW": "新增帳號",
    "en": "Add Account"
  },
  "sidebarAccount.alreadyActive": {
    "zh-CN": "该账号已是当前生效账号",
    "zh-TW": "此帳號已是當前生效帳號",
    "en": "This account is already active"
  },
  "sidebarAccount.busyBlocked": {
    "zh-CN": "已有账号操作进行中，请稍候",
    "zh-TW": "已有帳號操作進行中，請稍候",
    "en": "Another account operation is in progress"
  },
  "sidebarAccount.clickToSignIn": {
    "zh-CN": "点击打开账号与设置菜单",
    "zh-TW": "點擊開啟帳號與設定選單",
    "en": "Open account and settings menu"
  },
  "sidebarAccount.emptyAccounts": {
    "zh-CN": "暂无已登记账号，请点击添加账号登录",
    "zh-TW": "暫無已登記帳號，請點擊新增帳號登入",
    "en": "No accounts yet; click Add Account to sign in"
  },
  "sidebarAccount.loginCancelled": {
    "zh-CN": "已取消添加账号，当前账号状态保持不变",
    "zh-TW": "已取消新增帳號，目前帳號狀態維持不變",
    "en": "Add account cancelled; active account unchanged"
  },
  "sidebarAccount.loginWaiting": {
    "zh-CN": "已发起官方登录，完成认证并核实身份后将自动更新",
    "zh-TW": "已發起官方登入，完成驗證並核實身分後將自動更新",
    "en": "Official sign-in started; list updates after host identity verification"
  },
  "sidebarAccount.openProfileHome": {
    "zh-CN": "查看个人用量主页",
    "zh-TW": "檢視個人用量主頁",
    "en": "View Token Usage Profile"
  },
  "sidebarAccount.planUnknown": {
    "zh-CN": "套餐未知",
    "zh-TW": "方案未知",
    "en": "Plan Unknown"
  },
  "sidebarAccount.profileHomeMenu": {
    "zh-CN": "个人用量主页",
    "zh-TW": "個人用量主頁",
    "en": "Token Usage Profile"
  },
  "sidebarAccount.quickSwitch": {
    "zh-CN": "快捷切号",
    "zh-TW": "快速切號",
    "en": "Quick Switch"
  },
  "sidebarAccount.refreshActive": {
    "zh-CN": "刷新当前账号",
    "zh-TW": "重新整理目前帳號",
    "en": "Refresh Active"
  },
  "sidebarAccount.refreshDone": {
    "zh-CN": "当前账号配额已更新",
    "zh-TW": "目前帳號配額已更新",
    "en": "Active account quota updated"
  },
  "sidebarAccount.refreshing": {
    "zh-CN": "正在刷新当前账号配额…",
    "zh-TW": "正在重新整理目前帳號配額…",
    "en": "Refreshing active quota…"
  },
  "sidebarAccount.settings": {
    "zh-CN": "设置",
    "zh-TW": "設定",
    "en": "Settings"
  },
  "sidebarAccount.suspendedSwitchBlocked": {
    "zh-CN": "该账号已标为服务停用，请在账号与额度页查看官方支持指引",
    "zh-TW": "此帳號已標為服務停用，請於帳號與額度頁檢視官方支援指引",
    "en": "Account is suspended; check official support in Accounts and Quota"
  },
  "sidebarAccount.switchConfirmBtn": {
    "zh-CN": "确认切换",
    "zh-TW": "確認切換",
    "en": "Switch Now"
  },
  "sidebarAccount.switchConfirmText": {
    "zh-CN": "确认从 {from} 切换至 {to} 吗",
    "zh-TW": "確認從 {from} 切換至 {to} 嗎",
    "en": "Switch active account from {from} to {to}"
  },
  "sidebarAccount.switchingWait": {
    "zh-CN": "正在提交切号并等待宿主身份确认…",
    "zh-TW": "正在提交切號並等待宿主身分確認…",
    "en": "Switching and awaiting host identity confirmation…"
  },
  "sidebarAccount.triggerAria": {
    "zh-CN": "当前账号菜单",
    "zh-TW": "目前帳號選單",
    "en": "Current account menu"
  },
  "sidebarAccount.unsigned": {
    "zh-CN": "未识别当前账号",
    "zh-TW": "未識別目前帳號",
    "en": "Account Unresolved"
  },
  "tab.accounts": {
    "zh-CN": "账号与共享池",
    "zh-TW": "帳號與共享池",
    "en": "Accounts & Pools"
  },
  "update.applyNow": {
    "zh-CN": "立即更新",
    "zh-TW": "立即更新",
    "en": "Update Now"
  },
  "update.btnRetry": {
    "zh-CN": "重试更新",
    "zh-TW": "重試更新",
    "en": "Retry Update"
  },
  "update.checkingTitle": {
    "zh-CN": "🔄 检查更新中",
    "zh-TW": "🔄 檢查更新中",
    "en": "🔄 Checking for Updates"
  },
  "update.connecting": {
    "zh-CN": "正在连接 GitHub 检测最新版本…",
    "zh-TW": "正在連接 GitHub 檢測最新版本…",
    "en": "Connecting to GitHub to check for updates…"
  },
  "update.defaultNotes": {
    "zh-CN": "性能优化与体验改进",
    "zh-TW": "效能最佳化與體驗改進",
    "en": "Performance and usability improvements"
  },
  "update.doneDisk": {
    "zh-CN": "已成功完成 {ver} 磁盘更新，需完全重启 Antigravity 后生效。",
    "zh-TW": "已成功完成 {ver} 磁碟更新，需完全重啟 Antigravity 後生效。",
    "en": "Disk update to {ver} complete. Restart Antigravity to apply."
  },
  "update.doneHotFull": {
    "zh-CN": "已成功在线更新至 {ver}。前端界面与新版后台服务已免重启热加载并完成接口核验。",
    "zh-TW": "已成功線上更新至 {ver}。前端介面與新版後台服務已免重啟熱載入並完成介面核驗。",
    "en": "Updated to {ver}. Both UI and backend service hot-reloaded and verified without restart."
  },
  "update.doneLiveSynced": {
    "zh-CN": "{ver} 已下载并暂存至免改盘更新目录。下次启动 watch 或运行 node cli.js live 重新挂载后生效。",
    "zh-TW": "{ver} 已下載並暫存至免改盤更新目錄。下次啟動 watch 或執行 node cli.js live 重新掛載後生效。",
    "en": "{ver} downloaded and staged for patch-free mode. Re-attach via watch or node cli.js live to activate."
  },
  "update.downloading": {
    "zh-CN": "正在下载安装包并校验 SHA-256...",
    "zh-TW": "正在下載安裝套件並校驗 SHA-256...",
    "en": "Downloading package and verifying SHA-256…"
  },
  "update.failStatus": {
    "zh-CN": "✖ 更新失败: {err}",
    "zh-TW": "✖ 更新失敗: {err}",
    "en": "✖ Update failed: {err}"
  },
  "update.foundBody": {
    "zh-CN": "发现新版本 {ver}！\n\n更新说明：\n{notes}",
    "zh-TW": "發現新版本 {ver}！\n\n更新說明：\n{notes}",
    "en": "Version {ver} is available!\n\nRelease notes:\n{notes}"
  },
  "update.latestBody": {
    "zh-CN": "当前已是最新版本 ({ver})。已通过 GitHub Releases 确认。",
    "zh-TW": "目前已是最新版本 ({ver})。已透過 GitHub Releases 確認。",
    "en": "You are on the latest version ({ver}), verified via GitHub Releases."
  },
  "update.restartBtn": {
    "zh-CN": "重启客户端",
    "zh-TW": "重新啟動用戶端",
    "en": "Restart Client"
  },
  "update.unavailableBody": {
    "zh-CN": "当前环境未提供更新桥接接口（如纯前端调试或免安装热挂载模式），无法在线检查更新。请前往 GitHub Releases 页面查看最新发布。",
    "zh-TW": "目前環境未提供更新橋接介面（如純前端除錯或免安裝熱掛載模式），無法線上檢查更新。請前往 GitHub Releases 頁面查看最新發布。",
    "en": "Update bridge unavailable in this mode. Check GitHub Releases for the latest version."
  },
  "update.viewRelease": {
    "zh-CN": "查看发布页",
    "zh-TW": "查看版本發布頁",
    "en": "Release Notes"
  },
  "accountsPage.secClientPrefs": {
    "zh-CN": "插件更新、汉化、代理与卸载",
    "zh-TW": "外掛更新、漢化、代理與卸載",
    "en": "Updates, Localization, Proxy & Uninstall"
  },
  "accountsPage.chineseTitle": {
    "zh-CN": "客户端简体中文汉化",
    "zh-TW": "用戶端簡體中文漢化",
    "en": "Simplified Chinese UI"
  },
  "accountsPage.chineseDesc": {
    "zh-CN": "仅翻译界面文案，不改写 Antigravity 品牌名与窗口标题；切换后需重启客户端生效",
    "zh-TW": "僅翻譯介面文案，不改寫 Antigravity 品牌名與視窗標題；切換後需重啟用戶端生效",
    "en": "Translates UI labels only without rewriting brand names or window title; restart required"
  },
  "accountsPage.proxyTitle": {
    "zh-CN": "免 TUN 本地代理",
    "zh-TW": "免 TUN 本機代理",
    "en": "No-TUN Local Proxy"
  },
  "accountsPage.proxyDesc": {
    "zh-CN": "为 Antigravity 进程与账号登录/额度请求注入 HTTP 或 SOCKS5 本地代理；修改后需重启客户端生效",
    "zh-TW": "為 Antigravity 處理程序與帳號登入/額度請求注入 HTTP 或 SOCKS5 本機代理；修改後需重啟用戶端生效",
    "en": "Routes Antigravity and account/quota requests through an HTTP or SOCKS5 local proxy; restart required"
  },
  "accountsPage.proxyUrlTitle": {
    "zh-CN": "代理地址",
    "zh-TW": "代理位址",
    "en": "Proxy URL"
  },
  "accountsPage.proxyUrlDesc": {
    "zh-CN": "例如 http://127.0.0.1:7890 或 socks5://127.0.0.1:7897",
    "zh-TW": "例如 http://127.0.0.1:7890 或 socks5://127.0.0.1:7897",
    "en": "e.g. http://127.0.0.1:7890 or socks5://127.0.0.1:7897"
  },
  "accountsPage.proxyTestBtn": {
    "zh-CN": "测试",
    "zh-TW": "測試",
    "en": "Test"
  },
  "accountsPage.proxySaveBtn": {
    "zh-CN": "保存",
    "zh-TW": "儲存",
    "en": "Save"
  },
  "accountsPage.restartPendingTitle": {
    "zh-CN": "有设置待重启生效",
    "zh-TW": "有設定待重啟生效",
    "en": "Restart required to apply changes"
  },
  "accountsPage.restartPendingDesc": {
    "zh-CN": "汉化或代理配置已写入 modules.json，重启 Antigravity 后生效",
    "zh-TW": "漢化或代理設定已寫入 modules.json，重啟 Antigravity 後生效",
    "en": "Changes are saved to modules.json and take effect after restarting Antigravity"
  },
  "accountsPage.restartNowBtn": {
    "zh-CN": "立即重启",
    "zh-TW": "立即重啟",
    "en": "Restart Now"
  },
  "accountsPage.pendingRestartBadge": {
    "zh-CN": "待重启",
    "zh-TW": "待重啟",
    "en": "Restart pending"
  },
  "accountsPage.updateTitle": {
    "zh-CN": "插件一键更新",
    "zh-TW": "外掛一鍵更新",
    "en": "One-Click Plugin Update"
  },
  "accountsPage.updateDesc": {
    "zh-CN": "自动关闭客户端、写入最新版本并重启，无需手动退出或重跑 install.bat",
    "zh-TW": "自動關閉用戶端、寫入最新版本並重啟，無需手動退出或重跑 install.bat",
    "en": "Closes Antigravity, applies the latest version to app.asar, and relaunches automatically"
  },
  "accountsPage.updateCheckBtn": {
    "zh-CN": "检查更新",
    "zh-TW": "檢查更新",
    "en": "Check Updates"
  },
  "accountsPage.updateApplyBtn": {
    "zh-CN": "一键更新并重启",
    "zh-TW": "一鍵更新並重啟",
    "en": "Update & Restart"
  },
  "accountsPage.updateApplyLocalBtn": {
    "zh-CN": "应用本地更新并重启",
    "zh-TW": "套用本機更新並重啟",
    "en": "Apply Local Update"
  },
  "accountsPage.uninstallTitle": {
    "zh-CN": "卸载并还原原版",
    "zh-TW": "卸載並還原原版",
    "en": "Uninstall & Restore Vanilla"
  },
  "accountsPage.uninstallDesc": {
    "zh-CN": "从备份无损恢复原版 Antigravity 并自动重启；本地已保存的账号和配置不会删除",
    "zh-TW": "從備份無損恢復原版 Antigravity 並自動重啟；本機已儲存的帳號和設定不會刪除",
    "en": "Restores vanilla Antigravity from backup and relaunches; saved accounts and configs are preserved"
  },
  "accountsPage.uninstallBtn": {
    "zh-CN": "一键卸载还原",
    "zh-TW": "一鍵卸載還原",
    "en": "Uninstall & Restore"
  },
  "accountsPage.uninstallConfirmTitle": {
    "zh-CN": "确认卸载插件并还原原版 Antigravity？",
    "zh-TW": "確認卸載外掛並還原原版 Antigravity？",
    "en": "Uninstall plugin and restore vanilla Antigravity?"
  },
  "accountsPage.uninstallConfirmBody": {
    "zh-CN": "将自动关闭当前 Antigravity，用备份无损还原 app.asar 并重新打开纯净原版客户端。本地保存的账号（accounts_v1.json）与配置文件会保留，不会删除。",
    "zh-TW": "將自動關閉目前 Antigravity，用備份無損還原 app.asar 並重新開啟純淨原版用戶端。本機儲存的帳號（accounts_v1.json）與設定檔會保留，不會刪除。",
    "en": "Antigravity will close, restore app.asar cleanly from backup, and relaunch vanilla Antigravity. Saved accounts (accounts_v1.json) and settings remain intact."
  },
  "accountsPage.uninstallConfirmOk": {
    "zh-CN": "确认卸载并重启",
    "zh-TW": "確認卸載並重啟",
    "en": "Uninstall & Restart"
  },
  "accountsPage.guardTitle": {
    "zh-CN": "桌面端更新后自动恢复",
    "zh-TW": "桌面端更新後自動恢復",
    "en": "Auto-Recover After Desktop Update"
  },
  "accountsPage.guardDesc": {
    "zh-CN": "默认关闭，零常驻内存。开启后每 10 分钟静默检测一次 app.asar，若官方更新覆盖补丁，将在 Antigravity 退出后自动无损重装；卸载插件时自动注销",
    "zh-TW": "預設關閉，零常駐記憶體。開啟後每 10 分鐘靜默檢測一次 app.asar，若官方更新覆蓋補丁，將於 Antigravity 結束後自動無損重裝；卸載外掛時自動註銷",
    "en": "Off by default, zero idle RAM. Checks app.asar silently every 10 min and auto-reinstalls after Antigravity exits if an official update overwrote it; auto-disabled on uninstall"
  },
  "accountsPage.guardCheckBtn": {
    "zh-CN": "立即检查",
    "zh-TW": "立即檢查",
    "en": "Check Now"
  },
  "accountsPage.guardStateOn": {
    "zh-CN": "已开启",
    "zh-TW": "已開啟",
    "en": "Active"
  },
  "accountsPage.guardStateOff": {
    "zh-CN": "默认关闭",
    "zh-TW": "預設關閉",
    "en": "Off"
  },
  "accountsPage.guardStateWaiting": {
    "zh-CN": "待退出恢复",
    "zh-TW": "待結束恢復",
    "en": "Pending Exit"
  },
  "accountsPage.quickHiddenTag": {
    "zh-CN": "快捷切号已隐藏",
    "zh-TW": "快捷切換已隱藏",
    "en": "Hidden in Switcher"
  },
  "accountsPage.hideFromQuickBtn": {
    "zh-CN": "从快捷切号隐藏（保留凭据）",
    "zh-TW": "從快捷切換隱藏（保留憑證）",
    "en": "Hide from quick switcher (keep credentials)"
  },
  "accountsPage.showInQuickBtn": {
    "zh-CN": "恢复显示到快捷切号",
    "zh-TW": "恢復顯示至快捷切換",
    "en": "Show in quick switcher"
  }
};

const BACKEND_EXACT_TRANSLATIONS = {
  "宿主暂不支持重启": {
    "zh-TW": "宿主暫不支援重新啟動",
    "en": "Host restart is not supported"
  },
  "本地代理响应异常或目标不可达": {
    "zh-TW": "本機代理回應異常或目標不可達",
    "en": "Local proxy error or target unreachable"
  },
  "代理状态检查失败": {
    "zh-TW": "代理狀態檢查失敗",
    "en": "Failed to inspect proxy status"
  },
  "完整重启 Antigravity 后启用附件扫描": {
    "zh-TW": "完整重新啟動 Antigravity 後啟用附件掃描",
    "en": "Fully restart Antigravity to enable attachment scanning"
  },
  "仅支持 Windows 平台重启后台语言服务": {
    "zh-TW": "僅支援 Windows 平台重啟後台語言服務",
    "en": "Language server restart is only supported on Windows"
  },
  "缺少与当前版本匹配的原始字节记录或备份，无法安全切换回默认状态（已阻止盲写）。": {
    "zh-TW": "缺少與目前版本相符的原始位元組記錄或備份，無法安全切換回預設狀態（已阻止盲寫）。",
    "en": "Missing matching original byte record or backup; safe restore aborted"
  },
  "当前客户端磁盘 ASAR 未注入免 TUN 代理组件（或组件不完整）。由于客户端正在运行受系统文件保护，请完全退出 Antigravity 客户端后，在安装包目录运行 install.bat 完成注入。": {
    "zh-TW": "目前用戶端磁碟 ASAR 尚未注入免 TUN 代理元件（或元件不完整）。由於用戶端執行中受系統檔案保護，請完全結束 Antigravity 用戶端後，在安裝包目錄執行 install.bat 完成注入。",
    "en": "TUN-free proxy module is missing or incomplete in Antigravity app.asar. Because the running client locks its files, completely quit Antigravity and run install.bat from the package directory."
  },
  "模块未注入，配置保持关闭": {
    "zh-TW": "模組未注入，設定維持關閉",
    "en": "Module not injected; setting kept off"
  },
  "已更新并保存设置，重启客户端后生效": {
    "zh-TW": "已更新並儲存設定，重啟用戶端後生效",
    "en": "Settings saved; restart Antigravity to take effect"
  },
  "已保存品牌标题设置，重启客户端后生效": {
    "zh-TW": "已儲存品牌標題設定，重啟用戶端後生效",
    "en": "Brand title setting saved; restart Antigravity to take effect"
  },
  "已关闭配置，重启客户端后生效": {
    "zh-TW": "已關閉設定，重啟用戶端後生效",
    "en": "Setting disabled; restart Antigravity to take effect"
  },
  "代理地址为空或格式无效": {
    "zh-TW": "代理位址為空或格式無效",
    "en": "Proxy URL is empty or invalid"
  },
  "代理端口可连接，但外网访问无响应，可能节点异常或未接通公网": {
    "zh-TW": "代理連接埠可連線，但外網存取無回應，可能節點異常或未連通公網",
    "en": "Local proxy port is reachable, but public internet test timed out"
  },
  "不支持的代理协议": {
    "zh-TW": "不支援的代理通訊協定",
    "en": "Unsupported proxy protocol"
  },
  "代理地址格式错误": {
    "zh-TW": "代理位址格式錯誤",
    "en": "Invalid proxy URL format"
  },
  "本地代理端口检测异常": {
    "zh-TW": "本機代理連接埠檢測異常",
    "en": "Local proxy port check error"
  }
};

let currentPanelLanguage = 'zh-CN';

function detectInitialPanelLanguage() {
  try {
    const cfg = (typeof window !== 'undefined' && window.__AGY_I18N_CONFIG__) || null;
    if (cfg && cfg.enabled === false && cfg.language === 'en') return 'en';
    const raw = String(cfg?.language || (typeof navigator !== 'undefined' ? navigator.language : 'zh-CN') || 'zh-CN');
    if (/^zh[-_](tw|hk|mo|hant)/i.test(raw)) return 'zh-TW';
    if (/^zh/i.test(raw)) return 'zh-CN';
    return 'en';
  } catch {
    return 'zh-CN';
  }
}

function t(key, vars = null) {
  const entry = PANEL_I18N[key];
  let out = entry
    ? (entry[currentPanelLanguage] ?? entry['zh-CN'] ?? entry.en ?? key)
    : key;
  if (typeof out !== 'string') out = String(out ?? key);
  if (vars && typeof vars === 'object') {
    for (const [vk, vv] of Object.entries(vars)) {
      out = out.split('{' + vk + '}').join(String(vv ?? ''));
    }
  }
  return out;
}

function translateBackendText(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  if (currentPanelLanguage === 'zh-CN') return str;
  const hit = BACKEND_EXACT_TRANSLATIONS[str];
  if (hit && typeof hit[currentPanelLanguage] === 'string') return hit[currentPanelLanguage];
  return str;
}

function applyStaticPanelTranslations(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  try {
    for (const el of Array.from(root.querySelectorAll('[data-i18n]') || [])) {
      const k = el.getAttribute('data-i18n');
      if (k && PANEL_I18N[k]) el.textContent = t(k);
    }
    for (const el of Array.from(root.querySelectorAll('[data-i18n-placeholder]') || [])) {
      const k = el.getAttribute('data-i18n-placeholder');
      if (k && PANEL_I18N[k]) el.setAttribute('placeholder', t(k));
    }
    for (const el of Array.from(root.querySelectorAll('[data-i18n-title]') || [])) {
      const k = el.getAttribute('data-i18n-title');
      if (k && PANEL_I18N[k]) el.setAttribute('title', t(k));
    }
  } catch { }
}
