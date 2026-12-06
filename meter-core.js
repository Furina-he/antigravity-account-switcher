'use strict';

/**
 * Antigravity Account Switcher — 纯配额与套餐解析核心 (meter-core.js)
 * 同步自 antigravity-context-viewer v0.9.9 配额解析逻辑，剥离 Token 账本、费用与热力图。
 */
(function (root) {
  const MODEL_USAGE_ID_FALLBACK_LABELS = {
    'gemini-flash-worker-agy': 'Gemini 4 Hydrogen (Orchestrator)',
    'model_placeholder_m669': 'Gemini 4 Hydrogen (Orchestrator)',
    'placeholder-m669': 'Gemini 4 Hydrogen (Orchestrator)',
    'm669': 'Gemini 4 Hydrogen (Orchestrator)',
    'model_placeholder_m667': 'Orchestrator (Carbon)',
    'placeholder-m667': 'Orchestrator (Carbon)',
    'm667': 'Orchestrator (Carbon)',
    'model_placeholder_m681': 'Orchestrator (Argon)',
    'placeholder-m681': 'Orchestrator (Argon)',
    'm681': 'Orchestrator (Argon)',
    'model_placeholder_m668': 'Orchestrator (Argon)',
    'placeholder-m668': 'Orchestrator (Argon)',
    'm668': 'Orchestrator (Argon)',
    'model_placeholder_m670': 'Gemini 4 Carbon',
    'placeholder-m670': 'Gemini 4 Carbon',
    'm670': 'Gemini 4 Carbon',
    'gemini-4-hydrogen-sonar': 'Gemini 4 Hydrogen',
    'model_placeholder_m578': 'Gemini 4 Hydrogen',
    'm578': 'Gemini 4 Hydrogen',
    'gemini-4-hydrogen-tiered-high': 'Gemini 4 Hydrogen (High)',
    'model_placeholder_m530': 'Gemini 4 Hydrogen (High)',
    'm530': 'Gemini 4 Hydrogen (High)',
    'gemini-4-hydrogen-tiered-xhigh': 'Gemini 4 Hydrogen (XHigh)',
    'model_placeholder_m531': 'Gemini 4 Hydrogen (XHigh)',
    'm531': 'Gemini 4 Hydrogen (XHigh)',
    'model_placeholder_m525': 'Gemini 4 Hydrogen (High)',
    'm525': 'Gemini 4 Hydrogen (High)',
    'model_placeholder_m526': 'Gemini 4 Hydrogen (Medium)',
    'm526': 'Gemini 4 Hydrogen (Medium)',
    'model_placeholder_m527': 'Gemini 4 Hydrogen (Low)',
    'm527': 'Gemini 4 Hydrogen (Low)',
    'model_placeholder_m528': 'Gemini 4 Hydrogen (XHigh)',
    'm528': 'Gemini 4 Hydrogen (XHigh)',
    'model_placeholder_m532': 'Gemini 4 Neon (High)',
    'placeholder-m532': 'Gemini 4 Neon (High)',
    'm532': 'Gemini 4 Neon (High)',
    'model_placeholder_m533': 'Gemini 4 Neon (Medium)',
    'placeholder-m533': 'Gemini 4 Neon (Medium)',
    'm533': 'Gemini 4 Neon (Medium)',
    'model_placeholder_m534': 'Gemini 4 Neon (Low)',
    'placeholder-m534': 'Gemini 4 Neon (Low)',
    'm534': 'Gemini 4 Neon (Low)',
    'model_placeholder_m535': 'Gemini 4 Neon (XHigh)',
    'placeholder-m535': 'Gemini 4 Neon (XHigh)',
    'm535': 'Gemini 4 Neon (XHigh)',
    'model_placeholder_m537': 'Orchestrator (Neon)',
    'placeholder-m537': 'Orchestrator (Neon)',
    'm537': 'Orchestrator (Neon)',
    'model_placeholder_m417': 'Gemini 4 Argon (High)',
    'm417': 'Gemini 4 Argon (High)',
    'model_placeholder_m418': 'Gemini 4 Argon (Medium)',
    'm418': 'Gemini 4 Argon (Medium)',
    'model_placeholder_m419': 'Gemini 4 Argon (Low)',
    'm419': 'Gemini 4 Argon (Low)',
    'model_placeholder_m427': 'Gemini 4 Carbon (High)',
    'm427': 'Gemini 4 Carbon (High)',
    'model_placeholder_m437': 'Gemini 4 Carbon (Medium)',
    'm437': 'Gemini 4 Carbon (Medium)',
    'model_placeholder_m438': 'Gemini 4 Carbon (Low)',
    'm438': 'Gemini 4 Carbon (Low)',
    'gemini-3.8-flash-tiered': 'Gemini 3.8 Flash',
    'model_placeholder_m322': 'Gemini 3.8 Flash',
    'm322': 'Gemini 3.8 Flash',
    'model_placeholder_m318': 'Gemini 3.8 Flash (High)',
    'm318': 'Gemini 3.8 Flash (High)',
    'model_placeholder_m319': 'Gemini 3.8 Flash (Medium)',
    'm319': 'Gemini 3.8 Flash (Medium)',
    'model_placeholder_m320': 'Gemini 3.8 Flash (Low)',
    'm320': 'Gemini 3.8 Flash (Low)',
    'model_placeholder_m400': 'Claude Opus 5.5 (Low)',
    'm400': 'Claude Opus 5.5 (Low)',
    'model_placeholder_m401': 'Claude Opus 5.5 (Medium)',
    'm401': 'Claude Opus 5.5 (Medium)',
    'model_placeholder_m402': 'Claude Opus 5.5 (High)',
    'm402': 'Claude Opus 5.5 (High)',
    'model_placeholder_m403': 'Claude Sonnet 5.5 (Low)',
    'm403': 'Claude Sonnet 5.5 (Low)',
    'model_placeholder_m404': 'Claude Sonnet 5.5 (Medium)',
    'm404': 'Claude Sonnet 5.5 (Medium)',
    'model_placeholder_m405': 'Claude Sonnet 5.5 (High)',
    'm405': 'Claude Sonnet 5.5 (High)',
    'model_placeholder_m198': 'Gemini 3.5 Flash-Lite',
    'm198': 'Gemini 3.5 Flash-Lite',
    'gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite',
    'model_placeholder_m50': 'Gemini 3.1 Flash-Lite',
    'm50': 'Gemini 3.1 Flash-Lite',
    'gemini-3-flash': 'Gemini 3 Flash',
    'model_placeholder_m18': 'Gemini 3 Flash',
    'm18': 'Gemini 3 Flash'
  };

  function buildLookupKeysForModel(val) {
    const clean = String(val || '').trim().toLowerCase();
    if (!clean) return [];
    const stripped = clean.replace(/^model_/, '');
    const keys = [clean, stripped];
    const mPh = stripped.match(/placeholder[_-]?(m\d+)$/);
    if (mPh) keys.push(`model_placeholder_${mPh[1]}`, `placeholder-${mPh[1]}`, mPh[1]);
    return Array.from(new Set(keys));
  }

  function getModelPoolKey(raw, extraHint = '') {
    if (!raw && !extraHint) return 'unknown';
    const rawParts = (raw && typeof raw === 'object')
      ? [raw.modelExactId, raw.modelId, raw.model, raw.label, raw.modelDisplayName, raw.modelLabel, raw.responseModel, raw.modelOrAlias?.model, raw.poolKey, extraHint]
      : [raw, extraHint];
    const tokens = rawParts.filter(v => typeof v === 'string' && v.trim()).map(v => v.trim());
    if (!tokens.length) return 'unknown';
    const expanded = [...tokens];
    for (const tok of tokens) {
      for (const lk of buildLookupKeysForModel(tok)) {
        const mapped = MODEL_USAGE_ID_FALLBACK_LABELS[lk];
        if (mapped) {
          expanded.push(mapped);
          break;
        }
      }
    }
    const s = expanded.join(' ').toLowerCase().trim();
    if (!s) return 'unknown';
    if (s.includes('carbon') || s.includes('gemini-4-carbon') || s.includes('m670')) {
      return 'gemini-4-carbon';
    }
    // 优先匹配 Argon / Orchestrator (Argon)，允许裸 gemini-pro-orchestrator 与已知变体但不吞并未知后缀
    if (s.includes('argon') || s.includes('gemini-4-argon') || s.includes('m668') || /\bgemini-pro-orchestrator(?:-(?:argon|g1(?:-pro)?))?(?![a-z0-9-])/.test(s)) {
      return 'gemini-4-argon';
    }
    if (s.includes('neon') || s.includes('gemini-4-neon')) {
      return 'gemini-4-neon';
    }
    if (s.includes('hydrogen') || s.includes('gemini-4-hydrogen')) {
      return 'gemini-4-hydrogen';
    }
    if (s.includes('flash') || s.includes('gemini-3.8-flash') || s.includes('gemini-3-flash') || s.includes('gemini-2.5-flash')) {
      return 'gemini-3.8-flash';
    }
    if (s.includes('pro') && (s.includes('gemini-3') || s.includes('gemini-4') || s.includes('high') || s.includes('low'))) {
      return 'gemini-4-hydrogen';
    }
    if (s.includes('opus') || s.includes('claude-opus')) return 'claude-opus-5-5';
    if (s.includes('sonnet') || s.includes('claude-sonnet')) return 'claude-sonnet-5-5';
    if (s.includes('claude')) return 'claude-sonnet-5-5';
    if (s.includes('gpt-oss') || s.includes('gpt')) return 'gpt-oss-120b';
    return s.replace(/[^a-z0-9_-]/g, '') || 'unknown';
  }

  function getSharedQuotaGroupKey(raw, extraHint = '') {
    const pk = getModelPoolKey(raw, extraHint);
    if (pk === 'gemini-4-neon' || pk === 'gemini-4-hydrogen' || pk === 'gemini-3.8-flash') return 'shared_gemini_main';
    if (pk === 'claude-opus-5-5' || pk === 'claude-sonnet-5-5' || pk === 'gpt-oss-120b') return 'shared_3p_pool';
    if (pk === 'gemini-4-argon') return 'shared_gemini_argon';
    if (pk === 'gemini-4-carbon') return 'shared_gemini_carbon';
    return pk && pk !== 'unknown' ? `shared_${pk}` : 'unknown';
  }

  function formatLocalDateStr(dt) {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  function formatResetTimeZh(isoStr) {
    if (!isoStr) return '';
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return String(isoStr);
      const m = d.getMonth() + 1;
      const day = d.getDate();
      const h = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return `${m}月${day}日 ${h}:${min}`;
    } catch {
      return String(isoStr);
    }
  }

  function parseQuotaFraction(rawQuota, options = {}) {
    if (!rawQuota || typeof rawQuota !== 'object') {
      return { fraction: null, hasValue: false, isExhausted: false, source: 'missing' };
    }
    const candidates = [
      rawQuota.remainingFraction,
      rawQuota.remaining_fraction,
      rawQuota.fraction
    ];
    for (const c of candidates) {
      if (typeof c === 'number' && Number.isFinite(c)) {
        const clamped = Math.max(0, Math.min(1, c));
        return {
          fraction: clamped,
          hasValue: true,
          isExhausted: clamped === 0,
          source: 'fraction'
        };
      }
    }
    const amtCandidates = [rawQuota.remainingAmount, rawQuota.remaining_amount, rawQuota.remaining];
    for (const rawAmt of amtCandidates) {
      if (rawAmt === undefined || rawAmt === null || rawAmt === '') continue;
      // Protobuf int64 在 protojson 中常序列化为十进制数字字符串
      const amt = typeof rawAmt === 'number'
        ? rawAmt
        : (typeof rawAmt === 'string' && /^-?\d+(\.\d+)?$/.test(rawAmt.trim()) ? Number(rawAmt.trim()) : NaN);
      if (Number.isFinite(amt)) {
        if (amt <= 0) {
          return { fraction: 0, hasValue: true, isExhausted: true, source: 'amount_zero' };
        }
        const rawTotal = rawQuota.limit ?? rawQuota.totalAmount ?? rawQuota.total ?? null;
        const total = rawTotal === null || rawTotal === undefined || rawTotal === '' ? NaN : Number(rawTotal);
        if (Number.isFinite(total) && total > 0) {
          const clamped = Math.max(0, Math.min(1, amt / total));
          return { fraction: clamped, hasValue: true, isExhausted: clamped === 0, source: 'amount_ratio' };
        }
        // 正余量但缺少可靠的额度总量依据时，返回未知比例而非强行换算或落入零额度耗尽
        return { fraction: null, hasValue: false, isExhausted: false, source: 'amount_without_total' };
      }
    }
    // 仅在有明确协议依据的消息（exa.codeium_common_pb.QuotaInfo，普通 proto3 float + json omitempty）中，
    // 若非不可用/已禁用且存在有效 resetTime、同时无其它冲突字段时，才将省略的 remainingFraction 按 0 耗尽处理；
    // 对于 QuotaSummaryBucket（oneof remaining）或未指明契约的任意缺字段响应，证据不足一律视为未知。
    const canInferProto3ScalarZero = options.schemaKind === 'codeium_quota_info' || options.allowProto3ZeroDefault === true;
    const isExplicitlyDisabled = Boolean(options.unavailable || rawQuota.disabled === true);
    const hasResetStr = typeof (rawQuota.resetTime || rawQuota.reset_time) === 'string'
      && String(rawQuota.resetTime || rawQuota.reset_time).trim().length > 0
      && !isNaN(Date.parse(rawQuota.resetTime || rawQuota.reset_time));
    if (canInferProto3ScalarZero && !isExplicitlyDisabled && hasResetStr) {
      return { fraction: 0, hasValue: true, isExhausted: true, source: 'proto3_zero_with_reset' };
    }
    return { fraction: null, hasValue: false, isExhausted: false, source: 'missing' };
  }

  function formatQuotaPercentText(fraction) {
    if (fraction === null || fraction === undefined || !Number.isFinite(Number(fraction))) return '未知';
    const f = Math.max(0, Math.min(1, Number(fraction)));
    if (f === 0) return '0%';
    const pct = f * 100;
    if (pct < 0.1) return '<0.1%';
    if (pct < 1) return `${pct.toFixed(1)}%`;
    if (pct > 10 && pct < 10.5) {
      const oneDec = pct.toFixed(1);
      if (oneDec !== '10.0') return `${oneDec}%`;
      return `${Number(pct.toFixed(2))}%`;
    }
    return `${Math.round(pct)}%`;
  }

  /**
   * 全插件可见周期缩写统一映射为 5H / 7D / 24H，保持内部 windowKey / windowShort 协议不变
   */
  function formatQuotaWindowDisplayTag(raw) {
    if (raw && typeof raw === 'object') {
      return formatQuotaWindowDisplayTag(raw.windowDisplay || raw.windowShort || raw.windowKey || raw.window || '');
    }
    const clean = String(raw || '').trim();
    if (!clean) return '';
    const low = clean.toLowerCase();
    if (low === '5h') return '5H';
    if (low === '7d' || low === 'weekly') return '7D';
    if (low === '24h' || low === 'daily') return '24H';
    if (/^\d+[hdw]$/i.test(clean)) return clean.toUpperCase();
    return clean;
  }

  function formatQuotaResetMeta(resetTimeIso, nowMs = Date.now()) {
    if (!resetTimeIso || typeof resetTimeIso !== 'string') {
      return {
        hasResetTime: false,
        resetTimeIso: null,
        resetAtMs: null,
        resetTimeText: null,
        countdownText: null,
        countdownMs: null,
        isResetPassed: false
      };
    }
    const parsedMs = Date.parse(resetTimeIso);
    if (!Number.isFinite(parsedMs)) {
      return {
        hasResetTime: false,
        resetTimeIso: null,
        resetAtMs: null,
        resetTimeText: null,
        countdownText: null,
        countdownMs: null,
        isResetPassed: false
      };
    }
    const d = new Date(parsedMs);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    const resetTimeText = `${mm}-${dd} ${hh}:${mi}`;
    const diffMs = parsedMs - nowMs;
    if (diffMs <= 0) {
      return {
        hasResetTime: true,
        resetTimeIso,
        resetAtMs: parsedMs,
        resetTimeText,
        countdownText: '已到重置时间 · 待确认',
        countdownMs: 0,
        isResetPassed: true
      };
    }
    // 与 Antigravity 官方客户端倒计时口径一致：>= 60s 时按分钟向下取整，避免边界差 1 分钟
    let countdownText;
    if (diffMs >= 60000) {
      const totalMins = Math.floor(diffMs / 60000);
      const days = Math.floor(totalMins / 1440);
      const hours = Math.floor((totalMins % 1440) / 60);
      const mins = totalMins % 60;
      if (days > 0) countdownText = `${days}天${hours}小时`;
      else if (hours > 0) countdownText = `${hours}小时${mins}分`;
      else countdownText = `${mins}分`;
    } else {
      const secs = Math.max(1, Math.ceil(diffMs / 1000));
      countdownText = `${secs}秒`;
    }
    return {
      hasResetTime: true,
      resetTimeIso,
      resetAtMs: parsedMs,
      resetTimeText,
      countdownText,
      countdownMs: diffMs,
      isResetPassed: false
    };
  }

  const DECORATIVE_BADGE_TAG_RE = /^(new|beta|preview|alpha|experimental|recommended|updated|hot|popular|最新|新建|预览|預覽|推荐|推薦)$/i;

  /**
   * 判断模型角标文本是否仅为装饰性标签，不能作为不可用或故障原因
   */
  function isDecorativeBadgeTagTitle(tagTitle) {
    return typeof tagTitle === 'string' && DECORATIVE_BADGE_TAG_RE.test(tagTitle.trim());
  }

  /**
   * 规范化模型装饰标签文案：将「新建」与 New 统一为 NEW，其余装饰标签保留去空白原文
   */
  function normalizeDecorativeBadgeTagTitle(tagTitle) {
    if (!isDecorativeBadgeTagTitle(tagTitle)) return null;
    const trimmed = String(tagTitle).trim();
    if (/^(?:new|新建)$/i.test(trimmed)) return 'NEW';
    return trimmed;
  }

  /**
   * 将账号套餐字段规范化为精确允许匹配的套餐标识集合，禁止宽泛子串误放行受限账号
   */
  function buildAllowedTierMatchSet(planStatus) {
    if (!planStatus || typeof planStatus !== 'object') return null;
    const rawTierKey = typeof planStatus.tierKey === 'string' ? planStatus.tierKey.trim().toLowerCase() : '';
    const rawTierId = typeof planStatus.tierId === 'string' ? planStatus.tierId.trim().toLowerCase() : '';
    const rawTeamsTier = typeof planStatus.teamsTier === 'string' ? planStatus.teamsTier.trim().toLowerCase() : '';

    // 套餐尚未识别且无任何具体层级标识时，不执行 allowedTiers 猜测拦截
    if (planStatus.status === 'unidentified' || ((!rawTierKey || rawTierKey === 'unknown') && !rawTierId && !rawTeamsTier)) {
      return null;
    }

    const tokens = new Set();
    if (rawTierId) tokens.add(rawTierId);
    if (rawTeamsTier) tokens.add(rawTeamsTier);
    if (rawTierKey && rawTierKey !== 'unknown' && rawTierKey !== 'custom') tokens.add(rawTierKey);

    const isUltraTier = rawTierKey === 'ultra' ||
      rawTierId === 'g1-ultra-tier' ||
      rawTeamsTier === 'teams_tier_pro_ultimate' ||
      rawTeamsTier === 'teams_tier_ultra';
    const isProTier = !isUltraTier && (
      rawTierKey === 'pro' ||
      rawTierId === 'g1-pro-tier' ||
      rawTeamsTier === 'teams_tier_pro'
    );
    const isPlusTier = rawTierKey === 'plus' ||
      rawTierId === 'g1-plus-tier' ||
      rawTeamsTier === 'teams_tier_plus';
    const isFreeTier = rawTierKey === 'free' ||
      rawTierId === 'free-tier' ||
      rawTeamsTier === 'teams_tier_free';

    if (isUltraTier) {
      // Ultra 账号向上覆盖 Ultimate，并兼容上游可能回传或缺失 TEAMS_TIER_PRO 的情况；不放行未声明的企业专享档位
      tokens.add('ultra');
      tokens.add('g1-ultra-tier');
      tokens.add('teams_tier_pro_ultimate');
      tokens.add('teams_tier_ultra');
      tokens.add('ultimate');
      tokens.add('teams_tier_pro');
      tokens.add('g1-pro-tier');
      tokens.add('pro');
    } else if (isProTier) {
      tokens.add('pro');
      tokens.add('g1-pro-tier');
      tokens.add('teams_tier_pro');
    } else if (isPlusTier) {
      tokens.add('plus');
      tokens.add('g1-plus-tier');
      tokens.add('teams_tier_plus');
    } else if (isFreeTier) {
      tokens.add('free');
      tokens.add('free-tier');
      tokens.add('teams_tier_free');
    }

    return tokens.size > 0 ? tokens : null;
  }

  function classifyModelQuotaAvailability(config, planStatus = null) {
    if (!config || typeof config !== 'object') {
      return { noPermission: false, unavailable: false, reason: null, noticeTitle: null, noticeText: null, decorativeBadgeTag: null };
    }
    const tagTitle = typeof config.tagTitle === 'string' ? config.tagTitle.trim() : '';
    const tagDesc = typeof config.tagDescription === 'string' ? config.tagDescription.trim() : '';
    const isTagUnavailable = /^(unavailable|disabled|不可用|无权限|無權限)$/i.test(tagTitle) || /unavailable|disabled|不可用|无权限|無權限/i.test(tagTitle);
    const isDecorativeBadgeTag = isDecorativeBadgeTagTitle(tagTitle);
    const decorativeBadgeTag = isDecorativeBadgeTag ? normalizeDecorativeBadgeTagTitle(tagTitle) : null;
    const isExplicitNoticeTag = /^notice$/i.test(tagTitle);
    // 装饰标签（如 New / 新建）附带的模型介绍文案不作为 Notice 告警；真实下线、Notice 与无权限各自保留
    const isTagNotice = !isTagUnavailable && !isDecorativeBadgeTag && (Boolean(tagDesc) || isExplicitNoticeTag || Boolean(tagTitle));

    let tierBlocked = false;
    let tierReason = null;
    if (Array.isArray(config.allowedTiers) && config.allowedTiers.length > 0) {
      const allowedTokens = buildAllowedTierMatchSet(planStatus);
      if (allowedTokens) {
        const hit = config.allowedTiers.some((v) => {
          const norm = String(v || '').trim().toLowerCase();
          if (!norm) return false;
          return allowedTokens.has(norm)
            || allowedTokens.has(norm.replace(/-/g, '_'))
            || allowedTokens.has(norm.replace(/_/g, '-'));
        });
        if (!hit) {
          tierBlocked = true;
          tierReason = `仅限 ${config.allowedTiers.join(' / ')} 套餐可用`;
        }
      }
    }

    const explicitlyDisabled = Boolean(
      config.disabled === true ||
      config.enabled === false ||
      config.unavailable === true ||
      config.isUnavailable === true ||
      config.status === 'unavailable' ||
      isTagUnavailable ||
      tierBlocked
    );

    const hasConfigNotice = typeof config.notice === 'string' && config.notice.trim() && !explicitlyDisabled;
    const noticeText = isTagNotice
      ? (tagDesc || (!isDecorativeBadgeTag ? tagTitle : null))
      : (hasConfigNotice ? config.notice.trim() : null);

    // 清洗服务端或上游缓存中可能被装饰角标污染的 reason，确保真实故障原因不被 New 等角标覆盖
    const rawConfigReason = typeof config.unavailabilityReason === 'string' ? config.unavailabilityReason.trim() : '';
    const cleanConfigReason = (rawConfigReason && !isDecorativeBadgeTagTitle(rawConfigReason)) ? rawConfigReason : '';
    const nonDecorativeTagTitle = (!isDecorativeBadgeTag && tagTitle) ? tagTitle : null;

    const unavailabilityReason = tierBlocked
      ? (cleanConfigReason || tierReason || tagDesc || nonDecorativeTagTitle || '当前套餐无权访问该模型')
      : (cleanConfigReason || tagDesc || nonDecorativeTagTitle || tierReason || '当前套餐无权访问该模型');

    return {
      noPermission: explicitlyDisabled,
      unavailable: explicitlyDisabled,
      reason: explicitlyDisabled ? unavailabilityReason : null,
      noticeTitle: (noticeText && (isTagNotice || hasConfigNotice)) ? (tagTitle || 'Notice') : null,
      noticeText: noticeText || null,
      decorativeBadgeTag
    };
  }

  const EFFORT_WHITELIST = ['Extra High', 'XHigh', 'Low', 'Medium', 'High', 'Extra', 'Minimal', 'Max'];
  // 预编译档位解析正则，避免 groupModelProduct 高频调用时重复编译 RegExp
  const EFFORT_REGEX_PARTS = EFFORT_WHITELIST.map(e => e.replace(/\s+/g, '\\s+')).join('|');
  const EFFORT_PAREN_RE = new RegExp(`^(.+?)\\s*[\\(（](${EFFORT_REGEX_PARTS})[\\)）]\\s*$`, 'i');
  const EFFORT_SUFFIX_RE = new RegExp(`^(.+?)\\s+(${EFFORT_REGEX_PARTS})\\s*$`, 'i');
  const EFFORT_LABEL_ZH = {
    Low: '低（Low）',
    Medium: '中（Medium）',
    High: '高（High）',
    XHigh: '超高（XHigh）',
    Extra: '超高（Extra）',
    'Extra High': '超高（Extra High）'
  };
  const EFFORT_LABEL_TW = {
    Low: '低（Low）',
    Medium: '中（Medium）',
    High: '高（High）',
    XHigh: '超高（XHigh）',
    Extra: '超高（Extra）',
    'Extra High': '超高（Extra High）'
  };

  function normalizeEffortValue(raw) {
    if (typeof raw !== 'string') return null;
    const s = raw.trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    if (!s) return null;
    if (s === 'x high' || s === 'xhigh') return 'XHigh';
    for (const item of EFFORT_WHITELIST) {
      if (item.toLowerCase() === s) return item;
    }
    return null;
  }

  function detectModelVendor(productLabel, modelId) {
    const candidates = [productLabel, modelId]
      .filter(v => typeof v === 'string' && v.trim())
      .map(v => v.trim().toLowerCase());
    for (const c of candidates) {
      if (c.startsWith('product:google:')) return 'Google';
      if (c.startsWith('product:anthropic:')) return 'Anthropic';
      if (c.startsWith('product:openai:')) return 'OpenAI';
      if (/^(?:models\/)?(?:gemini|google|gemma|imagen|veo)\b/.test(c)) return 'Google';
      if (/^(?:models\/)?(?:claude|anthropic)\b/.test(c)) return 'Anthropic';
      if (/^(?:models\/)?(?:gpt|openai|o1|o3|o4|chatgpt|codex)\b/.test(c)) return 'OpenAI';
    }
    return '其他';
  }

  /**
   * 模型产品分组纯函数：
   * 将同一产品的不同力度档位归为同一个 productKey；
   * Carbon/Argon 等产品后缀、版本号与代际保持独立，不进行模糊合并。
   */
  function groupModelProduct(config) {
    const obj = (config && typeof config === 'object') ? config : { label: typeof config === 'string' ? config : '' };
    const cm = obj.chatModel || obj;
    const rawId = String(cm.modelId || cm.modelOrAlias?.model || cm.modelRaw || (typeof config === 'string' ? config : '') || '').trim();
    const rawLabel = String(cm.label || cm.modelDisplayName || cm.model || '').trim();
    const explicitEffort = normalizeEffortValue(cm.effort || cm.thinkingEffort || cm.reasoningEffort || obj.effort || '');

    let effort = explicitEffort;
    let productLabel = rawLabel;

    // 仅当末尾括号（半角或全角）或后缀属于白名单档位词时才拆分为 effort（复用模块级预编译正则）
    const parenRe = EFFORT_PAREN_RE;
    const suffixRe = EFFORT_SUFFIX_RE;

    if (productLabel) {
      const mParen = productLabel.match(parenRe);
      if (mParen) {
        productLabel = mParen[1].trim();
        if (!effort) effort = normalizeEffortValue(mParen[2]);
      } else {
        const mSuffix = productLabel.match(suffixRe);
        if (mSuffix) {
          productLabel = mSuffix[1].trim();
          if (!effort) effort = normalizeEffortValue(mSuffix[2]);
        }
      }
    }

    if (!productLabel && rawId) {
      const idEffortRe = /^(.+?)[-_](extra[-_]?high|x[-_]?high|low|medium|high|extra|minimal|max)$/i;
      const mId = rawId.match(idEffortRe);
      if (mId) {
        productLabel = mId[1].trim();
        if (!effort) effort = normalizeEffortValue(mId[2]);
      } else {
        productLabel = rawId;
      }
    }

    if (!productLabel) productLabel = 'Unknown';
    const vendor = detectModelVendor(productLabel, rawId);
    const vendorSlugMap = { Google: 'google', Anthropic: 'anthropic', OpenAI: 'openai', 其他: 'other' };
    let slug = productLabel
      .toLowerCase()
      .replace(/[^a-z0-9.\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const pkMatch = rawId.toLowerCase().match(/^product:(google|anthropic|openai|other):(.+)$/);
    if (pkMatch && productLabel.toLowerCase() === rawId.toLowerCase()) {
      slug = pkMatch[2];
    }
    const productKey = `product:${vendorSlugMap[vendor] || 'other'}:${slug || rawId.toLowerCase() || 'unknown'}`;

    return {
      productKey,
      productLabel,
      vendor,
      effort: effort || null
    };
  }

  function parseUserPlanStatus(raw) {
    if (!raw || typeof raw !== 'object') {
      return {
        status: 'unidentified',
        tierKey: 'unknown',
        tierSpecKey: 'unknown',
        tierName: '未知',
        tierId: null,
        teamsTier: null,
        planName: '未知',
        email: null,
        region: '未知',
        currency: 'USD',
        billingCycle: '未知',
        officialPriceMonthly: null,
        priceRangeNote: '未知',
        actualPricePaid: null,
        isPriceEstimated: true,
        promptCredits: null,
        flowCredits: null,
        pricingTableVerifiedDate: '2026-11',
        updatedAt: null
      };
    }
    const us = raw.userStatus || raw;
    const userTier = us.userTier || {};
    const planStatus = us.planStatus || {};
    const planInfo = planStatus.planInfo || {};
    const email = us.email || null;
    const rawTierName = String(userTier.name || planInfo.planName || '').trim();

    // 只有具备明确权益证据时才识别套餐，避免空对象或缺省状态被当成 Free
    const hasTierEvidence = Boolean(
      rawTierName ||
      userTier.id ||
      planInfo.teamsTier ||
      planStatus.availablePromptCredits !== undefined ||
      planInfo.monthlyPromptCredits !== undefined
    );

    if (!hasTierEvidence) {
      return {
        status: 'unidentified',
        tierKey: 'unknown',
        tierSpecKey: 'unknown',
        tierName: '未知',
        tierId: null,
        teamsTier: null,
        planName: '未知',
        email,
        region: '未知',
        currency: 'USD',
        billingCycle: '未知',
        officialPriceMonthly: null,
        priceRangeNote: '未知',
        actualPricePaid: null,
        isPriceEstimated: true,
        promptCredits: null,
        flowCredits: null,
        pricingTableVerifiedDate: '2026-11',
        updatedAt: null
      };
    }

    let tierKey = 'unknown';
    let tierSpecKey = 'unknown';
    let tierDisplayName = '未知';
    let officialPrice = null;
    let priceRange = null;
    const rawTeamsTier = typeof planInfo.teamsTier === 'string' ? planInfo.teamsTier.trim() : '';

    let multiplier = null;
    if (Number.isFinite(Number(userTier.multiplier)) && Number(userTier.multiplier) > 0) {
      multiplier = Number(userTier.multiplier);
    } else if (Number.isFinite(Number(planInfo.multiplier)) && Number(planInfo.multiplier) > 0) {
      multiplier = Number(planInfo.multiplier);
    } else if (Number.isFinite(Number(planStatus.quotaMultiplier)) && Number(planStatus.quotaMultiplier) > 0) {
      multiplier = Number(planStatus.quotaMultiplier);
    } else if (Number.isFinite(Number(userTier.tierMultiplier)) && Number(userTier.tierMultiplier) > 0) {
      multiplier = Number(userTier.tierMultiplier);
    }

    if (/ultra/i.test(rawTierName) || /ultra/i.test(userTier.id || '') || /pro_ultimate|teams_tier_ultra/i.test(rawTeamsTier)) {
      tierKey = 'ultra';
      let detectedMultiplierStr = null;
      const combinedMeta = `${rawTierName} ${userTier.id || ''} ${rawTeamsTier}`;
      const multStrMatch = combinedMeta.match(/(?:ultra)?[_\-\s]*(\d+x)\b/i);
      if (multStrMatch) {
        detectedMultiplierStr = multStrMatch[1].toLowerCase();
        if (!multiplier) multiplier = parseInt(detectedMultiplierStr, 10);
      } else if (multiplier) {
        detectedMultiplierStr = `${multiplier}x`;
      }

      const subTierMatch = rawTierName.match(/ultra\s*([0-9a-zA-Z\-_]+)/i);
      if (detectedMultiplierStr) {
        tierDisplayName = `Google AI Ultra ${detectedMultiplierStr}`;
        tierSpecKey = multiplier === 5 ? 'ultra_5x' : (multiplier === 20 ? 'ultra_20x' : 'ultra');
        officialPrice = multiplier === 5 ? 99.99 : (multiplier === 20 ? 199.99 : null);
        priceRange = officialPrice !== null ? `$${officialPrice}/月 · 公开参考` : `Google AI Ultra ${detectedMultiplierStr}`;
      } else if (subTierMatch && !['plan', 'tier'].includes(subTierMatch[1].toLowerCase())) {
        tierDisplayName = `Google AI Ultra ${subTierMatch[1]}`;
        tierSpecKey = 'ultra';
        officialPrice = null;
        priceRange = '$99.99–$199.99/月 · 待选择档位';
      } else {
        tierDisplayName = 'Google AI Ultra';
        tierSpecKey = 'ultra';
        officialPrice = null;
        priceRange = '$99.99–$199.99/月 · 待选择档位';
      }
    } else if (/pro/i.test(rawTierName) || /pro/i.test(userTier.id || '') || /^teams_tier_pro$/i.test(rawTeamsTier)) {
      tierKey = 'pro';
      tierSpecKey = 'pro';
      tierDisplayName = 'Google AI Pro';
      officialPrice = 19.99;
      priceRange = '$19.99/月 · 公开参考';
    } else if (/plus/i.test(rawTierName) || /plus/i.test(userTier.id || '') || /^teams_tier_plus$/i.test(rawTeamsTier)) {
      tierKey = 'plus';
      tierSpecKey = 'plus';
      tierDisplayName = 'Google AI Plus';
      officialPrice = 4.99;
      priceRange = '$4.99/月 · 公开参考';
    } else if (/free/i.test(rawTierName) || /free/i.test(userTier.id || '') || /^teams_tier_free$/i.test(rawTeamsTier)) {
      tierKey = 'free';
      tierSpecKey = 'free';
      tierDisplayName = 'Free';
      officialPrice = 0;
      priceRange = '$0/月 · 公开参考';
    } else {
      tierKey = 'custom';
      tierSpecKey = 'custom';
      tierDisplayName = rawTierName || rawTeamsTier || '未知套餐';
      officialPrice = null;
      priceRange = '费率未知';
    }

    return {
      status: 'identified',
      tierKey,
      tierSpecKey,
      tierName: tierDisplayName,
      multiplier,
      tierId: userTier.id || null,
      teamsTier: planInfo.teamsTier || null,
      planName: planInfo.planName || tierDisplayName,
      email,
      region: '未知',
      currency: 'USD',
      billingCycle: officialPrice !== null ? '月付 · 公开参考' : '未知',
      officialPriceMonthly: officialPrice,
      priceRangeNote: priceRange,
      actualPricePaid: null,
      isPriceEstimated: true,
      promptCredits: {
        available: planStatus.availablePromptCredits ?? null,
        monthly: planInfo.monthlyPromptCredits ?? null
      },
      flowCredits: {
        available: planStatus.availableFlowCredits ?? null,
        monthly: planInfo.monthlyFlowCredits ?? null
      },
      pricingTableVerifiedDate: '2026-11',
      updatedAt: new Date().toISOString()
    };
  }

  function normalizeModelLookupName(raw) {
    return String(raw || '')
      .toLowerCase()
      .replace(/[\(（]\s*(?:extra\s*high|xhigh|low|medium|high|extra|minimal|max|thinking)\s*[\)）]/gi, ' ')
      .replace(/\b(low|medium|high|xhigh|extra\s*high)\b/gi, ' ')
      .replace(/[^a-z0-9.\u4e00-\u9fa5]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function extractModelsFromGroupDescription(desc) {
    if (!desc || typeof desc !== 'string') return [];
    const m = desc.match(/models\s+within\s+this\s+group\s*:\s*([^\n\r]+)/i);
    if (!m) return [];
    return m[1]
      .split(/[,，、;；]+/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  function inferGroupBucketLabel(windowStr, bucketId = '') {
    const w = String(windowStr || bucketId || '').toLowerCase();
    if (w.includes('5h') || w.includes('hour')) return { key: '5h', short: '5h', label: '5小时限额' };
    if (w.includes('weekly') || w.includes('7d') || w.includes('week')) return { key: 'weekly', short: '7d', label: '每周限额' };
    if (w.includes('daily') || w.includes('24h') || w.includes('day')) return { key: 'daily', short: '24h', label: '每日限额' };
    return { key: w || 'quota', short: '', label: '周期限额' };
  }

  const QUOTA_WINDOW_TIE_ORDER = {
    '5h': 0,
    '24h': 1,
    daily: 1,
    '7d': 2,
    weekly: 2
  };

  function resolveQuotaBucketWindowRank(bucket) {
    if (!bucket || typeof bucket !== 'object') return 99;
    const short = String(bucket.windowShort || '').trim().toLowerCase();
    const key = String(bucket.windowKey || '').trim().toLowerCase();
    const id = String(bucket.bucketId || '').trim().toLowerCase();
    for (const candidate of [short, key]) {
      if (candidate in QUOTA_WINDOW_TIE_ORDER) return QUOTA_WINDOW_TIE_ORDER[candidate];
    }
    if (id.includes('5h') || id.includes('5_hour')) return 0;
    if (id.includes('24h') || id.includes('day') || id.includes('daily')) return 1;
    if (id.includes('7d') || id.includes('week') || id.includes('weekly')) return 2;
    return 10;
  }

  function resolveQuotaWindowBucketPair(buckets = []) {
    const list = Array.isArray(buckets) ? buckets.filter(Boolean) : [];
    const findWindow = (targetKey, targetShort) => {
      const candidates = list.filter(b => {
        const wk = String(b.windowKey || '').trim().toLowerCase();
        const ws = String(b.windowShort || '').trim().toLowerCase();
        return wk === targetKey || ws === targetShort;
      });
      if (!candidates.length) return null;
      const priced = candidates.filter(b => b.remainingFraction !== null && b.remainingFraction !== undefined && Number.isFinite(Number(b.remainingFraction)));
      if (priced.length) {
        return priced.slice().sort((a, b) => Number(a.remainingFraction) - Number(b.remainingFraction))[0];
      }
      return candidates[0];
    };
    return {
      bucket5h: findWindow('5h', '5h'),
      bucket7d: findWindow('weekly', '7d')
    };
  }

  /**
   * 统一选择主限额窗口（被 buildModelQuotaSnapshot 与顶栏徽章渲染共用）：
   * 1) 支持 preferredMode: 'auto' (最紧缩优先) | '5h' | 'weekly' | 'both'；
   * 2) 相同剩余量按 5h -> 24h/daily -> 7d/weekly -> 其他 确定性排序；
   * 3) 返回 { primaryBucket, selectionReason } 供悬浮详情解释选择依据。
   */
  function selectPrimaryQuotaBucket(buckets = [], preferredMode = 'auto') {
    const list = Array.isArray(buckets) ? buckets.filter(Boolean) : [];
    if (!list.length) return { primaryBucket: null, selectionReason: 'none' };
    const mode = String(preferredMode || 'auto').trim().toLowerCase();
    if (mode === '5h' || mode === 'weekly') {
      const pair = resolveQuotaWindowBucketPair(list);
      const picked = mode === '5h' ? pair.bucket5h : pair.bucket7d;
      if (picked && picked.remainingFraction !== null && picked.remainingFraction !== undefined && Number.isFinite(Number(picked.remainingFraction))) {
        return {
          primaryBucket: picked,
          selectionReason: list.length === 1 ? 'single_window' : (mode === '5h' ? 'user_5h' : 'user_weekly')
        };
      }
    }
    const priced = list.filter(b => b.remainingFraction !== null && b.remainingFraction !== undefined && Number.isFinite(Number(b.remainingFraction)));
    if (!priced.length) {
      return { primaryBucket: list[0], selectionReason: list.length === 1 ? 'single_window' : 'unpriced_fallback' };
    }
    const sorted = priced.slice().sort((a, b) => {
      const diff = Number(a.remainingFraction) - Number(b.remainingFraction);
      if (Math.abs(diff) > 1e-6) return diff;
      const rankDiff = resolveQuotaBucketWindowRank(a) - resolveQuotaBucketWindowRank(b);
      if (rankDiff !== 0) return rankDiff;
      return String(a.bucketId || '').localeCompare(String(b.bucketId || ''));
    });
    const best = sorted[0];
    if (priced.length === 1) return { primaryBucket: best, selectionReason: 'single_window' };
    const second = sorted[1];
    const isTie = Math.abs(Number(best.remainingFraction) - Number(second.remainingFraction)) <= 1e-6;
    return {
      primaryBucket: best,
      selectionReason: isTie ? 'tie_window' : 'tighter_window'
    };
  }

  /**
   * 聚合账号下各共享额度池、产品档位与当前会话模型额度状态（纯函数）
   * 严格区分：available / low / exhausted / no_permission / stale / error / unknown
   * 不把网络错误判为耗尽，不把 Notice 标记判为权限不足，不伪造重置倒计时或强行推算剩余 Token。
   */
  function buildModelQuotaSnapshot(input = {}) {
    const nowMs = Number.isFinite(Number(input.nowMs)) ? Number(input.nowMs) : Date.now();
    const userStatusRoot = input.userStatusRes?.userStatus || input.userStatusRes || null;
    const rawConfigs = (Array.isArray(input.cascadeModelConfigs) && input.cascadeModelConfigs.length > 0)
      ? input.cascadeModelConfigs
      : (Array.isArray(userStatusRoot?.cascadeModelConfigData?.clientModelConfigs)
        ? userStatusRoot.cascadeModelConfigData.clientModelConfigs
        : []);
    const planStatus = input.planStatus || (userStatusRoot ? parseUserPlanStatus(input.userStatusRes) : null);

    const quotaSummaryRoot = input.quotaSummaryRes?.response || input.quotaSummaryRes || null;
    const rawGroups = Array.isArray(quotaSummaryRoot?.groups) ? quotaSummaryRoot.groups : [];

    const fetchMeta = input.fetchMeta && typeof input.fetchMeta === 'object' ? input.fetchMeta : {};
    const fetchedAtMs = Number.isFinite(Number(fetchMeta.fetchedAtMs)) ? Number(fetchMeta.fetchedAtMs) : null;
    const nextRefreshAtMs = Number.isFinite(Number(fetchMeta.nextRefreshAtMs)) ? Number(fetchMeta.nextRefreshAtMs) : null;
    const staleThresholdMs = Number.isFinite(Number(fetchMeta.staleThresholdMs)) ? Number(fetchMeta.staleThresholdMs) : 180000;
    const lastError = fetchMeta.error ? String(fetchMeta.error) : null;
    const errorKind = fetchMeta.errorKind || (lastError ? 'network' : null);

    // 1. 解析 RetrieveUserQuotaSummary 中的权威共享池组
    const parsedGroups = rawGroups.map((g, idx) => {
      const desc = typeof g.description === 'string' ? g.description.trim() : '';
      const explicitModelNames = Array.isArray(g.modelIds) && g.modelIds.length
        ? g.modelIds.map(String)
        : extractModelsFromGroupDescription(desc);
      const bucketList = Array.isArray(g.buckets) ? g.buckets : [];
      const buckets = bucketList.map((b, bIdx) => {
        const parsedFrac = parseQuotaFraction(b, { unavailable: Boolean(b && b.disabled), schemaKind: 'quota_summary_bucket' });
        const resetMeta = formatQuotaResetMeta(b.resetTime || b.reset_time || null, nowMs);
        const wMeta = inferGroupBucketLabel(b.window || '', b.bucketId || b.id || `bucket-${bIdx}`);
        return {
          bucketId: b.bucketId || b.id || `bucket-${bIdx}`,
          windowKey: wMeta.key,
          windowShort: wMeta.short,
          windowLabel: wMeta.label,
          remainingFraction: parsedFrac.fraction,
          percentText: formatQuotaPercentText(parsedFrac.fraction),
          isExhausted: parsedFrac.isExhausted,
          fractionSource: parsedFrac.source,
          hasResetTime: resetMeta.hasResetTime,
          resetTime: resetMeta.resetTimeIso,
          resetTimeIso: resetMeta.resetTimeIso,
          resetAtMs: resetMeta.resetAtMs,
          resetTimeText: resetMeta.resetTimeText,
          countdownText: resetMeta.countdownText,
          isResetPassed: resetMeta.isResetPassed
        };
      });

      const title = String(g.displayName || g.display_name || g.name || g.groupId || `配额组 ${idx + 1}`).trim();
      let sharedKey = null;
      const titleLower = title.toLowerCase();
      const bucketHints = buckets.map(b => `${b.bucketId || ''} ${b.windowLabel || ''}`).join(' ').toLowerCase();
      const joinedHints = [g.groupId, title, desc, bucketHints, ...explicitModelNames].filter(Boolean).join(' ').toLowerCase();
      const isDedicatedArgonTitle = (titleLower.includes('argon') || bucketHints.includes('argon'))
        && !titleLower.includes('hydrogen')
        && !titleLower.includes('neon')
        && !titleLower.includes('flash')
        && !explicitModelNames.some(n => /hydrogen|neon|flash/i.test(n));
      const isDedicatedCarbonTitle = (titleLower.includes('carbon') || bucketHints.includes('carbon'))
        && !titleLower.includes('hydrogen')
        && !titleLower.includes('neon')
        && !titleLower.includes('flash')
        && !explicitModelNames.some(n => /hydrogen|neon|flash/i.test(n));
      if (isDedicatedArgonTitle) {
        sharedKey = 'shared_gemini_argon';
      } else if (isDedicatedCarbonTitle) {
        sharedKey = 'shared_gemini_carbon';
      } else if (joinedHints.includes('3p') || joinedHints.includes('claude') || joinedHints.includes('gpt-oss') || joinedHints.includes('gpt')) {
        sharedKey = 'shared_3p_pool';
      } else if (joinedHints.includes('hydrogen') || joinedHints.includes('neon') || joinedHints.includes('flash') || titleLower.includes('gemini') || bucketHints.includes('gemini')) {
        sharedKey = 'shared_gemini_main';
      } else if (joinedHints.includes('argon')) {
        sharedKey = 'shared_gemini_argon';
      } else if (joinedHints.includes('carbon')) {
        sharedKey = 'shared_gemini_carbon';
      } else {
        sharedKey = `group_${g.groupId || normalizeModelLookupName(title) || idx}`;
      }

      return {
        groupId: g.groupId || `group-${idx}`,
        sharedKey,
        title,
        description: desc,
        explicitModelNames,
        normalizedExplicitNames: explicitModelNames.map(normalizeModelLookupName).filter(Boolean),
        buckets
      };
    });

    // 2. 将 clientModelConfigs 按产品折叠多挡位（如 Low/Medium/High/XHigh）
    const productMap = new Map();
    const fallbackGroupNames = {
      shared_gemini_main: 'Gemini 4 Neon / Hydrogen / Gemini 3.8 Flash',
      shared_3p_pool: 'Claude Opus/Sonnet 5.5 / GPT-OSS 120B (第三方共享池)',
      shared_gemini_argon: 'Gemini 4 Argon / Orchestrator',
      shared_gemini_carbon: 'Gemini 4 Carbon'
    };
    const CORE_SHARED_POOLS = new Set(Object.keys(fallbackGroupNames));

    for (const cfg of rawConfigs) {
      if (!cfg || typeof cfg !== 'object') continue;
      if (cfg.isHistorical === true) continue;
      if (cfg.isInternal === true) continue;
      const rawMId = String(cfg.modelId || cfg.model || '').trim().toLowerCase();
      const rawMAlias = String(cfg.modelOrAlias?.model || '').trim().toLowerCase();
      if ((rawMId.startsWith('chat_') && /^chat_\d+$/.test(rawMId)) || (rawMAlias.startsWith('chat_') && /^chat_\d+$/.test(rawMAlias))) continue;
      if (rawMId.startsWith('tab_') || rawMAlias.startsWith('tab_')) continue;
      const isLegacyRetiredCfg = /^gemini-2\.5-/i.test(rawMId)
        || /^gemini-2\.5-/i.test(rawMAlias)
        || /^gemini\s*2\.5\b/i.test(String(cfg.label || ''));
      if (isLegacyRetiredCfg) continue;
      const gInfo = groupModelProduct(cfg);
      const avail = classifyModelQuotaAvailability(cfg, planStatus);
      const qi = cfg.quotaInfo || {};
      const parsedFrac = parseQuotaFraction(qi, { unavailable: avail.noPermission, schemaKind: 'codeium_quota_info' });
      const resetMeta = formatQuotaResetMeta(qi.resetTime || null, nowMs);
      const poolKey = getModelPoolKey(cfg);
      const defaultSharedKey = getSharedQuotaGroupKey(cfg);

      // 查找匹配的 quotaSummary group
      const cfgNorm = normalizeModelLookupName(gInfo.productLabel || cfg.label || cfg.modelId);
      const matchedSummaryGroup = parsedGroups.find(pg => {
        if (pg.normalizedExplicitNames.some(en => en && (cfgNorm === en || cfgNorm.includes(en) || en.includes(cfgNorm)))) {
          return true;
        }
        return pg.sharedKey === defaultSharedKey;
      }) || null;

      const resolvedSharedKey = matchedSummaryGroup ? matchedSummaryGroup.sharedKey : defaultSharedKey;
      const allowDynamicCfg = !isLegacyRetiredCfg && resolvedSharedKey !== 'unknown' && (parsedFrac.hasValue || resetMeta.hasResetTime);
      if (!CORE_SHARED_POOLS.has(resolvedSharedKey) && !matchedSummaryGroup && !allowDynamicCfg) continue;

      const pKey = `${resolvedSharedKey}::${gInfo.productKey}`;

      let prod = productMap.get(pKey);
      if (!prod) {
        prod = {
          productKey: gInfo.productKey,
          productLabel: gInfo.productLabel,
          vendor: gInfo.vendor,
          poolKey,
          sharedGroupKey: resolvedSharedKey,
          efforts: [],
          modelIds: [],
          aliases: [],
          rawConfigs: [],
          remainingFraction: null,
          isExhausted: false,
          noPermission: false,
          unavailabilityReason: null,
          noticeTitle: null,
          noticeText: null,
          decorativeBadgeTag: null,
          hasResetTime: false,
          resetTime: null,
          resetTimeIso: null,
          resetAtMs: null,
          resetTimeText: null,
          countdownText: null,
          isResetPassed: false
        };
        productMap.set(pKey, prod);
      }

      if (gInfo.effort && !prod.efforts.includes(gInfo.effort)) prod.efforts.push(gInfo.effort);
      const mId = String(cfg.modelId || cfg.model || '').trim();
      const aliasId = String(cfg.modelOrAlias?.model || '').trim();
      if (mId && !prod.modelIds.includes(mId)) prod.modelIds.push(mId);
      if (aliasId && !prod.aliases.includes(aliasId)) prod.aliases.push(aliasId);
      prod.rawConfigs.push(cfg);

      // 产品级权限状态：如果任意非推荐挡位没权限且全组都无可用挡位才算无权限；若新增可用挡位则解锁
      if (!avail.noPermission) {
        prod._hasAvailableMember = true;
      } else if (!prod.unavailabilityReason && avail.reason) {
        prod.unavailabilityReason = avail.reason;
      }
      if (avail.noticeText && !prod.noticeText) {
        prod.noticeTitle = avail.noticeTitle;
        prod.noticeText = avail.noticeText;
      }
      if (avail.decorativeBadgeTag && !prod.decorativeBadgeTag) {
        prod.decorativeBadgeTag = avail.decorativeBadgeTag;
      }

      // 合并 config.quotaInfo
      if (parsedFrac.hasValue) {
        if (prod.remainingFraction === null || parsedFrac.fraction < prod.remainingFraction) {
          prod.remainingFraction = parsedFrac.fraction;
          prod.isExhausted = parsedFrac.isExhausted;
        }
      }
      if (resetMeta.hasResetTime) {
        if (!prod.hasResetTime || (prod.resetAtMs !== null && resetMeta.resetAtMs !== null && resetMeta.resetAtMs < prod.resetAtMs)) {
          prod.hasResetTime = true;
          prod.resetTimeIso = resetMeta.resetTimeIso;
          prod.resetAtMs = resetMeta.resetAtMs;
          prod.resetTimeText = resetMeta.resetTimeText;
          prod.countdownText = resetMeta.countdownText;
          prod.isResetPassed = resetMeta.isResetPassed;
        }
      }
    }

    for (const prod of productMap.values()) {
      prod.noPermission = !prod._hasAvailableMember;
      delete prod._hasAvailableMember;
      if (prod.noPermission) {
        // 无权限模型不将其缺失的 quota 标为耗尽
        prod.remainingFraction = null;
        prod.isExhausted = false;
      }
      prod.percentText = prod.noPermission ? '无权限' : formatQuotaPercentText(prod.remainingFraction);
    }

    // 3. 构建最终共享池卡片列表
    const poolMap = new Map();
    const ensurePool = (sKey, titleHint, summaryGroup = null) => {
      let pool = poolMap.get(sKey);
      if (!pool) {
        pool = {
          poolKey: sKey,
          title: summaryGroup?.title || fallbackGroupNames[sKey] || titleHint || sKey,
          description: summaryGroup?.description || '',
          sourceType: summaryGroup ? 'quota_summary_and_configs' : 'model_configs_only',
          buckets: summaryGroup ? summaryGroup.buckets.map(b => ({ ...b })) : [],
          models: [],
          status: 'unknown',
          statusLabel: '未知',
          primaryBucket: null,
          remainingFraction: null,
          percentText: '未知',
          isExhausted: false,
          noPermission: false,
          unavailabilityReason: null,
          hasResetTime: false,
          resetTime: null,
          resetTimeIso: null,
          resetAtMs: null,
          resetTimeText: null,
          countdownText: null,
          isResetPassed: false
        };
        poolMap.set(sKey, pool);
      }
      return pool;
    };

    for (const pg of parsedGroups) {
      if (CORE_SHARED_POOLS.has(pg.sharedKey) || (Array.isArray(pg.buckets) && pg.buckets.length > 0)) {
        ensurePool(pg.sharedKey, pg.title, pg);
      }
    }

    for (const prod of productMap.values()) {
      const sKey = prod.sharedGroupKey;
      if (!sKey || sKey === 'unknown') continue;
      const summaryGroup = parsedGroups.find(pg => pg.sharedKey === sKey) || null;
      const pool = ensurePool(sKey, prod.productLabel, summaryGroup);
      pool.models.push({
        productKey: prod.productKey,
        productLabel: prod.productLabel,
        vendor: prod.vendor,
        efforts: prod.efforts,
        modelIds: prod.modelIds,
        aliases: prod.aliases,
        noPermission: prod.noPermission,
        unavailabilityReason: prod.unavailabilityReason,
        noticeTitle: prod.noticeTitle,
        noticeText: prod.noticeText,
        decorativeBadgeTag: prod.decorativeBadgeTag || null,
        remainingFraction: prod.remainingFraction,
        percentText: prod.percentText,
        isExhausted: prod.isExhausted
      });
    }

    // 若 summary group 有 explicitModelNames 但还没对应 config 落入，补充可读模型名占位以便展示
    for (const pg of parsedGroups) {
      const pool = poolMap.get(pg.sharedKey);
      if (pool && pool.models.length === 0 && pg.explicitModelNames.length > 0) {
        for (const name of pg.explicitModelNames) {
          pool.models.push({
            productKey: `summary:${normalizeModelLookupName(name)}`,
            productLabel: name,
            vendor: detectModelVendor(name, name),
            efforts: [],
            modelIds: [],
            aliases: [],
            noPermission: false,
            unavailabilityReason: null,
            noticeTitle: null,
            noticeText: null,
            remainingFraction: null,
            percentText: '—',
            isExhausted: false
          });
        }
      }
    }

    // 为无 buckets 的 pool 从组内可用模型 config.quotaInfo 合成主窗口；并为有 buckets 的计算主限制
    for (const pool of poolMap.values()) {
      const allNoPerm = pool.models.length > 0 && pool.models.every(m => m.noPermission);
      if (allNoPerm) {
        pool.noPermission = true;
        pool.unavailabilityReason = pool.models.find(m => m.unavailabilityReason)?.unavailabilityReason || '当前账号套餐不支持该模型';
        pool.status = 'no_permission';
        pool.statusLabel = '权限不足';
        pool.percentText = '无权限';
        continue;
      }

      if (pool.buckets.length === 0) {
        // 仅由 clientModelConfigs 合成主导窗口
        const validFracs = [];
        let earliestReset = null;
        for (const prod of productMap.values()) {
          if (prod.sharedGroupKey !== pool.poolKey || prod.noPermission) continue;
          if (prod.remainingFraction !== null) validFracs.push(prod.remainingFraction);
          if (prod.hasResetTime && (!earliestReset || (prod.resetAtMs !== null && prod.resetAtMs < earliestReset.resetAtMs))) {
            earliestReset = prod;
          }
        }
        if (validFracs.length > 0 || earliestReset) {
          const minFrac = validFracs.length > 0 ? Math.min(...validFracs) : null;
          const isArgonFallback = pool.poolKey === 'shared_gemini_argon';
          pool.buckets.push({
            bucketId: 'config-primary',
            windowKey: isArgonFallback ? 'weekly' : 'quota',
            windowShort: isArgonFallback ? '7d' : '',
            windowLabel: isArgonFallback ? '每周限额' : '额度（来源不完整）',
            isIncompleteSource: !isArgonFallback,
            remainingFraction: minFrac,
            percentText: formatQuotaPercentText(minFrac),
            isExhausted: minFrac === 0,
            fractionSource: validFracs.length > 0 ? 'client_config' : 'missing',
            hasResetTime: Boolean(earliestReset?.hasResetTime),
            resetTime: earliestReset?.resetTimeIso || null,
            resetTimeIso: earliestReset?.resetTimeIso || null,
            resetAtMs: earliestReset?.resetAtMs || null,
            resetTimeText: earliestReset?.resetTimeText || null,
            countdownText: earliestReset?.countdownText || null,
            isResetPassed: Boolean(earliestReset?.isResetPassed)
          });
        }
      }

      // 从 buckets 中统一选出主窗口（更紧缩优先 + 5h/7d 确定性平局规则）
      const { primaryBucket: pb, selectionReason } = selectPrimaryQuotaBucket(pool.buckets);
      pool.selectionReason = selectionReason;
      if (pb && pb.remainingFraction !== null && pb.remainingFraction !== undefined) {
        pool.primaryBucket = pb;
        pool.remainingFraction = pb.remainingFraction;
        pool.percentText = pb.percentText;
        pool.isExhausted = pb.isExhausted;
        pool.hasResetTime = pb.hasResetTime;
        pool.resetTime = pb.resetTimeIso || pb.resetTime || null;
        pool.resetTimeIso = pb.resetTimeIso;
        pool.resetAtMs = pb.resetAtMs;
        pool.resetTimeText = pb.resetTimeText;
        pool.countdownText = pb.countdownText;
        pool.isResetPassed = pb.isResetPassed;
        if (pb.isExhausted || pb.remainingFraction === 0) {
          pool.status = 'exhausted';
          pool.statusLabel = '额度耗尽';
        } else if (pb.remainingFraction <= 0.2) {
          pool.status = 'low';
          pool.statusLabel = '余量较低';
        } else {
          pool.status = 'available';
          pool.statusLabel = '正常可用';
        }
      } else if (pb) {
        pool.primaryBucket = pb;
        pool.hasResetTime = pb.hasResetTime;
        pool.resetTime = pb.resetTimeIso || pb.resetTime || null;
        pool.resetTimeIso = pb.resetTimeIso;
        pool.resetAtMs = pb.resetAtMs;
        pool.resetTimeText = pb.resetTimeText;
        pool.countdownText = pb.countdownText;
        pool.isResetPassed = pb.isResetPassed;
        pool.status = 'unknown';
        pool.statusLabel = '未知';
        pool.percentText = '未知';
      }

      // 优化池标题：若池内模型名比 group description 更清晰则补充
      if (!summaryTitleLooksDescriptive(pool.title) && pool.models.length > 0) {
        pool.title = pool.models.map(m => m.productLabel).slice(0, 3).join(' / ');
      }
    }

    function summaryTitleLooksDescriptive(titleStr) {
      return typeof titleStr === 'string' && titleStr.trim().length > 0 && !titleStr.startsWith('group_') && !titleStr.startsWith('shared_');
    }

    const pools = Array.from(poolMap.values());

    // 4. 匹配当前会话模型与浏览查看池（浏览不修改 currentModel）
    const findMatchedForTarget = (targetInput) => {
      if (!targetInput || targetInput.isUnknownModel) return { pool: null, model: null };
      const targetCandidates = typeof targetInput === 'object'
        ? [targetInput.modelId, targetInput.modelOrAlias?.model, targetInput.label, targetInput.model]
          .filter(v => typeof v === 'string' && v.trim())
        : [String(targetInput)].filter(v => v.trim());
      const targetProductKey = typeof targetInput === 'object' && targetInput.productKey
        ? String(targetInput.productKey).trim()
        : '';
      if (targetCandidates.length === 0 && !targetProductKey) return { pool: null, model: null };
      const targetLowers = targetCandidates.map(v => v.trim().toLowerCase());
      const targetStripped = targetLowers.map(v => v.replace(/^model_/, ''));
      const targetNorms = [...new Set(targetCandidates.map(normalizeModelLookupName).filter(Boolean))];

      // 1. 最高优先级：精确 modelId / aliases（避免跨池名称模糊匹配抢占 M667/M668/M537 等独立实体）
      for (const pool of pools) {
        for (const m of pool.models) {
          const allIds = [...m.modelIds, ...m.aliases].map(x => x.toLowerCase());
          if (allIds.some(id => targetLowers.includes(id) || targetStripped.includes(id.replace(/^model_/, '')))) {
            return { pool, model: m };
          }
        }
      }
      // 2. 次优先级：精确 productKey
      if (targetProductKey) {
        for (const pool of pools) {
          for (const m of pool.models) {
            if (m.productKey && m.productKey === targetProductKey) {
              return { pool, model: m };
            }
          }
        }
      }
      // 3. 展示名与归一化产品名匹配
      for (const pool of pools) {
        for (const m of pool.models) {
          if (m.productLabel && targetLowers.includes(m.productLabel.toLowerCase())) {
            return { pool, model: m };
          }
          const mNorm = normalizeModelLookupName(m.productLabel);
          if (mNorm && targetNorms.includes(mNorm)) {
            return { pool, model: m };
          }
        }
      }
      const fallbackGroup = getSharedQuotaGroupKey(targetInput);
      const byGroup = pools.find(p => p.poolKey === fallbackGroup);
      if (byGroup) {
        return { pool: byGroup, model: byGroup.models[0] || null };
      }
      return { pool: null, model: null };
    };

    const currentMatch = findMatchedForTarget(input.currentModel);
    const browsePool = input.browsePoolKey
      ? (pools.find(p => p.poolKey === input.browsePoolKey) || currentMatch.pool || pools[0] || null)
      : (currentMatch.pool || pools[0] || null);

    // 5. 数据新鲜度与刷新状态机
    const hasAnyPoolData = pools.length > 0 && pools.some(p => p.remainingFraction !== null || p.noPermission);
    const anyResetPassed = pools.some(p => p.isResetPassed && p.remainingFraction === 0);
    const ageMs = fetchedAtMs !== null ? Math.max(0, nowMs - fetchedAtMs) : null;
    const isAgeExpired = ageMs !== null && ageMs > staleThresholdMs;
    const isPoolIncompleteSource = (p) => Boolean(p && !p.noPermission && (
      p.sourceType === 'model_configs_only'
      || (Array.isArray(p.buckets) && p.buckets.length > 0 && p.buckets.every(b =>
        String(b?.windowKey || '').toLowerCase() === 'quota'
        || b?.fractionSource === 'client_config'
        || Boolean(b?.isIncompleteSource)
      ))
    ));
    const activeDataPools = pools.filter(p => p && !p.noPermission && (p.remainingFraction !== null || (Array.isArray(p.buckets) && p.buckets.length > 0)));
    const geminiMainPool = activeDataPools.find(p => p.poolKey === 'shared_gemini_main') || null;
    const hasIncompleteQuotaPool = hasAnyPoolData && (
      Boolean(fetchMeta.summaryMissing)
      || (geminiMainPool ? isPoolIncompleteSource(geminiMainPool) : (activeDataPools.length > 0 && activeDataPools.every(isPoolIncompleteSource)))
    );
    const reqPoolKey = typeof fetchMeta.requiredPoolKey === 'string' ? fetchMeta.requiredPoolKey.trim() : '';
    const reqWindowKey = typeof fetchMeta.requiredWindowKey === 'string' ? fetchMeta.requiredWindowKey.trim().toLowerCase() : '';
    const missingRequiredWindow = Boolean(reqPoolKey && reqWindowKey && (() => {
      const tp = pools.find(p => p && p.poolKey === reqPoolKey && !p.noPermission);
      if (!tp) return true;
      const bkts = Array.isArray(tp.buckets) ? tp.buckets.filter(Boolean) : [];
      return !bkts.some(b =>
        String(b?.windowShort || '').toLowerCase() === reqWindowKey
        || String(b?.windowKey || '').toLowerCase() === reqWindowKey
        || (reqWindowKey === '7d' && b?.windowKey === 'weekly')
      );
    })());

    let syncState = 'unknown';
    if (!hasAnyPoolData && lastError) {
      syncState = 'error';
    } else if (hasAnyPoolData && (lastError || isAgeExpired || anyResetPassed)) {
      syncState = 'stale';
    } else if (hasAnyPoolData && (fetchedAtMs === null || hasIncompleteQuotaPool || missingRequiredWindow)) {
      syncState = 'incomplete';
    } else if (hasAnyPoolData) {
      syncState = 'fresh';
    } else {
      syncState = 'unknown';
    }

    // 6. 顶栏与概览裁决（不要仅凭网络错误显示耗尽；不只是颜色表达）
    let activeStatus = 'unknown';
    let activeStatusLabel = '未知';
    let badgeText = '未知';
    let badgeTag = '';
    let activeFraction = null;
    let activeResetMeta = formatQuotaResetMeta(null, nowMs);

    if (syncState === 'error') {
      activeStatus = 'error';
      activeStatusLabel = '刷新失败';
      badgeText = '失败';
      badgeTag = '重试';
    } else if (currentMatch.model?.noPermission || currentMatch.pool?.noPermission) {
      activeStatus = 'no_permission';
      activeStatusLabel = '权限不足';
      badgeText = '无权限';
      badgeTag = '';
    } else if (currentMatch.pool) {
      const p = currentMatch.pool;
      activeFraction = p.remainingFraction;
      activeResetMeta = {
        hasResetTime: p.hasResetTime,
        resetTimeIso: p.resetTimeIso,
        resetAtMs: p.resetAtMs,
        resetTimeText: p.resetTimeText,
        countdownText: p.countdownText,
        isResetPassed: p.isResetPassed
      };
      if (p.remainingFraction === null) {
        activeStatus = syncState === 'stale' ? 'stale' : 'unknown';
        activeStatusLabel = syncState === 'stale' ? '数据过期' : '未知';
        badgeText = syncState === 'stale' ? '过期' : '未知';
      } else if (p.isExhausted || p.remainingFraction === 0) {
        activeStatus = syncState === 'stale' ? 'stale' : 'exhausted';
        activeStatusLabel = syncState === 'stale' ? '数据过期（上次已耗尽）' : '额度耗尽';
        badgeText = '已耗尽';
        badgeTag = p.primaryBucket?.windowShort || '';
      } else {
        activeStatus = syncState === 'stale' ? 'stale' : (p.remainingFraction <= 0.2 ? 'low' : 'available');
        activeStatusLabel = syncState === 'stale' ? '数据过期' : (p.remainingFraction <= 0.2 ? '余量较低' : '正常可用');
        badgeText = p.percentText;
        badgeTag = syncState === 'stale' ? '过期' : (p.primaryBucket?.windowShort || '');
      }
    } else if (!input.currentModel?.isUnknownModel && syncState === 'stale') {
      activeStatus = 'stale';
      activeStatusLabel = '数据过期';
      badgeText = '过期';
    } else if (hasAnyPoolData && !input.currentModel) {
      // 未确定当前模型但已获取池数据：取所有可用池中最紧缩的一个或明确标注未识别当前模型
      activeStatus = 'unknown';
      activeStatusLabel = '未匹配当前模型';
      badgeText = '未知';
    }

    return {
      schemaVersion: 1,
      syncState,
      fetchedAtMs,
      nextRefreshAtMs,
      staleThresholdMs,
      lastError,
      errorKind,
      currentModel: currentMatch.model
        ? {
          productKey: currentMatch.model.productKey,
          productLabel: currentMatch.model.productLabel,
          poolKey: currentMatch.pool.poolKey,
          poolTitle: currentMatch.pool.title,
          noPermission: currentMatch.model.noPermission,
          unavailabilityReason: currentMatch.model.unavailabilityReason,
          noticeText: currentMatch.model.noticeText
        }
        : (input.currentModel ? { productLabel: String(input.currentModel?.label || input.currentModel), poolKey: null, poolTitle: null } : null),
      activeStatus,
      activeStatusLabel,
      badge: {
        text: badgeText,
        tag: badgeTag,
        fraction: activeFraction,
        status: activeStatus,
        statusLabel: activeStatusLabel
      },
      activeReset: activeResetMeta,
      browsePoolKey: browsePool?.poolKey || null,
      planStatus: planStatus || null,
      planTierName: planStatus?.tierName || planStatus?.planName || null,
      planTierKey: planStatus?.tierKey || null,
      planTierId: planStatus?.tierId || null,
      planTeamsTier: planStatus?.teamsTier || null,
      pools,
      basisNote: '仅依据宿主接口返回的剩余比例与重置时间展示，不凭空换算剩余 Token 数量。'
    };
  }


  const api = {
    MODEL_USAGE_ID_FALLBACK_LABELS,
    buildLookupKeysForModel,
    getModelPoolKey,
    getSharedQuotaGroupKey,
    parseQuotaFraction,
    formatQuotaPercentText,
    formatQuotaWindowDisplayTag,
    formatQuotaResetMeta,
    isDecorativeBadgeTagTitle,
    normalizeDecorativeBadgeTagTitle,
    classifyModelQuotaAvailability,
    detectModelVendor,
    groupModelProduct,
    parseUserPlanStatus,
    selectPrimaryQuotaBucket,
    buildModelQuotaSnapshot
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.__AGContextMeterCore = api;
})(globalThis);
