'use strict';

/**
 * Antigravity Account Switcher — 精简额度与套餐解析纯函数库 (meter-core.js)
 * 仅保留多账号剩余额度解析、共享池归类、5h/7d 窗口选择与套餐档位识别。
 */

const CORE_POOL_TITLES = Object.freeze({
  shared_gemini_main: 'Gemini 4 Hydrogen / Gemini 3.8 Flash',
  shared_3p_pool: 'Claude Opus/Sonnet 5.5 / GPT-OSS 120B',
  shared_gemini_argon: 'Gemini 4 Argon / Orchestrator',
  shared_gemini_carbon: 'Gemini 4 Carbon'
});

const CORE_SHARED_POOLS = new Set(Object.keys(CORE_POOL_TITLES));

const EFFORT_WHITELIST = ['Extra High', 'XHigh', 'Low', 'Medium', 'High', 'Extra', 'Minimal', 'Max'];
const EFFORT_REGEX_PARTS = EFFORT_WHITELIST.map(e => e.replace(/\s+/g, '\\s+')).join('|');
const EFFORT_PAREN_RE = new RegExp(`^(.+?)\\s*[\\(（](${EFFORT_REGEX_PARTS})[\\)）]\\s*$`, 'i');
const EFFORT_SUFFIX_RE = new RegExp(`^(.+?)\\s+(${EFFORT_REGEX_PARTS})\\s*$`, 'i');

const DECORATIVE_BADGE_TAG_RE = /^(new|beta|preview|alpha|experimental|recommended|updated|hot|popular|最新|预览|預覽|推荐|推薦)$/i;

const QUOTA_WINDOW_TIE_ORDER = {
  '5h': 0,
  '24h': 1,
  daily: 1,
  '7d': 2,
  weekly: 2
};

function getModelPoolKey(raw) {
  if (!raw) return 'unknown';
  const text = typeof raw === 'object'
    ? [raw.modelId, raw.model, raw.label, raw.modelDisplayName, raw.modelOrAlias?.model, raw.poolKey].filter(Boolean).join(' ')
    : String(raw);
  const s = String(text || '').toLowerCase().trim();
  if (!s) return 'unknown';
  if (s.includes('carbon') || s.includes('gemini-4-carbon') || s.includes('m670')) {
    return 'gemini-4-carbon';
  }
  if (
    s.includes('argon') ||
    s.includes('gemini-4-argon') ||
    s.includes('m668') ||
    /\bgemini-pro-orchestrator(?:-(?:argon|g1(?:-pro)?))?(?![a-z0-9-])/.test(s)
  ) {
    return 'gemini-4-argon';
  }
  if (s.includes('neon') || s.includes('gemini-4-neon')) return 'gemini-4-neon';
  if (s.includes('hydrogen') || s.includes('gemini-4-hydrogen')) return 'gemini-4-hydrogen';
  if (s.includes('flash') || s.includes('gemini-3.8-flash') || s.includes('gemini-3-flash') || s.includes('gemini-2.5-flash')) {
    return 'gemini-3.8-flash';
  }
  if (s.includes('pro') && (s.includes('gemini-3') || s.includes('gemini-4') || s.includes('high') || s.includes('low'))) {
    return 'gemini-4-hydrogen';
  }
  if (s.includes('opus') || s.includes('claude-opus')) return 'claude-opus-5-5';
  if (s.includes('sonnet') || s.includes('claude-sonnet') || s.includes('claude')) return 'claude-sonnet-5-5';
  if (s.includes('gpt-oss') || s.includes('gpt')) return 'gpt-oss-120b';
  return s.replace(/[^a-z0-9_-]/g, '') || 'unknown';
}

function getSharedQuotaGroupKey(raw) {
  const pk = getModelPoolKey(raw);
  if (pk === 'gemini-4-neon' || pk === 'gemini-4-hydrogen' || pk === 'gemini-3.8-flash') return 'shared_gemini_main';
  if (pk === 'claude-opus-5-5' || pk === 'claude-sonnet-5-5' || pk === 'gpt-oss-120b') return 'shared_3p_pool';
  if (pk === 'gemini-4-argon') return 'shared_gemini_argon';
  if (pk === 'gemini-4-carbon') return 'shared_gemini_carbon';
  return pk && pk !== 'unknown' ? `shared_${pk}` : 'unknown';
}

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
    if (c.startsWith('product:google:') || /^(?:models\/)?(?:gemini|google|gemma|imagen|veo)\b/.test(c)) return 'Google';
    if (c.startsWith('product:anthropic:') || /^(?:models\/)?(?:claude|anthropic)\b/.test(c)) return 'Anthropic';
    if (c.startsWith('product:openai:') || /^(?:models\/)?(?:gpt|openai|o1|o3|o4|chatgpt|codex)\b/.test(c)) return 'OpenAI';
  }
  return '其他';
}

function groupModelProduct(config) {
  const obj = (config && typeof config === 'object') ? config : { label: typeof config === 'string' ? config : '' };
  const cm = obj.chatModel || obj;
  const rawId = String(cm.modelId || cm.modelOrAlias?.model || cm.modelRaw || (typeof config === 'string' ? config : '') || '').trim();
  const rawLabel = String(cm.label || cm.modelDisplayName || cm.model || '').trim();
  let effort = normalizeEffortValue(cm.effort || cm.thinkingEffort || cm.reasoningEffort || obj.effort || '');
  let productLabel = rawLabel;

  if (productLabel) {
    const mParen = productLabel.match(EFFORT_PAREN_RE);
    if (mParen) {
      productLabel = mParen[1].trim();
      if (!effort) effort = normalizeEffortValue(mParen[2]);
    } else {
      const mSuffix = productLabel.match(EFFORT_SUFFIX_RE);
      if (mSuffix) {
        productLabel = mSuffix[1].trim();
        if (!effort) effort = normalizeEffortValue(mSuffix[2]);
      }
    }
  }

  if (!productLabel && rawId) {
    const mId = rawId.match(/^(.+?)[-_](extra[-_]?high|x[-_]?high|low|medium|high|extra|minimal|max)$/i);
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
  const slug = productLabel
    .toLowerCase()
    .replace(/[^a-z0-9.\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return {
    productKey: `product:${vendorSlugMap[vendor] || 'other'}:${slug || rawId.toLowerCase() || 'unknown'}`,
    productLabel,
    vendor,
    effort: effort || null
  };
}

function parseQuotaFraction(rawQuota, options = {}) {
  if (!rawQuota || typeof rawQuota !== 'object') {
    return { fraction: null, hasValue: false, isExhausted: false, source: 'missing' };
  }
  for (const c of [rawQuota.remainingFraction, rawQuota.remaining_fraction, rawQuota.fraction]) {
    if (typeof c === 'number' && Number.isFinite(c)) {
      const clamped = Math.max(0, Math.min(1, c));
      return { fraction: clamped, hasValue: true, isExhausted: clamped === 0, source: 'fraction' };
    }
  }
  for (const rawAmt of [rawQuota.remainingAmount, rawQuota.remaining_amount, rawQuota.remaining]) {
    if (rawAmt === undefined || rawAmt === null || rawAmt === '') continue;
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
      return { fraction: null, hasValue: false, isExhausted: false, source: 'amount_without_total' };
    }
  }
  const canInferProto3Zero = options.schemaKind === 'codeium_quota_info' || options.allowProto3ZeroDefault === true;
  const isExplicitlyDisabled = Boolean(options.unavailable || rawQuota.disabled === true);
  const rawReset = rawQuota.resetTime || rawQuota.reset_time;
  const hasResetStr = typeof rawReset === 'string' && rawReset.trim().length > 0 && !isNaN(Date.parse(rawReset));
  if (canInferProto3Zero && !isExplicitlyDisabled && hasResetStr) {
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
  return `${Math.round(pct)}%`;
}

function formatQuotaResetMeta(resetTimeIso, nowMs = Date.now()) {
  const empty = {
    hasResetTime: false,
    resetTimeIso: null,
    resetAtMs: null,
    resetTimeText: null,
    countdownText: null,
    countdownMs: null,
    isResetPassed: false
  };
  if (!resetTimeIso || typeof resetTimeIso !== 'string') return empty;
  const parsedMs = Date.parse(resetTimeIso);
  if (!Number.isFinite(parsedMs)) return empty;
  const d = new Date(parsedMs);
  const resetTimeText = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const diffMs = parsedMs - nowMs;
  if (diffMs <= 0) {
    return {
      hasResetTime: true,
      resetTimeIso,
      resetAtMs: parsedMs,
      resetTimeText,
      countdownText: '已到重置时间',
      countdownMs: 0,
      isResetPassed: true
    };
  }
  const totalSec = Math.ceil(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  let countdownText;
  if (days > 0) countdownText = `${days}天${hours}小时`;
  else if (hours > 0) countdownText = `${hours}小时${mins}分`;
  else if (mins > 0) countdownText = `${mins}分`;
  else countdownText = `${Math.max(1, secs)}秒`;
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

function parseUserPlanStatus(raw) {
  const empty = {
    status: 'unidentified',
    tierKey: 'unknown',
    tierName: null,
    tierId: null,
    teamsTier: null,
    planName: null,
    email: null
  };
  if (!raw || typeof raw !== 'object') return empty;
  const us = raw.userStatus || raw;
  const userTier = us.userTier || {};
  const planStatus = us.planStatus || {};
  const planInfo = planStatus.planInfo || {};
  const email = us.email || null;
  const rawTierName = String(userTier.name || planInfo.planName || '').trim();
  const rawTeamsTier = typeof planInfo.teamsTier === 'string' ? planInfo.teamsTier.trim() : '';

  const hasEvidence = Boolean(
    rawTierName ||
    userTier.id ||
    rawTeamsTier ||
    planStatus.availablePromptCredits !== undefined ||
    planInfo.monthlyPromptCredits !== undefined
  );
  if (!hasEvidence) return { ...empty, email };

  let tierKey = 'unknown';
  let tierName = rawTierName || rawTeamsTier || null;
  const combined = `${rawTierName} ${userTier.id || ''} ${rawTeamsTier}`;

  if (/ultra/i.test(combined) || /pro_ultimate|teams_tier_ultra/i.test(rawTeamsTier)) {
    tierKey = 'ultra';
    const multMatch = combined.match(/(?:ultra)?[_\-\s]*(\d+x)\b/i);
    tierName = multMatch ? `Ultra ${multMatch[1].toLowerCase()}` : 'Ultra';
  } else if (/pro/i.test(rawTierName) || /pro/i.test(userTier.id || '') || /^teams_tier_pro$/i.test(rawTeamsTier)) {
    tierKey = 'pro';
    tierName = 'Pro';
  } else if (/plus/i.test(rawTierName) || /plus/i.test(userTier.id || '') || /^teams_tier_plus$/i.test(rawTeamsTier)) {
    tierKey = 'plus';
    tierName = 'Plus';
  } else if (/free/i.test(rawTierName) || /free/i.test(userTier.id || '') || /^teams_tier_free$/i.test(rawTeamsTier)) {
    tierKey = 'free';
    tierName = 'Free';
  } else {
    tierKey = 'custom';
  }

  return {
    status: 'identified',
    tierKey,
    tierName,
    tierId: userTier.id || null,
    teamsTier: rawTeamsTier || null,
    planName: planInfo.planName || tierName,
    email
  };
}

function buildAllowedTierMatchSet(planStatus) {
  if (!planStatus || typeof planStatus !== 'object') return null;
  const rawTierKey = typeof planStatus.tierKey === 'string' ? planStatus.tierKey.trim().toLowerCase() : '';
  const rawTierId = typeof planStatus.tierId === 'string' ? planStatus.tierId.trim().toLowerCase() : '';
  const rawTeamsTier = typeof planStatus.teamsTier === 'string' ? planStatus.teamsTier.trim().toLowerCase() : '';
  if (planStatus.status === 'unidentified' || ((!rawTierKey || rawTierKey === 'unknown') && !rawTierId && !rawTeamsTier)) {
    return null;
  }
  const tokens = new Set();
  if (rawTierId) tokens.add(rawTierId);
  if (rawTeamsTier) tokens.add(rawTeamsTier);
  if (rawTierKey && rawTierKey !== 'unknown' && rawTierKey !== 'custom') tokens.add(rawTierKey);

  const isUltra = rawTierKey === 'ultra' || rawTierId === 'g1-ultra-tier' || rawTeamsTier === 'teams_tier_pro_ultimate' || rawTeamsTier === 'teams_tier_ultra';
  const isPro = !isUltra && (rawTierKey === 'pro' || rawTierId === 'g1-pro-tier' || rawTeamsTier === 'teams_tier_pro');
  const isPlus = rawTierKey === 'plus' || rawTierId === 'g1-plus-tier' || rawTeamsTier === 'teams_tier_plus';
  const isFree = rawTierKey === 'free' || rawTierId === 'free-tier' || rawTeamsTier === 'teams_tier_free';

  if (isUltra) {
    ['ultra', 'g1-ultra-tier', 'teams_tier_pro_ultimate', 'teams_tier_ultra', 'ultimate', 'teams_tier_pro', 'g1-pro-tier', 'pro'].forEach(t => tokens.add(t));
  } else if (isPro) {
    ['pro', 'g1-pro-tier', 'teams_tier_pro'].forEach(t => tokens.add(t));
  } else if (isPlus) {
    ['plus', 'g1-plus-tier', 'teams_tier_plus'].forEach(t => tokens.add(t));
  } else if (isFree) {
    ['free', 'free-tier', 'teams_tier_free'].forEach(t => tokens.add(t));
  }
  return tokens.size > 0 ? tokens : null;
}

function classifyModelQuotaAvailability(config, planStatus = null) {
  if (!config || typeof config !== 'object') {
    return { noPermission: false, unavailable: false, reason: null };
  }
  const tagTitle = typeof config.tagTitle === 'string' ? config.tagTitle.trim() : '';
  const tagDesc = typeof config.tagDescription === 'string' ? config.tagDescription.trim() : '';
  const isTagUnavailable = /unavailable|disabled|不可用|无权限|無權限/i.test(tagTitle);
  const isDecorative = DECORATIVE_BADGE_TAG_RE.test(tagTitle);

  let tierBlocked = false;
  let tierReason = null;
  if (Array.isArray(config.allowedTiers) && config.allowedTiers.length > 0) {
    const allowedTokens = buildAllowedTierMatchSet(planStatus);
    if (allowedTokens) {
      const hit = config.allowedTiers.some(v => allowedTokens.has(String(v || '').trim().toLowerCase()));
      if (!hit) {
        tierBlocked = true;
        tierReason = `仅限 ${config.allowedTiers.join(' / ')} 套餐`;
      }
    }
  }

  const disabled = Boolean(
    config.disabled === true ||
    config.enabled === false ||
    config.unavailable === true ||
    config.isUnavailable === true ||
    config.status === 'unavailable' ||
    isTagUnavailable ||
    tierBlocked
  );

  const rawReason = typeof config.unavailabilityReason === 'string' ? config.unavailabilityReason.trim() : '';
  const cleanReason = rawReason && !DECORATIVE_BADGE_TAG_RE.test(rawReason) ? rawReason : '';
  const reason = disabled
    ? (cleanReason || tierReason || tagDesc || (!isDecorative && tagTitle) || '当前套餐无权限')
    : null;
  return { noPermission: disabled, unavailable: disabled, reason };
}

function normalizeModelLookupName(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(low|medium|high|xhigh|extra\s*high)\b/gi, ' ')
    .replace(/[^a-z0-9.\u4e00-\u9fa5]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractModelsFromGroupDescription(desc) {
  if (!desc || typeof desc !== 'string') return [];
  const m = desc.match(/models\s+within\s+this\s+group\s*:\s*([^\n\r]+)/i);
  if (!m) return [];
  return m[1].split(/[,，、;；]+/).map(s => s.trim()).filter(Boolean);
}

function inferGroupBucketLabel(windowStr, bucketId = '') {
  const w = String(windowStr || bucketId || '').toLowerCase();
  if (w.includes('5h') || w.includes('hour')) return { key: '5h', short: '5h', label: '5小时限额' };
  if (w.includes('weekly') || w.includes('7d') || w.includes('week')) return { key: 'weekly', short: '7d', label: '每周限额' };
  if (w.includes('daily') || w.includes('24h') || w.includes('day')) return { key: 'daily', short: '24h', label: '每日限额' };
  return { key: w || 'quota', short: '', label: '周期限额' };
}

function resolveQuotaBucketWindowRank(bucket) {
  if (!bucket || typeof bucket !== 'object') return 99;
  const short = String(bucket.windowShort || '').trim().toLowerCase();
  const key = String(bucket.windowKey || '').trim().toLowerCase();
  const id = String(bucket.bucketId || '').trim().toLowerCase();
  for (const c of [short, key]) {
    if (c in QUOTA_WINDOW_TIE_ORDER) return QUOTA_WINDOW_TIE_ORDER[c];
  }
  if (id.includes('5h') || id.includes('5_hour')) return 0;
  if (id.includes('24h') || id.includes('day') || id.includes('daily')) return 1;
  if (id.includes('7d') || id.includes('week') || id.includes('weekly')) return 2;
  return 10;
}

function selectPrimaryQuotaBucket(buckets = []) {
  const list = Array.isArray(buckets) ? buckets.filter(Boolean) : [];
  if (!list.length) return { primaryBucket: null, selectionReason: 'none' };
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
  const isTie = Math.abs(Number(best.remainingFraction) - Number(sorted[1].remainingFraction)) <= 1e-6;
  return { primaryBucket: best, selectionReason: isTie ? 'tie_window' : 'tighter_window' };
}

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

  const parsedGroups = rawGroups.map((g, idx) => {
    const desc = typeof g.description === 'string' ? g.description.trim() : '';
    const explicitModelNames = Array.isArray(g.modelIds) && g.modelIds.length
      ? g.modelIds.map(String)
      : extractModelsFromGroupDescription(desc);
    const buckets = (Array.isArray(g.buckets) ? g.buckets : []).map((b, bIdx) => {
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
        hasResetTime: resetMeta.hasResetTime,
        resetTimeIso: resetMeta.resetTimeIso,
        resetAtMs: resetMeta.resetAtMs,
        resetTimeText: resetMeta.resetTimeText,
        countdownText: resetMeta.countdownText,
        isResetPassed: resetMeta.isResetPassed
      };
    });

    const title = String(g.displayName || g.name || g.groupId || `配额组 ${idx + 1}`).trim();
    const hints = [g.groupId, title, desc, ...explicitModelNames].filter(Boolean).join(' ').toLowerCase();
    let sharedKey;
    if (hints.includes('3p') || hints.includes('claude') || hints.includes('gpt-oss')) sharedKey = 'shared_3p_pool';
    else if (hints.includes('hydrogen') || hints.includes('neon') || hints.includes('flash')) sharedKey = 'shared_gemini_main';
    else if (hints.includes('argon')) sharedKey = 'shared_gemini_argon';
    else if (hints.includes('carbon')) sharedKey = 'shared_gemini_carbon';
    else sharedKey = `group_${g.groupId || normalizeModelLookupName(title) || idx}`;

    return {
      groupId: g.groupId || `group-${idx}`,
      sharedKey,
      title,
      normalizedExplicitNames: explicitModelNames.map(normalizeModelLookupName).filter(Boolean),
      buckets
    };
  });

  const productMap = new Map();
  for (const cfg of rawConfigs) {
    if (!cfg || typeof cfg !== 'object') continue;
    if (cfg.isHistorical === true || cfg.isInternal === true) continue;
    const rawMId = String(cfg.modelId || cfg.model || '').trim().toLowerCase();
    const rawMAlias = String(cfg.modelOrAlias?.model || '').trim().toLowerCase();
    if ((rawMId.startsWith('chat_') && /^chat_\d+$/.test(rawMId)) || (rawMAlias.startsWith('chat_') && /^chat_\d+$/.test(rawMAlias))) continue;
    if (rawMId.startsWith('tab_') || rawMAlias.startsWith('tab_')) continue;

    const gInfo = groupModelProduct(cfg);
    const avail = classifyModelQuotaAvailability(cfg, planStatus);
    const qi = cfg.quotaInfo || {};
    const parsedFrac = parseQuotaFraction(qi, { unavailable: avail.noPermission, schemaKind: 'codeium_quota_info' });
    const resetMeta = formatQuotaResetMeta(qi.resetTime || null, nowMs);
    const defaultSharedKey = getSharedQuotaGroupKey(cfg);
    const cfgNorm = normalizeModelLookupName(gInfo.productLabel || cfg.label || cfg.modelId);
    const matchedGroup = parsedGroups.find(pg =>
      pg.normalizedExplicitNames.some(en => en && (cfgNorm === en || cfgNorm.includes(en) || en.includes(cfgNorm))) ||
      pg.sharedKey === defaultSharedKey
    ) || null;

    const resolvedSharedKey = matchedGroup ? matchedGroup.sharedKey : defaultSharedKey;
    if (!CORE_SHARED_POOLS.has(resolvedSharedKey)) continue;

    const pKey = `${resolvedSharedKey}::${gInfo.productKey}`;
    let prod = productMap.get(pKey);
    if (!prod) {
      prod = {
        productKey: gInfo.productKey,
        productLabel: gInfo.productLabel,
        sharedGroupKey: resolvedSharedKey,
        _hasAvailable: false,
        noPermission: false,
        unavailabilityReason: null,
        remainingFraction: null,
        isExhausted: false,
        hasResetTime: false,
        resetTimeIso: null,
        resetAtMs: null,
        resetTimeText: null,
        countdownText: null,
        isResetPassed: false
      };
      productMap.set(pKey, prod);
    }

    if (!avail.noPermission) prod._hasAvailable = true;
    else if (!prod.unavailabilityReason && avail.reason) prod.unavailabilityReason = avail.reason;

    if (parsedFrac.hasValue && (prod.remainingFraction === null || parsedFrac.fraction < prod.remainingFraction)) {
      prod.remainingFraction = parsedFrac.fraction;
      prod.isExhausted = parsedFrac.isExhausted;
    }
    if (resetMeta.hasResetTime && (!prod.hasResetTime || (prod.resetAtMs !== null && resetMeta.resetAtMs < prod.resetAtMs))) {
      prod.hasResetTime = true;
      prod.resetTimeIso = resetMeta.resetTimeIso;
      prod.resetAtMs = resetMeta.resetAtMs;
      prod.resetTimeText = resetMeta.resetTimeText;
      prod.countdownText = resetMeta.countdownText;
      prod.isResetPassed = resetMeta.isResetPassed;
    }
  }

  for (const prod of productMap.values()) {
    prod.noPermission = !prod._hasAvailable;
    delete prod._hasAvailable;
    if (prod.noPermission) {
      prod.remainingFraction = null;
      prod.isExhausted = false;
    }
  }

  const poolMap = new Map();
  const ensurePool = (sKey, summaryGroup = null) => {
    let pool = poolMap.get(sKey);
    if (!pool) {
      pool = {
        poolKey: sKey,
        title: summaryGroup?.title || CORE_POOL_TITLES[sKey] || sKey,
        buckets: summaryGroup ? summaryGroup.buckets.map(b => ({ ...b })) : [],
        models: [],
        status: 'unknown',
        primaryBucket: null,
        remainingFraction: null,
        percentText: '未知',
        isExhausted: false,
        noPermission: false,
        unavailabilityReason: null,
        hasResetTime: false,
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
    if (CORE_SHARED_POOLS.has(pg.sharedKey)) ensurePool(pg.sharedKey, pg);
  }
  for (const prod of productMap.values()) {
    const sg = parsedGroups.find(pg => pg.sharedKey === prod.sharedGroupKey) || null;
    const pool = ensurePool(prod.sharedGroupKey, sg);
    pool.models.push({
      productKey: prod.productKey,
      productLabel: prod.productLabel,
      noPermission: prod.noPermission,
      unavailabilityReason: prod.unavailabilityReason,
      remainingFraction: prod.remainingFraction
    });
  }

  for (const pool of poolMap.values()) {
    if (pool.models.length > 0 && pool.models.every(m => m.noPermission)) {
      pool.noPermission = true;
      pool.unavailabilityReason = pool.models.find(m => m.unavailabilityReason)?.unavailabilityReason || '当前套餐无权限';
      pool.status = 'no_permission';
      pool.percentText = '无权限';
      continue;
    }
    if (pool.buckets.length === 0) {
      const validFracs = [];
      let earliestReset = null;
      for (const prod of productMap.values()) {
        if (prod.sharedGroupKey !== pool.poolKey || prod.noPermission) continue;
        if (prod.remainingFraction !== null) validFracs.push(prod.remainingFraction);
        if (prod.hasResetTime && (!earliestReset || prod.resetAtMs < earliestReset.resetAtMs)) earliestReset = prod;
      }
      if (validFracs.length > 0 || earliestReset) {
        const minFrac = validFracs.length > 0 ? Math.min(...validFracs) : null;
        pool.buckets.push({
          bucketId: 'config-primary',
          windowKey: pool.poolKey === 'shared_gemini_argon' ? 'weekly' : 'quota',
          windowShort: pool.poolKey === 'shared_gemini_argon' ? '7d' : '',
          windowLabel: pool.poolKey === 'shared_gemini_argon' ? '每周限额' : '主限额',
          remainingFraction: minFrac,
          percentText: formatQuotaPercentText(minFrac),
          isExhausted: minFrac === 0,
          hasResetTime: Boolean(earliestReset?.hasResetTime),
          resetTimeIso: earliestReset?.resetTimeIso || null,
          resetAtMs: earliestReset?.resetAtMs || null,
          resetTimeText: earliestReset?.resetTimeText || null,
          countdownText: earliestReset?.countdownText || null,
          isResetPassed: Boolean(earliestReset?.isResetPassed)
        });
      }
    }

    const { primaryBucket: pb } = selectPrimaryQuotaBucket(pool.buckets);
    if (pb) {
      pool.primaryBucket = pb;
      pool.hasResetTime = pb.hasResetTime;
      pool.resetTimeIso = pb.resetTimeIso;
      pool.resetAtMs = pb.resetAtMs;
      pool.resetTimeText = pb.resetTimeText;
      pool.countdownText = pb.countdownText;
      pool.isResetPassed = pb.isResetPassed;
      if (pb.remainingFraction !== null && pb.remainingFraction !== undefined) {
        pool.remainingFraction = pb.remainingFraction;
        pool.percentText = pb.percentText;
        pool.isExhausted = pb.isExhausted;
        pool.status = (pb.isExhausted || pb.remainingFraction === 0)
          ? 'exhausted'
          : (pb.remainingFraction <= 0.2 ? 'low' : 'available');
      }
    }
  }

  const POOL_ORDER = ['shared_gemini_main', 'shared_3p_pool', 'shared_gemini_argon', 'shared_gemini_carbon'];
  const pools = Array.from(poolMap.values()).sort((a, b) => {
    const ia = POOL_ORDER.indexOf(a.poolKey);
    const ib = POOL_ORDER.indexOf(b.poolKey);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  return {
    schemaVersion: 1,
    fetchedAtMs: nowMs,
    planStatus: planStatus || null,
    planTierName: planStatus?.tierName || planStatus?.planName || null,
    planTierKey: planStatus?.tierKey || null,
    planTierId: planStatus?.tierId || null,
    pools
  };
}

module.exports = {
  CORE_POOL_TITLES,
  CORE_SHARED_POOLS,
  getModelPoolKey,
  getSharedQuotaGroupKey,
  parseQuotaFraction,
  formatQuotaPercentText,
  formatQuotaResetMeta,
  parseUserPlanStatus,
  selectPrimaryQuotaBucket,
  buildModelQuotaSnapshot
};
