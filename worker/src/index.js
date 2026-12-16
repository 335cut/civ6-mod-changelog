/**
 * New Team PVP Balanced CN 更新日志 & 黑名单查房站 · Cloudflare Worker 中转与侦察服务
 *
 * 职责：
 * 1. GET  / 或 /api/feedback              —— 代理拉取仓库公开 GitHub Issues（提升国内访问速度）
 * 2. POST / 或 /api/feedback              —— 接收网页免登录反馈与黑名单提报，校验防刷后写入 GitHub Issues
 * 3. GET  /api/steam-inspect?ids=...      —— 实时侦察 Steam 账号真身（防 LAN 局域网模拟器套皮）
 * 4. GET  /api/steam-openid/start         —— 发起 Valve 官方 Steam OpenID 2.0 身份自证跳转
 * 5. GET  /api/steam-openid/callback      —— 接收 Valve 回调，服务端回源 check_authentication 验签并签发防伪回执
 * 6. GET  /api/steam-openid/verify-proof  —— 服务端校验房主/群友收到的自证防伪凭证真伪与时效
 *
 * 环境变量（Cloudflare Worker -> Settings -> Variables and Secrets）：
 * - GITHUB_TOKEN (Secret):          仅授权单仓库 Issues (Read and write) 权限的 Fine-Grained PAT
 * - STEAM_API_KEY (Secret, 推荐):    Steam 官方 Web API Key，配置后可批量零限流侦察全房 Steam 真身
 * - OPENID_SIGNING_SECRET (可选):    自定义防伪签名密钥（不填时自动从已有服务端 Secret 派生 SHA-256，零额外配置）
 * - GITHUB_OWNER (Text):            仓库所有者，默认 335cut
 * - GITHUB_REPO  (Text):            仓库名，默认 civ6-mod-changelog
 * - ALLOWED_ORIGINS (Text):         允许的来源白名单（英文逗号分隔）
 */

const KIND_META = {
  bug: {
    label: 'Bug 反馈',
    titlePrefix: '[Bug]',
    githubLabels: ['bug'],
  },
  balance: {
    label: '增强 / 平衡建议',
    titlePrefix: '[平衡建议]',
    githubLabels: ['enhancement'],
  },
  feature: {
    label: '新功能 / 体验想法',
    titlePrefix: '[功能想法]',
    githubLabels: ['enhancement'],
  },
};

const MODULE_LABELS = {
  base: '基础平衡',
  'secret-societies': '秘密结社',
  monopolies: '垄断行业',
  map: '竞技地图',
  'map-vc': '竖向大陆',
  'all-in-one': '整合包与网站',
};

const STEAM_ID64_REGEX = /^\d{17}$/;
const STEAM_OPENID_CLAIMED_REGEX =
  /^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})\/?$/i;
const STEAM_OPENID_ENDPOINT = 'https://steamcommunity.com/openid/login';
const MAX_INSPECT_IDS = 16;
const OPENID_STATE_TTL_MS = 10 * 60 * 1000; // 登录挑战有效期 10 分钟
const OPENID_PROOF_TTL_MS = 30 * 60 * 1000; // 防伪自证凭证有效期 30 分钟

// 轻量边缘节点内存频控
const RATE_LIMIT_WINDOW_MS = 60_000;
const FEEDBACK_MAX_REQUESTS = 3;
const INSPECT_MAX_REQUESTS = 15;
const OPENID_MAX_REQUESTS = 20;
const ipFeedbackHistory = new Map();
const ipInspectHistory = new Map();
const ipOpenIdHistory = new Map();

/**
 * 校验给定 origin 字符串是否在白名单中（用于 CORS 与 OpenID 回跳防开放重定向）
 */
function isOriginAllowed(rawOrigin, env) {
  if (!rawOrigin || typeof rawOrigin !== 'string') {
    return null;
  }
  const trimmed = rawOrigin.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return null;
  }

  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed)) {
    return trimmed;
  }

  const configured = (
    env.ALLOWED_ORIGINS ||
    'https://maoka.top,https://www.maoka.top,https://335cut.github.io'
  )
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);

  if (configured.includes(trimmed.toLowerCase())) {
    return trimmed;
  }
  return null;
}

/**
 * 校验请求来源是否在允许的 CORS 白名单中
 */
function resolveAllowedOrigin(request, env) {
  return isOriginAllowed(request.headers.get('Origin') || '', env);
}

/**
 * 获取默认主站地址（用于异常回跳兜底）
 */
function getDefaultFrontendOrigin(env) {
  const configured = (
    env.ALLOWED_ORIGINS || 'https://maoka.top'
  )
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return configured[0] || 'https://maoka.top';
}

/**
 * 构造统一带 CORS 与安全响应头的 JSON 响应
 */
function jsonResponse(payload, status, allowedOrigin, extraHeaders = {}) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, DELETE, OPTIONS';
    headers['Access-Control-Allow-Headers'] =
      'Content-Type, Accept, X-Stats-Passcode';
    headers['Vary'] = 'Origin';
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

/**
 * 清理文本中的控制字符并裁剪长度
 */
function sanitizeText(value, maxLength) {
  if (typeof value !== 'string') {
    return '';
  }
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * 简单单 IP 滑动窗口限流检查
 */
function isRateLimited(historyMap, clientIp, maxRequests) {
  const now = Date.now();
  const prev = historyMap.get(clientIp) || [];
  const recent = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= maxRequests) {
    historyMap.set(clientIp, recent);
    return true;
  }
  recent.push(now);
  historyMap.set(clientIp, recent);

  if (historyMap.size > 2000) {
    for (const [key, timestamps] of historyMap.entries()) {
      if (timestamps.every((ts) => now - ts >= RATE_LIMIT_WINDOW_MS)) {
        historyMap.delete(key);
      }
    }
  }
  return false;
}

/* ==================== UTF-8 Base64URL 与 HMAC-SHA256 签名工具 ==================== */

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlToBytes(input) {
  if (typeof input !== 'string' || !/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }
  const padLen = (4 - (input.length % 4)) % 4;
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  try {
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function encodeJsonBase64Url(obj) {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(obj));
  return bytesToBase64Url(jsonBytes);
}

function decodeJsonBase64Url(encoded) {
  const bytes = base64UrlToBytes(encoded);
  if (!bytes) {
    return null;
  }
  try {
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * 常量时间字符串比对，防时序侧信道泄露签名
 */
function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * 从环境变量安全派生 HMAC-SHA256 签名密钥（零额外配置，绝不暴露原始 Secret）
 */
async function importOpenIdHmacKey(env) {
  const rawMaterial =
    (typeof env.OPENID_SIGNING_SECRET === 'string' &&
      env.OPENID_SIGNING_SECRET.trim()) ||
    [
      typeof env.STEAM_API_KEY === 'string' ? env.STEAM_API_KEY.trim() : '',
      typeof env.GITHUB_TOKEN === 'string' ? env.GITHUB_TOKEN.trim() : '',
    ]
      .filter(Boolean)
      .join('::');

  if (!rawMaterial) {
    return null;
  }

  const derivedBytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`ntpvp-steam-openid-hmac-v1::${rawMaterial}`)
  );

  return crypto.subtle.importKey(
    'raw',
    derivedBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

async function signStructuredToken(payloadObj, hmacKey) {
  const payloadB64 = encodeJsonBase64Url(payloadObj);
  const sigBuffer = await crypto.subtle.sign(
    'HMAC',
    hmacKey,
    new TextEncoder().encode(payloadB64)
  );
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `${payloadB64}.${sigB64}`;
}

async function verifyStructuredToken(token, hmacKey) {
  if (typeof token !== 'string' || token.length > 4096) {
    return { ok: false, reason: 'FORMAT_INVALID' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { ok: false, reason: 'FORMAT_INVALID' };
  }
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) {
    return { ok: false, reason: 'FORMAT_INVALID' };
  }

  const expectedSigBuffer = await crypto.subtle.sign(
    'HMAC',
    hmacKey,
    new TextEncoder().encode(payloadB64)
  );
  const expectedSig = bytesToBase64Url(new Uint8Array(expectedSigBuffer));
  if (!constantTimeEqual(providedSig, expectedSig)) {
    return { ok: false, reason: 'SIGNATURE_INVALID' };
  }

  const payload = decodeJsonBase64Url(payloadB64);
  if (!payload || typeof payload !== 'object') {
    return { ok: false, reason: 'PAYLOAD_INVALID' };
  }

  return { ok: true, payload };
}

/* ==================== Steam 公开资料与 Web API 侦察 ==================== */

function sanitizeAvatarUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (
    /^https:\/\/avatars\.[a-z0-9.-]*steamstatic\.com\/[a-zA-Z0-9_./-]+$/i.test(
      trimmed
    ) ||
    /^https:\/\/cdn\.akamai\.steamstatic\.com\/[a-zA-Z0-9_./-]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  return null;
}

function decodeXmlText(raw) {
  if (!raw) {
    return '';
  }
  const withoutCdata = raw.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1');
  return withoutCdata
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlTag(xml, tagName) {
  const regex = new RegExp(
    `<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`,
    'i'
  );
  const match = xml.match(regex);
  return match ? decodeXmlText(match[1].trim()) : '';
}

function formatUnixDate(unixSeconds) {
  if (
    typeof unixSeconds !== 'number' ||
    !Number.isFinite(unixSeconds) ||
    unixSeconds <= 0
  ) {
    return null;
  }
  const date = new Date(unixSeconds * 1000);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function inspectViaSteamWebApi(steamIds, apiKey) {
  const joinedIds = steamIds.join(',');
  const summaryUrl = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(
    apiKey
  )}&steamids=${joinedIds}`;
  const bansUrl = `https://api.steampowered.com/ISteamUser/GetPlayerBans/v1/?key=${encodeURIComponent(
    apiKey
  )}&steamids=${joinedIds}`;

  const [summaryResp, bansResp] = await Promise.all([
    fetchWithTimeout(
      summaryUrl,
      { headers: { Accept: 'application/json' } },
      6500
    ),
    fetchWithTimeout(
      bansUrl,
      { headers: { Accept: 'application/json' } },
      6500
    ).catch(() => null),
  ]);

  if (!summaryResp.ok) {
    throw new Error(`Steam Web API 返回 HTTP ${summaryResp.status}`);
  }

  const summaryJson = await summaryResp.json();
  const playerList = Array.isArray(summaryJson?.response?.players)
    ? summaryJson.response.players
    : [];
  const summaryMap = new Map();
  for (const p of playerList) {
    if (p && typeof p.steamid === 'string') {
      summaryMap.set(p.steamid, p);
    }
  }

  const bansMap = new Map();
  if (bansResp && bansResp.ok) {
    try {
      const bansJson = await bansResp.json();
      const banList = Array.isArray(bansJson?.players) ? bansJson.players : [];
      for (const b of banList) {
        if (b && typeof b.SteamId === 'string') {
          bansMap.set(b.SteamId, b);
        }
      }
    } catch {
      // 封禁辅助接口解析失败不影响主档案返回
    }
  }

  const profiles = {};
  for (const id of steamIds) {
    const p = summaryMap.get(id);
    if (!p) {
      profiles[id] = {
        steamId64: id,
        exists: false,
        personaName: '',
        onlineState: 'unknown',
        stateMessage: 'Steam 查无此账号',
        inGameName: null,
        inGameAppId: null,
        privacyState: 'unknown',
        avatarUrl: null,
        memberSince: null,
        vacBanned: false,
        gameBansCount: 0,
        tradeBanState: null,
        isLimitedAccount: false,
        fetchError: null,
      };
      continue;
    }

    const ban = bansMap.get(id);
    const inGameAppId =
      typeof p.gameid === 'string' && /^\d+$/.test(p.gameid) ? p.gameid : null;
    const inGameName =
      typeof p.gameextrainfo === 'string' && p.gameextrainfo.trim()
        ? sanitizeText(p.gameextrainfo, 80)
        : null;

    let onlineState = 'offline';
    let stateMessage = '离线或隐身';
    if (inGameAppId || inGameName) {
      onlineState = 'in-game';
      stateMessage = inGameName ? `正在游玩：${inGameName}` : '游戏中';
    } else if (typeof p.personastate === 'number' && p.personastate > 0) {
      onlineState = 'online';
      stateMessage = '在线';
    }

    const visibility = p.communityvisibilitystate;
    const privacyState =
      visibility === 3
        ? 'public'
        : visibility === 1
          ? 'private'
          : 'friendsonly';

    const economyBan =
      typeof ban?.EconomyBan === 'string' &&
      ban.EconomyBan.toLowerCase() !== 'none'
        ? sanitizeText(ban.EconomyBan, 40)
        : null;

    profiles[id] = {
      steamId64: id,
      exists: true,
      personaName: sanitizeText(p.personaname || '', 64),
      onlineState,
      stateMessage,
      inGameName,
      inGameAppId,
      privacyState,
      avatarUrl: sanitizeAvatarUrl(p.avatarmedium || p.avatar),
      memberSince: formatUnixDate(p.timecreated),
      vacBanned: Boolean(ban?.VACBanned),
      gameBansCount:
        typeof ban?.NumberOfGameBans === 'number' ? ban.NumberOfGameBans : 0,
      tradeBanState: economyBan,
      isLimitedAccount: false,
      fetchError: null,
    };
  }

  return profiles;
}

async function inspectSingleViaPublicXml(steamId) {
  const xmlUrl = `https://steamcommunity.com/profiles/${steamId}/?xml=1`;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(`https://steam-xml-cache.internal/${steamId}`);

  if (cache) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        return await cached.json();
      }
    } catch {
      // 忽略缓存读取异常
    }
  }

  try {
    const resp = await fetchWithTimeout(
      xmlUrl,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'application/xml, text/xml;q=0.9, */*;q=0.8',
        },
      },
      5500
    );

    if (resp.status === 429) {
      return {
        steamId64: steamId,
        exists: null,
        personaName: '',
        onlineState: 'unknown',
        stateMessage: '',
        inGameName: null,
        inGameAppId: null,
        privacyState: 'unknown',
        avatarUrl: null,
        memberSince: null,
        vacBanned: false,
        gameBansCount: 0,
        tradeBanState: null,
        isLimitedAccount: false,
        fetchError:
          'Steam 公开接口临时限流（HTTP 429），可稍后重试或在 Worker 配置免费 STEAM_API_KEY 彻底免限流。',
      };
    }

    if (!resp.ok) {
      return {
        steamId64: steamId,
        exists: null,
        personaName: '',
        onlineState: 'unknown',
        stateMessage: '',
        inGameName: null,
        inGameAppId: null,
        privacyState: 'unknown',
        avatarUrl: null,
        memberSince: null,
        vacBanned: false,
        gameBansCount: 0,
        tradeBanState: null,
        isLimitedAccount: false,
        fetchError: `Steam 接口返回 HTTP ${resp.status}`,
      };
    }

    const xml = await resp.text();
    const errorTag = extractXmlTag(xml, 'error');
    if (errorTag && /could not be found|invalid/i.test(errorTag)) {
      const notFoundProfile = {
        steamId64: steamId,
        exists: false,
        personaName: '',
        onlineState: 'unknown',
        stateMessage: 'Steam 查无此账号',
        inGameName: null,
        inGameAppId: null,
        privacyState: 'unknown',
        avatarUrl: null,
        memberSince: null,
        vacBanned: false,
        gameBansCount: 0,
        tradeBanState: null,
        isLimitedAccount: false,
        fetchError: null,
      };
      if (cache) {
        try {
          await cache.put(
            cacheKey,
            new Response(JSON.stringify(notFoundProfile), {
              headers: {
                'Content-Type': 'application/json',
                'Cache-Control': 'public, max-age=180',
              },
            })
          );
        } catch {
          // 忽略缓存写入异常
        }
      }
      return notFoundProfile;
    }

    const returnedId = extractXmlTag(xml, 'steamID64');
    if (!returnedId) {
      return {
        steamId64: steamId,
        exists: null,
        personaName: '',
        onlineState: 'unknown',
        stateMessage: '',
        inGameName: null,
        inGameAppId: null,
        privacyState: 'unknown',
        avatarUrl: null,
        memberSince: null,
        vacBanned: false,
        gameBansCount: 0,
        tradeBanState: null,
        isLimitedAccount: false,
        fetchError: 'Steam 返回内容无法解析，请点击直达主页人工核对。',
      };
    }

    const personaName = sanitizeText(extractXmlTag(xml, 'steamID'), 64);
    const rawOnlineState = extractXmlTag(xml, 'onlineState').toLowerCase();
    const onlineState =
      rawOnlineState === 'in-game' ||
      rawOnlineState === 'online' ||
      rawOnlineState === 'offline'
        ? rawOnlineState
        : 'unknown';
    const stateMessage = sanitizeText(extractXmlTag(xml, 'stateMessage'), 100);

    const inGameBlockMatch = xml.match(
      /<inGameInfo>([\s\S]*?)<\/inGameInfo>/i
    );
    let inGameName = null;
    let inGameAppId = null;
    if (inGameBlockMatch) {
      const gName = extractXmlTag(inGameBlockMatch[1], 'gameName');
      const gLink = extractXmlTag(inGameBlockMatch[1], 'gameLink');
      if (gName) {
        inGameName = sanitizeText(gName, 80);
      }
      const appMatch = gLink.match(/\/app\/(\d+)/i);
      if (appMatch) {
        inGameAppId = appMatch[1];
      }
    } else if (onlineState === 'in-game' && stateMessage) {
      const stripped = stateMessage.replace(/^In-Game\s*/i, '').trim();
      if (stripped) {
        inGameName = sanitizeText(stripped, 80);
      }
    }

    const rawPrivacy = extractXmlTag(xml, 'privacyState').toLowerCase();
    const privacyState =
      rawPrivacy === 'public' ||
      rawPrivacy === 'friendsonly' ||
      rawPrivacy === 'private'
        ? rawPrivacy
        : 'unknown';

    const avatarUrl = sanitizeAvatarUrl(
      extractXmlTag(xml, 'avatarMedium') || extractXmlTag(xml, 'avatarIcon')
    );
    const memberSinceRaw = extractXmlTag(xml, 'memberSince');
    const vacBanned = extractXmlTag(xml, 'vacBanned') === '1';
    const rawTradeBan = extractXmlTag(xml, 'tradeBanState');
    const tradeBanState =
      rawTradeBan && rawTradeBan.toLowerCase() !== 'none'
        ? sanitizeText(rawTradeBan, 40)
        : null;
    const isLimitedAccount = extractXmlTag(xml, 'isLimitedAccount') === '1';

    const resolved = {
      steamId64: steamId,
      exists: true,
      personaName,
      onlineState,
      stateMessage,
      inGameName,
      inGameAppId,
      privacyState,
      avatarUrl,
      memberSince: memberSinceRaw ? sanitizeText(memberSinceRaw, 40) : null,
      vacBanned,
      gameBansCount: 0,
      tradeBanState,
      isLimitedAccount,
      fetchError: null,
    };

    if (cache) {
      try {
        await cache.put(
          cacheKey,
          new Response(JSON.stringify(resolved), {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'public, max-age=90',
            },
          })
        );
      } catch {
        // 忽略缓存写入异常
      }
    }

    return resolved;
  } catch {
    return {
      steamId64: steamId,
      exists: null,
      personaName: '',
      onlineState: 'unknown',
      stateMessage: '',
      inGameName: null,
      inGameAppId: null,
      privacyState: 'unknown',
      avatarUrl: null,
      memberSince: null,
      vacBanned: false,
      gameBansCount: 0,
      tradeBanState: null,
      isLimitedAccount: false,
      fetchError: '连接 Steam 社区超时，请稍后重试。',
    };
  }
}

async function inspectViaPublicXmlBatch(steamIds) {
  const profiles = {};
  const batchSize = 3;
  for (let i = 0; i < steamIds.length; i += batchSize) {
    const chunk = steamIds.slice(i, i + batchSize);
    const results = await Promise.all(
      chunk.map((id) => inspectSingleViaPublicXml(id))
    );
    for (const item of results) {
      profiles[item.steamId64] = item;
    }
  }
  return profiles;
}

/**
 * 辅助：拉取单个 Steam 账号基础显示信息（用于丰富 OpenID 自证凭证卡片，失败不阻断流程）
 */
async function fetchSingleSteamBrief(steamId, env) {
  try {
    if (
      typeof env.STEAM_API_KEY === 'string' &&
      env.STEAM_API_KEY.trim().length > 0
    ) {
      const map = await inspectViaSteamWebApi(
        [steamId],
        env.STEAM_API_KEY.trim()
      );
      const p = map[steamId];
      if (p && p.exists) {
        return {
          personaName: p.personaName || '',
          avatarUrl: p.avatarUrl || null,
        };
      }
    } else {
      const p = await inspectSingleViaPublicXml(steamId);
      if (p && p.exists) {
        return {
          personaName: p.personaName || '',
          avatarUrl: p.avatarUrl || null,
        };
      }
    }
  } catch {
    // 忽略附加信息拉取失败
  }
  return { personaName: '', avatarUrl: null };
}

/* ==================== Steam OpenID 2.0 官方身份自证路由 ==================== */

function redirectWithOpenIdError(returnOrigin, errorCode) {
  const target = `${returnOrigin}/?tab=blacklist&openid_err=${encodeURIComponent(
    errorCode
  )}`;
  return Response.redirect(target, 302);
}

/**
 * GET /api/steam-openid/start：签发防篡改 state 并 302 跳转至 Valve 官方 OpenID 登录页
 */
async function handleSteamOpenIdStart(request, env, url) {
  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'unknown';
  if (isRateLimited(ipOpenIdHistory, clientIp, OPENID_MAX_REQUESTS)) {
    return new Response('请求过于频繁，请 1 分钟后再试。', {
      status: 429,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  const requestedOrigin = url.searchParams.get('return_origin') || '';
  const safeReturnOrigin =
    isOriginAllowed(requestedOrigin, env) || getDefaultFrontendOrigin(env);

  const hmacKey = await importOpenIdHmacKey(env);
  if (!hmacKey) {
    return redirectWithOpenIdError(safeReturnOrigin, 'server_secret_missing');
  }

  const rawExpected = (url.searchParams.get('expected') || '').trim();
  const expectedSteamId = STEAM_ID64_REGEX.test(rawExpected) ? rawExpected : '';
  const challenge = sanitizeText(url.searchParams.get('challenge') || '', 24)
    .replace(/[^A-Za-z0-9_-]/g, '');
  const lobbyName = sanitizeText(url.searchParams.get('name') || '', 36);

  const now = Date.now();
  const stateToken = await signStructuredToken(
    {
      v: 1,
      expId: expectedSteamId,
      ch: challenge,
      ln: lobbyName,
      ret: safeReturnOrigin,
      iat: now,
      exp: now + OPENID_STATE_TTL_MS,
    },
    hmacKey
  );

  const workerOrigin = url.origin;
  const callbackUrl = `${workerOrigin}/api/steam-openid/callback?state=${encodeURIComponent(
    stateToken
  )}`;

  const steamParams = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': callbackUrl,
    'openid.realm': `${workerOrigin}/`,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });

  return Response.redirect(
    `${STEAM_OPENID_ENDPOINT}?${steamParams.toString()}`,
    302
  );
}

/**
 * GET /api/steam-openid/callback：回源 Valve 官方 check_authentication 验签并签发 30 分钟防伪凭证
 */
async function handleSteamOpenIdCallback(request, env, url) {
  const defaultOrigin = getDefaultFrontendOrigin(env);
  const hmacKey = await importOpenIdHmacKey(env);
  if (!hmacKey) {
    return redirectWithOpenIdError(defaultOrigin, 'server_secret_missing');
  }

  const stateParam = url.searchParams.get('state') || '';
  const stateCheck = await verifyStructuredToken(stateParam, hmacKey);
  if (!stateCheck.ok) {
    return redirectWithOpenIdError(defaultOrigin, 'state_invalid');
  }

  const statePayload = stateCheck.payload;
  const safeReturnOrigin =
    isOriginAllowed(statePayload.ret, env) || defaultOrigin;

  if (typeof statePayload.exp !== 'number' || Date.now() > statePayload.exp) {
    return redirectWithOpenIdError(safeReturnOrigin, 'state_expired');
  }

  const openIdMode = url.searchParams.get('openid.mode') || '';
  if (openIdMode === 'cancel') {
    return redirectWithOpenIdError(safeReturnOrigin, 'cancelled');
  }
  if (openIdMode !== 'id_res') {
    return redirectWithOpenIdError(safeReturnOrigin, 'invalid_mode');
  }

  // 校验 return_to 确实指向当前 Worker 回调地址，防跨站回调复用
  const returnedTo = url.searchParams.get('openid.return_to') || '';
  if (!returnedTo.startsWith(`${url.origin}/api/steam-openid/callback`)) {
    return redirectWithOpenIdError(safeReturnOrigin, 'return_to_mismatch');
  }

  const claimedId = url.searchParams.get('openid.claimed_id') || '';
  const idMatch = claimedId.match(STEAM_OPENID_CLAIMED_REGEX);
  if (!idMatch) {
    return redirectWithOpenIdError(safeReturnOrigin, 'invalid_claimed_id');
  }
  const verifiedSteamId = idMatch[1];

  // 严格向 Valve 官方发起 check_authentication 回源验签（绝不信任客户端透传参数）
  const verifyForm = new URLSearchParams();
  for (const [key, value] of url.searchParams.entries()) {
    if (key.startsWith('openid.')) {
      verifyForm.set(key, value);
    }
  }
  verifyForm.set('openid.mode', 'check_authentication');

  let steamValid = false;
  try {
    const steamResp = await fetchWithTimeout(
      STEAM_OPENID_ENDPOINT,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'text/plain',
        },
        body: verifyForm.toString(),
      },
      7500
    );

    if (steamResp.ok) {
      const text = await steamResp.text();
      steamValid = /is_valid\s*:\s*true/i.test(text);
    }
  } catch {
    return redirectWithOpenIdError(safeReturnOrigin, 'steam_verify_timeout');
  }

  if (!steamValid) {
    return redirectWithOpenIdError(safeReturnOrigin, 'steam_verify_failed');
  }

  const expectedSteamId =
    typeof statePayload.expId === 'string' &&
    STEAM_ID64_REGEX.test(statePayload.expId)
      ? statePayload.expId
      : '';
  const challenge =
    typeof statePayload.ch === 'string' ? sanitizeText(statePayload.ch, 24) : '';
  const lobbyName =
    typeof statePayload.ln === 'string' ? sanitizeText(statePayload.ln, 36) : '';
  const matched = expectedSteamId ? verifiedSteamId === expectedSteamId : true;

  const brief = await fetchSingleSteamBrief(verifiedSteamId, env);

  const issuedAt = Date.now();
  const expiresAt = issuedAt + OPENID_PROOF_TTL_MS;
  const proofToken = await signStructuredToken(
    {
      v: 1,
      sid: verifiedSteamId,
      expId: expectedSteamId,
      ch: challenge,
      ln: lobbyName,
      m: matched ? 1 : 0,
      pn: brief.personaName,
      av: brief.avatarUrl || '',
      iat: issuedAt,
      exp: expiresAt,
    },
    hmacKey
  );

  const redirectTarget = `${safeReturnOrigin}/?tab=blacklist&proof=${encodeURIComponent(
    proofToken
  )}`;
  return Response.redirect(redirectTarget, 302);
}

/**
 * GET /api/steam-openid/verify-proof：供房主与玩家验证自证防伪凭证签名是否有效
 */
async function handleVerifyOpenIdProof(request, env, allowedOrigin, url) {
  const proof = (url.searchParams.get('proof') || '').trim();
  if (!proof) {
    return jsonResponse(
      { ok: false, error: '缺少待核验的防伪自证凭证（proof）。' },
      400,
      allowedOrigin
    );
  }

  const hmacKey = await importOpenIdHmacKey(env);
  if (!hmacKey) {
    return jsonResponse(
      { ok: false, error: '服务端未配置签名密钥。' },
      500,
      allowedOrigin
    );
  }

  const verified = await verifyStructuredToken(proof, hmacKey);
  if (!verified.ok) {
    return jsonResponse(
      {
        ok: true,
        valid: false,
        expired: false,
        reason: verified.reason,
        error: '该防伪凭证签名无效或已被人为篡改，请勿采信！',
      },
      200,
      allowedOrigin,
      { 'Cache-Control': 'no-store' }
    );
  }

  const p = verified.payload;
  const steamId = typeof p.sid === 'string' && STEAM_ID64_REGEX.test(p.sid) ? p.sid : '';
  if (!steamId) {
    return jsonResponse(
      {
        ok: true,
        valid: false,
        expired: false,
        reason: 'PAYLOAD_INVALID',
        error: '凭证内 SteamID 字段无效。',
      },
      200,
      allowedOrigin,
      { 'Cache-Control': 'no-store' }
    );
  }

  const issuedAt = typeof p.iat === 'number' ? p.iat : 0;
  const expiresAt = typeof p.exp === 'number' ? p.exp : 0;
  const expired = expiresAt <= 0 || Date.now() > expiresAt;
  const expectedSteamId =
    typeof p.expId === 'string' && STEAM_ID64_REGEX.test(p.expId) ? p.expId : '';
  const matched = expectedSteamId ? steamId === expectedSteamId : Boolean(p.m);

  const data = {
    verifiedSteamId: steamId,
    expectedSteamId: expectedSteamId || null,
    challenge: typeof p.ch === 'string' && p.ch ? p.ch : null,
    lobbyName: typeof p.ln === 'string' && p.ln ? p.ln : null,
    matched,
    steamPersonaName: typeof p.pn === 'string' ? p.pn : '',
    steamAvatarUrl: sanitizeAvatarUrl(typeof p.av === 'string' ? p.av : null),
    issuedAt: issuedAt ? new Date(issuedAt).toISOString() : '',
    expiresAt: expiresAt ? new Date(expiresAt).toISOString() : '',
  };

  if (expired) {
    return jsonResponse(
      {
        ok: true,
        valid: false,
        expired: true,
        reason: 'EXPIRED',
        error: '该自证凭证已超过 30 分钟有效期，请重新发起一次实时自证。',
        data,
      },
      200,
      allowedOrigin,
      { 'Cache-Control': 'no-store' }
    );
  }

  return jsonResponse(
    {
      ok: true,
      valid: true,
      expired: false,
      data,
    },
    200,
    allowedOrigin,
    { 'Cache-Control': 'no-store' }
  );
}

/* ==================== Steam 实时侦察与反馈原有路由 ==================== */

async function handleSteamInspect(request, env, allowedOrigin, url) {
  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'unknown';
  if (isRateLimited(ipInspectHistory, clientIp, INSPECT_MAX_REQUESTS)) {
    return jsonResponse(
      { ok: false, error: '侦察请求过于频繁，请稍等片刻再试。' },
      429,
      allowedOrigin
    );
  }

  const rawIds = (url.searchParams.get('ids') || '').trim();
  if (!rawIds) {
    return jsonResponse(
      { ok: false, error: '请提供要侦察的 17 位 SteamID64 列表（ids 参数）。' },
      400,
      allowedOrigin
    );
  }

  const steamIds = Array.from(
    new Set(
      rawIds
        .split(',')
        .map((item) => item.trim())
        .filter((item) => STEAM_ID64_REGEX.test(item))
    )
  ).slice(0, MAX_INSPECT_IDS);

  if (steamIds.length === 0) {
    return jsonResponse(
      { ok: false, error: '未解析到合法的 17 位纯数字 SteamID64。' },
      400,
      allowedOrigin
    );
  }

  const hasApiKey =
    typeof env.STEAM_API_KEY === 'string' &&
    env.STEAM_API_KEY.trim().length > 0;

  try {
    let profiles;
    let mode;
    if (hasApiKey) {
      profiles = await inspectViaSteamWebApi(
        steamIds,
        env.STEAM_API_KEY.trim()
      );
      mode = 'web-api';
    } else {
      profiles = await inspectViaPublicXmlBatch(steamIds);
      mode = 'public-xml';
    }

    return jsonResponse(
      {
        ok: true,
        mode,
        checkedAt: new Date().toISOString(),
        profiles,
      },
      200,
      allowedOrigin,
      { 'Cache-Control': 'public, max-age=45' }
    );
  } catch (err) {
    if (hasApiKey) {
      try {
        const fallbackProfiles = await inspectViaPublicXmlBatch(steamIds);
        return jsonResponse(
          {
            ok: true,
            mode: 'public-xml',
            checkedAt: new Date().toISOString(),
            profiles: fallbackProfiles,
          },
          200,
          allowedOrigin,
          { 'Cache-Control': 'public, max-age=30' }
        );
      } catch {
        // 继续走统一错误返回
      }
    }

    return jsonResponse(
      {
        ok: false,
        error:
          err instanceof Error
            ? `侦察 Steam 状态失败：${err.message}`
            : '侦察 Steam 服务异常，请稍后重试。',
      },
      502,
      allowedOrigin
    );
  }
}

function buildTrustedIssueBody({
  kindLabel,
  moduleLabel,
  version,
  author,
  environment,
  details,
}) {
  const lines = [
    '### 反馈信息',
    `- **反馈类型**：${kindLabel}`,
    `- **关联模块**：${moduleLabel}`,
    `- **模组版本**：${version || '未注明'}`,
    `- **反馈玩家**：${author || '匿名玩家'}`,
  ];

  if (environment) {
    lines.push(`- **补充环境 / 截图说明**：${environment}`);
  }

  lines.push('', '### 详细说明', details);
  lines.push('', '---', '> 通过更新日志站（maoka.top）玩家反馈窗口免登录提交');
  return lines.join('\n');
}

async function handleGetIssues(env, allowedOrigin) {
  const owner = env.GITHUB_OWNER || '335cut';
  const repo = env.GITHUB_REPO || 'civ6-mod-changelog';
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/issues?state=all&per_page=30&sort=updated&direction=desc`;

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'civ6-mod-changelog-feedback-worker',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }

  try {
    const ghResp = await fetch(apiUrl, { headers });
    if (!ghResp.ok) {
      return jsonResponse(
        {
          ok: false,
          error: `读取 GitHub 反馈进度失败（HTTP ${ghResp.status}）`,
        },
        502,
        allowedOrigin
      );
    }

    const rawList = await ghResp.json();
    const cleaned = Array.isArray(rawList)
      ? rawList
          .filter((item) => item && !item.pull_request)
          .map((item) => ({
            id: item.id,
            number: item.number,
            title: item.title,
            state: item.state === 'closed' ? 'closed' : 'open',
            html_url: item.html_url,
            comments: typeof item.comments === 'number' ? item.comments : 0,
            created_at: item.created_at || '',
            updated_at: item.updated_at || '',
            body: typeof item.body === 'string' ? item.body.slice(0, 1000) : '',
            user: {
              login:
                item.user && typeof item.user.login === 'string'
                  ? item.user.login
                  : '维护组',
            },
            labels: Array.isArray(item.labels)
              ? item.labels.map((l) => ({
                  name: l.name,
                  color: l.color,
                }))
              : [],
          }))
      : [];

    return jsonResponse(cleaned, 200, allowedOrigin, {
      'Cache-Control': 'public, max-age=15',
    });
  } catch {
    return jsonResponse(
      { ok: false, error: '连接 GitHub 服务异常，请稍后重试。' },
      502,
      allowedOrigin
    );
  }
}

async function handleCreateFeedback(request, env, allowedOrigin) {
  if (!allowedOrigin) {
    return jsonResponse({ ok: false, error: '未授权的请求来源。' }, 403, null);
  }

  if (!env.GITHUB_TOKEN) {
    return jsonResponse(
      {
        ok: false,
        error: '服务端尚未配置 GITHUB_TOKEN 密钥，请联系管理员完成部署。',
      },
      500,
      allowedOrigin
    );
  }

  const contentLength = Number(request.headers.get('Content-Length') || '0');
  if (contentLength > 16_384) {
    return jsonResponse(
      { ok: false, error: '提交内容体积过大。' },
      413,
      allowedOrigin
    );
  }

  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'unknown';
  if (isRateLimited(ipFeedbackHistory, clientIp, FEEDBACK_MAX_REQUESTS)) {
    return jsonResponse(
      { ok: false, error: '提交过于频繁，请等待 1 分钟后再试。' },
      429,
      allowedOrigin
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { ok: false, error: '请求格式不是合法 JSON。' },
      400,
      allowedOrigin
    );
  }

  if (!body || typeof body !== 'object') {
    return jsonResponse(
      { ok: false, error: '无效的反馈数据。' },
      400,
      allowedOrigin
    );
  }

  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return jsonResponse({ ok: true, ignored: true }, 200, allowedOrigin);
  }

  const kindMeta = KIND_META[body.kind];
  if (!kindMeta) {
    return jsonResponse(
      { ok: false, error: '无效的反馈类型。' },
      400,
      allowedOrigin
    );
  }

  const moduleLabel = MODULE_LABELS[body.module] || '整合包与网站';
  const rawTitle = sanitizeText(body.rawTitle, 80);
  const details = sanitizeText(body.details, 2000);
  const version = sanitizeText(body.version, 32);
  const environment = sanitizeText(body.environment, 180);
  const author = sanitizeText(body.author, 40);

  if (!rawTitle) {
    return jsonResponse(
      { ok: false, error: '请填写反馈标题。' },
      400,
      allowedOrigin
    );
  }
  if (details.length < 6) {
    return jsonResponse(
      { ok: false, error: '详细说明至少需要 6 个字符。' },
      400,
      allowedOrigin
    );
  }

  const owner = env.GITHUB_OWNER || '335cut';
  const repo = env.GITHUB_REPO || 'civ6-mod-changelog';
  const issueTitle = `${kindMeta.titlePrefix}[${moduleLabel}] ${rawTitle}`;
  const issueBody = buildTrustedIssueBody({
    kindLabel: kindMeta.label,
    moduleLabel,
    version,
    author,
    environment,
    details,
  });

  try {
    const ghResp = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/issues`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'civ6-mod-changelog-feedback-worker',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({
          title: issueTitle,
          body: issueBody,
          labels: kindMeta.githubLabels,
        }),
      }
    );

    if (!ghResp.ok) {
      return jsonResponse(
        {
          ok: false,
          error: `写入反馈库失败（HTTP ${ghResp.status}），请稍后重试或复制模板发群。`,
        },
        502,
        allowedOrigin
      );
    }

    const created = await ghResp.json();
    return jsonResponse(
      {
        ok: true,
        issue: {
          number: created.number,
          title: created.title,
          htmlUrl: created.html_url,
          state: created.state || 'open',
        },
      },
      201,
      allowedOrigin
    );
  } catch {
    return jsonResponse(
      { ok: false, error: '网络波动导致提交失败，请稍后重试。' },
      502,
      allowedOrigin
    );
  }
}

/* ==================== 群车数据统计（Cloudflare D1 云端引擎） ==================== */

const STATS_MAX_PAYLOAD_BYTES = 1_048_576; // 1 MB（支持 CIVGG 级全单位路径 + 战争迷雾视野回放）
const STATS_WRITE_MAX_REQUESTS = 12;
const ipStatsWriteHistory = new Map();
let statsSchemaInitialized = false;

/**
 * 校验群管上传口令（支持环境变量 STATS_UPLOAD_PASSCODE 用英文逗号配置多个群管口令）
 */
function verifyStatsPasscode(request, env) {
  const configuredRaw =
    typeof env.STATS_UPLOAD_PASSCODE === 'string'
      ? env.STATS_UPLOAD_PASSCODE.trim()
      : '';
  if (!configuredRaw) {
    return {
      ok: false,
      status: 500,
      error:
        '服务端尚未配置 STATS_UPLOAD_PASSCODE（群车战报上传口令），请在 Cloudflare Worker 变量中配置。',
    };
  }

  const provided = (request.headers.get('X-Stats-Passcode') || '').trim();
  if (!provided) {
    return {
      ok: false,
      status: 401,
      error: '请填写群管上传口令后再执行写入操作。',
    };
  }

  const candidates = configuredRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const matched = candidates.some((secret) =>
    constantTimeEqual(provided, secret)
  );
  if (!matched) {
    return {
      ok: false,
      status: 403,
      error: '上传口令错误，仅授权群管或房主可上传或管理群车战报。',
    };
  }
  return { ok: true };
}

/**
 * 首次访问 D1 时自动初始化 3 张表与索引（零手工 SQL 门槛）
 */
async function ensureStatsSchema(db) {
  if (statsSchemaInitialized) {
    return;
  }
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS groups (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
        title TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL DEFAULT 0,
        total_turns INTEGER NOT NULL DEFAULT 1,
        map_script TEXT NOT NULL DEFAULT '',
        game_speed TEXT NOT NULL DEFAULT '',
        winning_team INTEGER,
        victory_type TEXT NOT NULL DEFAULT 'gg',
        mods_json TEXT NOT NULL DEFAULT '[]',
        turns_json TEXT NOT NULL DEFAULT '[]',
        curves_json TEXT NOT NULL DEFAULT '{}',
        uploaded_by TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS match_players (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id TEXT NOT NULL,
        group_id TEXT NOT NULL,
        slot INTEGER NOT NULL DEFAULT 1,
        network_id TEXT NOT NULL,
        player_name TEXT NOT NULL,
        team INTEGER NOT NULL DEFAULT 1,
        is_winner INTEGER NOT NULL DEFAULT 0,
        civ_type TEXT NOT NULL DEFAULT '',
        civ_name TEXT NOT NULL DEFAULT '',
        leader_type TEXT NOT NULL DEFAULT '',
        leader_name TEXT NOT NULL DEFAULT '',
        kills_count INTEGER NOT NULL DEFAULT 0,
        deaths_count INTEGER NOT NULL DEFAULT 0,
        kill_strength INTEGER NOT NULL DEFAULT 0,
        death_strength INTEGER NOT NULL DEFAULT 0,
        kd_ratio REAL NOT NULL DEFAULT 0,
        luxuries_unique INTEGER NOT NULL DEFAULT 0,
        luxuries_total INTEGER NOT NULL DEFAULT 0,
        final_science REAL NOT NULL DEFAULT 0,
        final_culture REAL NOT NULL DEFAULT 0,
        final_food REAL NOT NULL DEFAULT 0,
        final_production REAL NOT NULL DEFAULT 0,
        final_cities INTEGER NOT NULL DEFAULT 0,
        final_population INTEGER NOT NULL DEFAULT 0,
        final_score INTEGER NOT NULL DEFAULT 0
      )`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_matches_group_started ON matches (group_id, started_at DESC)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_mp_match ON match_players (match_id)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_mp_group_net ON match_players (group_id, network_id)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_mp_net ON match_players (network_id)`
    ),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_mp_leader ON match_players (group_id, leader_type)`
    ),
  ]);
  statsSchemaInitialized = true;
}

function toSafeNum(value, min = 0, max = 1_000_000, digits = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return min;
  }
  const clamped = Math.max(min, Math.min(max, n));
  if (digits === 0) {
    return Math.round(clamped);
  }
  const factor = Math.pow(10, digits);
  return Math.round(clamped * factor) / factor;
}

function makeGroupId(name) {
  const asciiSlug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const rand = Math.random().toString(36).slice(2, 7);
  return asciiSlug ? `grp-${asciiSlug}-${rand}` : `grp-${Date.now().toString(36)}-${rand}`;
}

function parseJsonSafe(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * 校验并归一化上传的对局战报载荷
 */
function sanitizeIncomingMatch(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: '无效的对局战报数据。' };
  }

  const groupId = sanitizeText(body.groupId, 64);
  if (!groupId || !/^[A-Za-z0-9_-]+$/.test(groupId)) {
    return { ok: false, error: '请先选择所属群分馆。' };
  }

  const rawId = sanitizeText(body.id || '', 80).replace(/[^A-Za-z0-9_-]/g, '');
  const matchId =
    rawId || `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  const nowIso = new Date().toISOString();
  const startedAt =
    typeof body.startedAt === 'string' && !Number.isNaN(Date.parse(body.startedAt))
      ? new Date(body.startedAt).toISOString()
      : nowIso;
  const endedAt =
    typeof body.endedAt === 'string' && !Number.isNaN(Date.parse(body.endedAt))
      ? new Date(body.endedAt).toISOString()
      : nowIso;

  const durationMinutes = toSafeNum(body.durationMinutes, 0, 2880, 0);
  const totalTurns = toSafeNum(body.totalTurns, 1, 1500, 0);
  const title =
    sanitizeText(body.title, 96) ||
    `${startedAt.slice(0, 10)} 群车战报（T${totalTurns}）`;
  const mapScript = sanitizeText(body.mapScript || '', 80);
  const gameSpeed = sanitizeText(body.gameSpeed || '', 32);
  const uploadedBy = sanitizeText(body.uploadedBy || '', 40);
  const notes = sanitizeText(body.notes || '', 600);

  const validVictories = new Set([
    'gg',
    'domination',
    'science',
    'culture',
    'religion',
    'diplomatic',
    'score',
    'draw',
  ]);
  const victoryType = validVictories.has(String(body.victoryType || '').toLowerCase())
    ? String(body.victoryType).toLowerCase()
    : 'gg';

  const winningTeam =
    body.winningTeam === null ||
    body.winningTeam === undefined ||
    body.winningTeam === '' ||
    Number(body.winningTeam) < 0
      ? null
      : toSafeNum(body.winningTeam, 0, 64, 0);

  // 清洗 Mod 列表（最多 80 个）
  const rawMods = Array.isArray(body.mods) ? body.mods : [];
  const mods = rawMods
    .slice(0, 80)
    .map((m) => ({
      id: sanitizeText(String(m?.id ?? ''), 64),
      name: sanitizeText(String(m?.name ?? ''), 96),
      version: sanitizeText(String(m?.version ?? ''), 24),
    }))
    .filter((m) => m.name);

  // 清洗玩家明细（至少 2 人，最多 24 人）
  const rawPlayers = Array.isArray(body.players) ? body.players : [];
  if (rawPlayers.length < 2 || rawPlayers.length > 24) {
    return {
      ok: false,
      error: '对局至少需要 2 名玩家（最多 24 名），请检查战报内容。',
    };
  }

  const players = [];
  for (let i = 0; i < rawPlayers.length; i += 1) {
    const p = rawPlayers[i] || {};
    const slot = toSafeNum(p.slot ?? i + 1, 1, 64, 0);
    const playerName = sanitizeText(p.playerName || p.name || '', 48) || `玩家#${slot}`;
    const rawNetId = sanitizeText(p.networkId || p.id || '', 64);
    const networkId = rawNetId || `LOCAL_${playerName.slice(0, 24)}_${slot}`;
    const team = toSafeNum(p.team ?? 1, 0, 64, 0);
    const isWinner =
      winningTeam !== null ? (team === winningTeam ? 1 : 0) : p.isWinner ? 1 : 0;

    const killsCount = toSafeNum(p.killsCount ?? p.kills ?? 0, 0, 9999, 0);
    const deathsCount = toSafeNum(p.deathsCount ?? p.deaths ?? 0, 0, 9999, 0);
    const killStrength = toSafeNum(p.killStrength ?? p.killStr ?? 0, 0, 9_999_999, 0);
    const deathStrength = toSafeNum(p.deathStrength ?? p.deathStr ?? 0, 0, 9_999_999, 0);
    // 战损比优先以击杀/阵亡战力计算，无战力数据时退回单位击杀/阵亡比
    let kdRatio = 0;
    if (killStrength > 0 || deathStrength > 0) {
      kdRatio =
        deathStrength > 0
          ? toSafeNum(killStrength / deathStrength, 0, 999, 2)
          : toSafeNum(killStrength > 0 ? Math.min(99, killStrength / 40) : 0, 0, 99, 2);
    } else if (killsCount > 0 || deathsCount > 0) {
      kdRatio =
        deathsCount > 0
          ? toSafeNum(killsCount / deathsCount, 0, 999, 2)
          : toSafeNum(killsCount, 0, 99, 2);
    }

    players.push({
      slot,
      networkId,
      playerName,
      team,
      isWinner,
      civType: sanitizeText(p.civType || '', 64),
      civName: sanitizeText(p.civName || '', 48) || '未知文明',
      leaderType: sanitizeText(p.leaderType || '', 64),
      leaderName: sanitizeText(p.leaderName || '', 48) || '未知领袖',
      killsCount,
      deathsCount,
      killStrength,
      deathStrength,
      kdRatio,
      luxuriesUnique: toSafeNum(p.luxuriesUnique ?? p.luxU ?? 0, 0, 99, 0),
      luxuriesTotal: toSafeNum(p.luxuriesTotal ?? p.luxT ?? 0, 0, 999, 0),
      finalScience: toSafeNum(p.finalScience ?? p.sci ?? 0, 0, 999_999, 1),
      finalCulture: toSafeNum(p.finalCulture ?? p.cul ?? 0, 0, 999_999, 1),
      finalFood: toSafeNum(p.finalFood ?? p.food ?? 0, 0, 999_999, 1),
      finalProduction: toSafeNum(p.finalProduction ?? p.prod ?? 0, 0, 999_999, 1),
      finalCities: toSafeNum(p.finalCities ?? p.cities ?? 0, 0, 500, 0),
      finalPopulation: toSafeNum(p.finalPopulation ?? p.pop ?? 0, 0, 99_999, 0),
      finalScore: toSafeNum(p.finalScore ?? p.score ?? 0, 0, 999_999, 0),
    });
  }

  // 清洗采样回合号与科/文/粮/锤曲线（最多 160 个采样点）
  const rawTurns = Array.isArray(body.turns) ? body.turns : [];
  const turns = rawTurns
    .slice(0, 160)
    .map((t) => toSafeNum(t, 1, 1500, 0));

  const rawCurves =
    body.curves && typeof body.curves === 'object' ? body.curves : {};
  const curves = {};
  for (const p of players) {
    const keyCandidates = [String(p.slot), p.networkId];
    let src = null;
    for (const k of keyCandidates) {
      if (rawCurves[k] && typeof rawCurves[k] === 'object') {
        src = rawCurves[k];
        break;
      }
    }
    if (src) {
      const cleanSeries = (arr, allowNegative = false) =>
        Array.isArray(arr)
          ? arr
              .slice(0, turns.length || 160)
              .map((v) => toSafeNum(v, allowNegative ? -99_999 : 0, 999_999, 1))
          : [];
      const mil = cleanSeries(src.mil);
      const gold = cleanSeries(src.gold, true);
      const faith = cleanSeries(src.faith);
      curves[String(p.slot)] = {
        sci: cleanSeries(src.sci),
        cul: cleanSeries(src.cul),
        food: cleanSeries(src.food),
        prod: cleanSeries(src.prod),
        ...(mil.length > 0 ? { mil } : {}),
        ...(gold.length > 0 ? { gold } : {}),
        ...(faith.length > 0 ? { faith } : {}),
      };
    }
  }

  // 清洗可选的 2D 战术复盘地图（一期：底图 + 奢侈 + 出生点 + 坐城攻城路线 + 领土增量帧 + PVP 交火点）
  let replay = null;
  if (body.replay && typeof body.replay === 'object' && !Array.isArray(body.replay)) {
    const rr = body.replay;
    const w = toSafeNum(rr.w, 0, 200, 0);
    const h = toSafeNum(rr.h, 0, 200, 0);
    const terrainStr =
      typeof rr.t === 'string'
        ? rr.t.replace(/[^A-Za-z0-9]/g, '').slice(0, 24_000)
        : '';
    if (w >= 8 && h >= 8 && terrainStr.length > 0) {
      const maxIdx = w * h - 1;
      const lux = (Array.isArray(rr.lux) ? rr.lux : [])
        .slice(0, 240)
        .map((item) => ({
          x: toSafeNum(item?.x, 0, w - 1, 0),
          y: toSafeNum(item?.y, 0, h - 1, 0),
          n: sanitizeText(String(item?.n ?? ''), 32) || '奢侈',
        }));

      const spawns = (Array.isArray(rr.spawns) ? rr.spawns : [])
        .slice(0, 24)
        .map((item) => ({
          s: toSafeNum(item?.s, 1, 64, 0),
          x: toSafeNum(item?.x, 0, w - 1, 0),
          y: toSafeNum(item?.y, 0, h - 1, 0),
        }));

      const cities = (Array.isArray(rr.cities) ? rr.cities : [])
        .slice(0, 360)
        .map((item) => {
          const kind =
            item?.k === 'c' || item?.k === 'r' ? item.k : 'f';
          const out = {
            t: toSafeNum(item?.t, 1, 1500, 0),
            k: kind,
            s: toSafeNum(item?.s, 1, 64, 0),
            x: toSafeNum(item?.x, 0, w - 1, 0),
            y: toSafeNum(item?.y, 0, h - 1, 0),
            n: sanitizeText(String(item?.n ?? ''), 40) || '城市',
          };
          if (item?.cap) out.cap = true;
          if (kind === 'c' && Number(item?.from) > 0) {
            out.from = toSafeNum(item.from, 1, 64, 0);
          }
          return out;
        });

      let totalDiffPairs = 0;
      const frames = [];
      for (const fr of (Array.isArray(rr.frames) ? rr.frames : []).slice(0, 80)) {
        const rawD = Array.isArray(fr?.d) ? fr.d : [];
        const cleanD = [];
        for (let di = 0; di + 1 < rawD.length && totalDiffPairs < 24_000; di += 2) {
          const idx = toSafeNum(rawD[di], 0, maxIdx, 0);
          const owner = toSafeNum(rawD[di + 1], 0, 64, 0);
          cleanD.push(idx, owner);
          totalDiffPairs += 1;
        }
        frames.push({
          t: toSafeNum(fr?.t, 1, 1500, 0),
          d: cleanD,
        });
      }

      const combats = (Array.isArray(rr.combats) ? rr.combats : [])
        .slice(0, 600)
        .map((item) => {
          const out = {
            t: toSafeNum(item?.t, 1, 1500, 0),
            x: toSafeNum(item?.x, 0, w - 1, 0),
            y: toSafeNum(item?.y, 0, h - 1, 0),
            a: toSafeNum(item?.a, 1, 64, 0),
            d: toSafeNum(item?.d, 1, 64, 0),
            str: toSafeNum(item?.str, 0, 999, 0),
          };
          if (item?.ax !== undefined && item?.ay !== undefined) {
            out.ax = toSafeNum(item.ax, 0, w - 1, 0);
            out.ay = toSafeNum(item.ay, 0, h - 1, 0);
          }
          if (Number(item?.kill) > 0) {
            out.kill = toSafeNum(item.kill, 1, 64, 0);
          }
          return out;
        });

      // 河流、部落村庄、城邦、单位移动路径与战争迷雾视野流
      const rawRiv = Array.isArray(rr.riv) ? rr.riv : [];
      const riv = [];
      for (let ri = 0; ri + 1 < rawRiv.length && riv.length < 12_000; ri += 2) {
        const idx = toSafeNum(rawRiv[ri], 0, maxIdx, 0);
        const mask = toSafeNum(rawRiv[ri + 1], 0, 7, 0);
        if (mask > 0) riv.push(idx, mask);
      }

      const huts = (Array.isArray(rr.huts) ? rr.huts : [])
        .slice(0, 120)
        .filter((hItem) => Array.isArray(hItem) && hItem.length >= 2)
        .map((hItem) => [
          toSafeNum(hItem[0], 0, w - 1, 0),
          toSafeNum(hItem[1], 0, h - 1, 0),
          toSafeNum(hItem[2] ?? 0, 0, 1500, 0),
        ]);

      const cs = (Array.isArray(rr.cs) ? rr.cs : []).slice(0, 48).map((item) => ({
        x: toSafeNum(item?.x, 0, w - 1, 0),
        y: toSafeNum(item?.y, 0, h - 1, 0),
        n: sanitizeText(String(item?.n ?? ''), 32) || '城邦',
      }));

      const units = [];
      let totalUnitSteps = 0;
      for (const rawU of (Array.isArray(rr.units) ? rr.units : []).slice(0, 480)) {
        const rawP = Array.isArray(rawU?.p) ? rawU.p : [];
        const p = [];
        for (let pi = 0; pi + 2 < rawP.length && totalUnitSteps < 18_000; pi += 3) {
          p.push(
            toSafeNum(rawP[pi], 1, 1500, 0),
            toSafeNum(rawP[pi + 1], 0, w - 1, 0),
            toSafeNum(rawP[pi + 2], 0, h - 1, 0)
          );
          totalUnitSteps += 1;
        }
        if (p.length >= 3) {
          const rawHp = Array.isArray(rawU?.hp) ? rawU.hp : [];
          const hp = [];
          for (let hi = 0; hi + 1 < rawHp.length && hi < 60; hi += 2) {
            hp.push(
              toSafeNum(rawHp[hi], 1, 1500, 0),
              toSafeNum(rawHp[hi + 1], 0, 100, 0)
            );
          }
          units.push({
            s: toSafeNum(rawU?.s, 0, 64, 0),
            r: sanitizeText(String(rawU?.r ?? 'O'), 2) || 'O',
            b: toSafeNum(rawU?.b ?? p[0], 1, 1500, 0),
            e: toSafeNum(rawU?.e ?? 0, 0, 1500, 0),
            p,
            ...(hp.length >= 2 ? { hp } : {}),
          });
        }
      }

      const strat = (Array.isArray(rr.strat) ? rr.strat : []).slice(0, 260).map((item) => ({
        x: toSafeNum(item?.x, 0, w - 1, 0),
        y: toSafeNum(item?.y, 0, h - 1, 0),
        k: sanitizeText(String(item?.k ?? 'Fe'), 3) || 'Fe',
        n: sanitizeText(String(item?.n ?? ''), 24) || '战略资源',
      }));

      const walls = {};
      if (rr.walls && typeof rr.walls === 'object' && !Array.isArray(rr.walls)) {
        for (const [k, v] of Object.entries(rr.walls).slice(0, 260)) {
          if (/^\d+,\d+$/.test(k)) {
            const lvl = toSafeNum(v, 0, 3, 0);
            if (lvl > 0) walls[k] = lvl;
          }
        }
      }

      const dists = (Array.isArray(rr.dists) ? rr.dists : []).slice(0, 600).map((item) => ({
        t: toSafeNum(item?.t, 1, 1500, 0),
        s: toSafeNum(item?.s, 1, 64, 0),
        x: toSafeNum(item?.x, 0, w - 1, 0),
        y: toSafeNum(item?.y, 0, h - 1, 0),
        k: sanitizeText(String(item?.k ?? 'O'), 2) || 'O',
        n: sanitizeText(String(item?.n ?? ''), 32) || '区域',
      }));

      const wonders = (Array.isArray(rr.wonders) ? rr.wonders : []).slice(0, 120).map((item) => {
        const city = sanitizeText(String(item?.city ?? ''), 32);
        return {
          t: toSafeNum(item?.t, 1, 1500, 0),
          s: toSafeNum(item?.s, 1, 64, 0),
          x: toSafeNum(item?.x, 0, w - 1, 0),
          y: toSafeNum(item?.y, 0, h - 1, 0),
          n: sanitizeText(String(item?.n ?? ''), 40) || '奇观',
          ...(city ? { city } : {}),
        };
      });

      const gp = (Array.isArray(rr.gp) ? rr.gp : []).slice(0, 200).map((item) => ({
        t: toSafeNum(item?.t, 1, 1500, 0),
        s: toSafeNum(item?.s, 1, 64, 0),
        cls: sanitizeText(String(item?.cls ?? ''), 24) || '伟人',
        n: sanitizeText(String(item?.n ?? ''), 40) || '未知伟人',
      }));

      const empires = (Array.isArray(rr.empires) ? rr.empires : [])
        .slice(0, 50)
        .map((snap) => ({
          t: toSafeNum(snap?.t, 1, 1500, 0),
          p: (Array.isArray(snap?.p) ? snap.p : []).slice(0, 24).map((ps) => {
            const out = { s: toSafeNum(ps?.s, 1, 64, 0) };
            const gov = sanitizeText(String(ps?.gov ?? ''), 32);
            const pan = sanitizeText(String(ps?.pan ?? ''), 32);
            const rel = sanitizeText(String(ps?.rel ?? ''), 32);
            const ss = sanitizeText(String(ps?.ss ?? ''), 32);
            const pol = Array.isArray(ps?.pol)
              ? ps.pol.slice(0, 16).map((x) => sanitizeText(String(x ?? ''), 32)).filter(Boolean)
              : [];
            const suz = Array.isArray(ps?.suz)
              ? ps.suz.slice(0, 20).map((x) => sanitizeText(String(x ?? ''), 24)).filter(Boolean)
              : [];
            if (gov) out.gov = gov;
            if (pol.length > 0) out.pol = pol;
            if (pan) out.pan = pan;
            if (rel) out.rel = rel;
            if (ss) out.ss = ss;
            if (suz.length > 0) out.suz = suz;
            if (ps?.mil !== undefined) out.mil = toSafeNum(ps.mil, 0, 999_999, 0);
            if (ps?.gold !== undefined) out.gold = toSafeNum(ps.gold, -99_999, 999_999, 1);
            if (ps?.faith !== undefined) out.faith = toSafeNum(ps.faith, 0, 999_999, 1);
            return out;
          }),
        }))
        .filter((s) => s.p.length > 0);

      const vis = {};
      if (rr.vis && typeof rr.vis === 'object' && !Array.isArray(rr.vis)) {
        for (const [slotKey, stream] of Object.entries(rr.vis).slice(0, 24)) {
          if (!Array.isArray(stream)) continue;
          const clean = [];
          for (let vi = 0; vi < stream.length && vi < 12_000; vi += 1) {
            clean.push(toSafeNum(stream[vi], 0, maxIdx > 1500 ? maxIdx : 1500, 0));
          }
          if (clean.length >= 2) {
            vis[sanitizeText(slotKey, 8)] = clean;
          }
        }
      }

      replay = {
        w,
        h,
        t: terrainStr,
        ...(riv.length > 0 ? { riv } : {}),
        ...(huts.length > 0 ? { huts } : {}),
        ...(cs.length > 0 ? { cs } : {}),
        lux,
        ...(strat.length > 0 ? { strat } : {}),
        spawns,
        cities,
        ...(Object.keys(walls).length > 0 ? { walls } : {}),
        ...(dists.length > 0 ? { dists } : {}),
        ...(wonders.length > 0 ? { wonders } : {}),
        ...(gp.length > 0 ? { gp } : {}),
        frames,
        combats,
        ...(units.length > 0 ? { units } : {}),
        ...(Object.keys(vis).length > 0 ? { vis } : {}),
        ...(empires.length > 0 ? { empires } : {}),
      };
    }
  }

  return {
    ok: true,
    match: {
      id: matchId,
      groupId,
      title,
      startedAt,
      endedAt,
      durationMinutes,
      totalTurns,
      mapScript,
      gameSpeed,
      winningTeam,
      victoryType,
      mods,
      turns,
      curves,
      replay,
      uploadedBy,
      notes,
      createdAt: nowIso,
      players,
    },
  };
}

/**
 * 路由分发：/api/stats/*
 */
async function handleStatsRoutes(request, env, allowedOrigin, url, normalizedPath) {
  const hasD1 = Boolean(env.STATS_DB && typeof env.STATS_DB.prepare === 'function');
  const passcodeConfigured =
    typeof env.STATS_UPLOAD_PASSCODE === 'string' &&
    env.STATS_UPLOAD_PASSCODE.trim().length > 0;

  if (normalizedPath === '/api/stats/status') {
    return jsonResponse(
      { ok: true, d1Bound: hasD1, passcodeConfigured },
      200,
      allowedOrigin
    );
  }

  if (!hasD1) {
    return jsonResponse(
      {
        ok: false,
        code: 'D1_NOT_BOUND',
        error:
          'Cloudflare Worker 尚未绑定 D1 云数据库（Binding 名称需为 STATS_DB），完成后即可启用多群战绩云端统计。',
      },
      503,
      allowedOrigin
    );
  }

  const db = env.STATS_DB;
  try {
    await ensureStatsSchema(db);
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error:
          err instanceof Error
            ? `初始化 D1 数据表失败：${err.message}`
            : '初始化 D1 数据表失败。',
      },
      500,
      allowedOrigin
    );
  }

  // 1. GET /api/stats/groups
  if (normalizedPath === '/api/stats/groups' && request.method === 'GET') {
    const res = await db
      .prepare(
        `SELECT g.id, g.name, g.description, g.created_at,
                COUNT(m.id) AS match_count,
                MAX(m.started_at) AS last_match_at
         FROM groups g
         LEFT JOIN matches m ON m.group_id = g.id
         GROUP BY g.id
         ORDER BY match_count DESC, g.created_at ASC`
      )
      .all();
    const groups = (res.results || []).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description || '',
      createdAt: row.created_at,
      matchCount: Number(row.match_count || 0),
      lastMatchAt: row.last_match_at || null,
    }));
    return jsonResponse({ ok: true, groups }, 200, allowedOrigin, {
      'Cache-Control': 'public, max-age=15',
    });
  }

  // 2. POST /api/stats/groups（新建群分馆）
  if (normalizedPath === '/api/stats/groups' && request.method === 'POST') {
    if (!allowedOrigin) {
      return jsonResponse({ ok: false, error: '未授权的请求来源。' }, 403, null);
    }
    const auth = verifyStatsPasscode(request, env);
    if (!auth.ok) {
      return jsonResponse({ ok: false, error: auth.error }, auth.status, allowedOrigin);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: 'JSON 格式不正确。' }, 400, allowedOrigin);
    }
    const name = sanitizeText(body?.name, 40);
    const description = sanitizeText(body?.description || '', 120);
    if (name.length < 2) {
      return jsonResponse(
        { ok: false, error: '群名称至少需要 2 个字符。' },
        400,
        allowedOrigin
      );
    }
    const groupId = makeGroupId(name);
    const createdAt = new Date().toISOString();
    try {
      await db
        .prepare(
          `INSERT INTO groups (id, name, description, created_at) VALUES (?, ?, ?, ?)`
        )
        .bind(groupId, name, description, createdAt)
        .run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/unique/i.test(msg)) {
        return jsonResponse(
          { ok: false, error: `已存在同名群分馆「${name}」，请换一个名称。` },
          409,
          allowedOrigin
        );
      }
      return jsonResponse(
        { ok: false, error: '创建群分馆失败，请稍后重试。' },
        500,
        allowedOrigin
      );
    }
    return jsonResponse(
      {
        ok: true,
        group: {
          id: groupId,
          name,
          description,
          createdAt,
          matchCount: 0,
          lastMatchAt: null,
        },
      },
      201,
      allowedOrigin
    );
  }

  // 3. DELETE /api/stats/groups/:id
  const groupDelMatch = normalizedPath.match(/^\/api\/stats\/groups\/([A-Za-z0-9_-]+)$/);
  if (groupDelMatch && request.method === 'DELETE') {
    if (!allowedOrigin) {
      return jsonResponse({ ok: false, error: '未授权的请求来源。' }, 403, null);
    }
    const auth = verifyStatsPasscode(request, env);
    if (!auth.ok) {
      return jsonResponse({ ok: false, error: auth.error }, auth.status, allowedOrigin);
    }
    const targetId = groupDelMatch[1];
    const cntRow = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM matches WHERE group_id = ?`)
      .bind(targetId)
      .first();
    if (Number(cntRow?.cnt || 0) > 0) {
      return jsonResponse(
        { ok: false, error: '该群已有历史战报记录，请先清空或删除对应对局后再删除群分馆。' },
        409,
        allowedOrigin
      );
    }
    await db.prepare(`DELETE FROM groups WHERE id = ?`).bind(targetId).run();
    return jsonResponse({ ok: true }, 200, allowedOrigin);
  }

  // 4. GET /api/stats/overview?groupId=...
  if (normalizedPath === '/api/stats/overview' && request.method === 'GET') {
    const groupId = sanitizeText(url.searchParams.get('groupId') || '', 64);
    const filterByGroup = Boolean(groupId && groupId !== 'all');

    const groupsRes = await db
      .prepare(
        `SELECT g.id, g.name, g.description, g.created_at,
                COUNT(m.id) AS match_count,
                MAX(m.started_at) AS last_match_at
         FROM groups g
         LEFT JOIN matches m ON m.group_id = g.id
         GROUP BY g.id
         ORDER BY match_count DESC, g.created_at ASC`
      )
      .all();

    const groups = (groupsRes.results || []).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description || '',
      createdAt: row.created_at,
      matchCount: Number(row.match_count || 0),
      lastMatchAt: row.last_match_at || null,
    }));
    const groupNameMap = new Map(groups.map((g) => [g.id, g.name]));

    const matchesStmt = filterByGroup
      ? db
          .prepare(
            `SELECT id, group_id, title, started_at, ended_at, duration_minutes,
                    total_turns, map_script, game_speed, winning_team, victory_type,
                    mods_json, uploaded_by, notes, created_at
             FROM matches WHERE group_id = ? ORDER BY started_at DESC LIMIT 60`
          )
          .bind(groupId)
      : db.prepare(
          `SELECT id, group_id, title, started_at, ended_at, duration_minutes,
                  total_turns, map_script, game_speed, winning_team, victory_type,
                  mods_json, uploaded_by, notes, created_at
           FROM matches ORDER BY started_at DESC LIMIT 60`
        );

    const playersStmt = filterByGroup
      ? db
          .prepare(
            `SELECT match_id, slot, network_id, player_name, team, is_winner,
                    civ_type, civ_name, leader_type, leader_name,
                    kills_count, deaths_count, kill_strength, death_strength, kd_ratio,
                    luxuries_unique, luxuries_total,
                    final_science, final_culture, final_food, final_production,
                    final_cities, final_population, final_score
             FROM match_players WHERE group_id = ?`
          )
          .bind(groupId)
      : db.prepare(
          `SELECT match_id, slot, network_id, player_name, team, is_winner,
                  civ_type, civ_name, leader_type, leader_name,
                  kills_count, deaths_count, kill_strength, death_strength, kd_ratio,
                  luxuries_unique, luxuries_total,
                  final_science, final_culture, final_food, final_production,
                  final_cities, final_population, final_score
           FROM match_players`
        );

    const [matchesRes, playersRes] = await Promise.all([
      matchesStmt.all(),
      playersStmt.all(),
    ]);

    const playersByMatch = new Map();
    const playerAgg = new Map();
    const leaderAgg = new Map();

    for (const row of playersRes.results || []) {
      const mapped = {
        slot: Number(row.slot),
        networkId: row.network_id,
        playerName: row.player_name,
        team: Number(row.team),
        isWinner: Boolean(row.is_winner),
        civType: row.civ_type,
        civName: row.civ_name,
        leaderType: row.leader_type,
        leaderName: row.leader_name,
        killsCount: Number(row.kills_count || 0),
        deathsCount: Number(row.deaths_count || 0),
        killStrength: Number(row.kill_strength || 0),
        deathStrength: Number(row.death_strength || 0),
        kdRatio: Number(row.kd_ratio || 0),
        luxuriesUnique: Number(row.luxuries_unique || 0),
        luxuriesTotal: Number(row.luxuries_total || 0),
        finalScience: Number(row.final_science || 0),
        finalCulture: Number(row.final_culture || 0),
        finalFood: Number(row.final_food || 0),
        finalProduction: Number(row.final_production || 0),
        finalCities: Number(row.final_cities || 0),
        finalPopulation: Number(row.final_population || 0),
        finalScore: Number(row.final_score || 0),
      };

      const arr = playersByMatch.get(row.match_id) || [];
      arr.push(mapped);
      playersByMatch.set(row.match_id, arr);

      // 聚合玩家生涯
      const pKey = mapped.networkId;
      let pa = playerAgg.get(pKey);
      if (!pa) {
        pa = {
          networkId: mapped.networkId,
          latestName: mapped.playerName,
          matches: 0,
          wins: 0,
          totalKills: 0,
          totalDeaths: 0,
          totalKillStr: 0,
          totalDeathStr: 0,
          sumScience: 0,
          sumCulture: 0,
          sumFood: 0,
          sumProduction: 0,
          sumLuxUnique: 0,
          leaderCounts: new Map(),
        };
        playerAgg.set(pKey, pa);
      }
      pa.latestName = mapped.playerName || pa.latestName;
      pa.matches += 1;
      if (mapped.isWinner) pa.wins += 1;
      pa.totalKills += mapped.killsCount;
      pa.totalDeaths += mapped.deathsCount;
      pa.totalKillStr += mapped.killStrength;
      pa.totalDeathStr += mapped.deathStrength;
      pa.sumScience += mapped.finalScience;
      pa.sumCulture += mapped.finalCulture;
      pa.sumFood += mapped.finalFood;
      pa.sumProduction += mapped.finalProduction;
      pa.sumLuxUnique += mapped.luxuriesUnique;
      if (mapped.leaderName) {
        pa.leaderCounts.set(
          mapped.leaderName,
          (pa.leaderCounts.get(mapped.leaderName) || 0) + 1
        );
      }

      // 聚合领袖榜
      const lKey = mapped.leaderType || mapped.leaderName;
      if (lKey) {
        let la = leaderAgg.get(lKey);
        if (!la) {
          la = {
            leaderType: mapped.leaderType || lKey,
            leaderName: mapped.leaderName || lKey,
            civName: mapped.civName || '',
            picks: 0,
            wins: 0,
            totalKillStr: 0,
            totalDeathStr: 0,
            sumScience: 0,
            sumProduction: 0,
          };
          leaderAgg.set(lKey, la);
        }
        la.picks += 1;
        if (mapped.isWinner) la.wins += 1;
        la.totalKillStr += mapped.killStrength;
        la.totalDeathStr += mapped.deathStrength;
        la.sumScience += mapped.finalScience;
        la.sumProduction += mapped.finalProduction;
      }
    }

    const matches = (matchesRes.results || []).map((m) => {
      const mods = parseJsonSafe(m.mods_json, []);
      const list = (playersByMatch.get(m.id) || []).sort(
        (a, b) => a.team - b.team || a.slot - b.slot
      );
      return {
        id: m.id,
        groupId: m.group_id,
        groupName: groupNameMap.get(m.group_id) || m.group_id,
        title: m.title,
        startedAt: m.started_at,
        endedAt: m.ended_at,
        durationMinutes: Number(m.duration_minutes || 0),
        totalTurns: Number(m.total_turns || 0),
        mapScript: m.map_script || '',
        gameSpeed: m.game_speed || '',
        winningTeam:
          m.winning_team === null || m.winning_team === undefined
            ? null
            : Number(m.winning_team),
        victoryType: m.victory_type || 'gg',
        modCount: Array.isArray(mods) ? mods.length : 0,
        mods: Array.isArray(mods) ? mods.slice(0, 6) : [],
        uploadedBy: m.uploaded_by || '',
        notes: m.notes || '',
        players: list,
      };
    });

    const playerLeaderboard = Array.from(playerAgg.values())
      .map((pa) => {
        let favoriteLeader = '';
        let bestCount = 0;
        for (const [lname, cnt] of pa.leaderCounts.entries()) {
          if (cnt > bestCount) {
            bestCount = cnt;
            favoriteLeader = lname;
          }
        }
        const kdRatio =
          pa.totalDeathStr > 0
            ? toSafeNum(pa.totalKillStr / pa.totalDeathStr, 0, 999, 2)
            : pa.totalDeaths > 0
              ? toSafeNum(pa.totalKills / pa.totalDeaths, 0, 999, 2)
              : toSafeNum(pa.totalKills, 0, 99, 2);
        return {
          networkId: pa.networkId,
          playerName: pa.latestName,
          matches: pa.matches,
          wins: pa.wins,
          winRate: pa.matches > 0 ? Math.round((pa.wins / pa.matches) * 1000) / 10 : 0,
          totalKills: pa.totalKills,
          totalDeaths: pa.totalDeaths,
          totalKillStrength: pa.totalKillStr,
          totalDeathStrength: pa.totalDeathStr,
          kdRatio,
          avgScience: toSafeNum(pa.sumScience / pa.matches, 0, 999_999, 1),
          avgCulture: toSafeNum(pa.sumCulture / pa.matches, 0, 999_999, 1),
          avgFood: toSafeNum(pa.sumFood / pa.matches, 0, 999_999, 1),
          avgProduction: toSafeNum(pa.sumProduction / pa.matches, 0, 999_999, 1),
          avgLuxuriesUnique: toSafeNum(pa.sumLuxUnique / pa.matches, 0, 99, 1),
          favoriteLeader,
        };
      })
      .sort((a, b) => b.matches - a.matches || b.winRate - a.winRate || b.kdRatio - a.kdRatio);

    const leaderLeaderboard = Array.from(leaderAgg.values())
      .map((la) => ({
        leaderType: la.leaderType,
        leaderName: la.leaderName,
        civName: la.civName,
        picks: la.picks,
        wins: la.wins,
        winRate: la.picks > 0 ? Math.round((la.wins / la.picks) * 1000) / 10 : 0,
        avgKdRatio:
          la.totalDeathStr > 0
            ? toSafeNum(la.totalKillStr / la.totalDeathStr, 0, 999, 2)
            : 0,
        avgScience: toSafeNum(la.sumScience / la.picks, 0, 999_999, 1),
        avgProduction: toSafeNum(la.sumProduction / la.picks, 0, 999_999, 1),
      }))
      .sort((a, b) => b.picks - a.picks || b.winRate - a.winRate);

    const totalTurns = matches.reduce((sum, item) => sum + item.totalTurns, 0);

    return jsonResponse(
      {
        ok: true,
        groups,
        totals: {
          groupCount: groups.length,
          matchCount: matches.length,
          uniquePlayerCount: playerLeaderboard.length,
          totalTurns,
        },
        matches,
        playerLeaderboard,
        leaderLeaderboard,
      },
      200,
      allowedOrigin,
      { 'Cache-Control': 'public, max-age=15' }
    );
  }

  // 5. GET /api/stats/matches/:id（单局完整复盘含科/文/粮/锤曲线与全量 Mod）
  const matchDetailMatch = normalizedPath.match(/^\/api\/stats\/matches\/([A-Za-z0-9_-]+)$/);
  if (matchDetailMatch && request.method === 'GET') {
    const matchId = matchDetailMatch[1];
    const row = await db
      .prepare(`SELECT * FROM matches WHERE id = ?`)
      .bind(matchId)
      .first();
    if (!row) {
      return jsonResponse({ ok: false, error: '未找到该场对局记录。' }, 404, allowedOrigin);
    }
    const [groupRow, playersRes] = await Promise.all([
      db.prepare(`SELECT name FROM groups WHERE id = ?`).bind(row.group_id).first(),
      db
        .prepare(`SELECT * FROM match_players WHERE match_id = ? ORDER BY team ASC, slot ASC`)
        .bind(matchId)
        .all(),
    ]);

    const players = (playersRes.results || []).map((p) => ({
      slot: Number(p.slot),
      networkId: p.network_id,
      playerName: p.player_name,
      team: Number(p.team),
      isWinner: Boolean(p.is_winner),
      civType: p.civ_type,
      civName: p.civ_name,
      leaderType: p.leader_type,
      leaderName: p.leader_name,
      killsCount: Number(p.kills_count || 0),
      deathsCount: Number(p.deaths_count || 0),
      killStrength: Number(p.kill_strength || 0),
      deathStrength: Number(p.death_strength || 0),
      kdRatio: Number(p.kd_ratio || 0),
      luxuriesUnique: Number(p.luxuries_unique || 0),
      luxuriesTotal: Number(p.luxuries_total || 0),
      finalScience: Number(p.final_science || 0),
      finalCulture: Number(p.final_culture || 0),
      finalFood: Number(p.final_food || 0),
      finalProduction: Number(p.final_production || 0),
      finalCities: Number(p.final_cities || 0),
      finalPopulation: Number(p.final_population || 0),
      finalScore: Number(p.final_score || 0),
    }));

    const rawStoredCurves = parseJsonSafe(row.curves_json, {});
    const isWrappedV2 =
      rawStoredCurves &&
      typeof rawStoredCurves === 'object' &&
      rawStoredCurves._v === 2;
    const unpackedCurves = isWrappedV2
      ? rawStoredCurves.curves || {}
      : rawStoredCurves;
    const unpackedReplay = isWrappedV2 ? rawStoredCurves.replay || null : null;

    return jsonResponse(
      {
        ok: true,
        match: {
          id: row.id,
          groupId: row.group_id,
          groupName: groupRow?.name || row.group_id,
          title: row.title,
          startedAt: row.started_at,
          endedAt: row.ended_at,
          durationMinutes: Number(row.duration_minutes || 0),
          totalTurns: Number(row.total_turns || 0),
          mapScript: row.map_script || '',
          gameSpeed: row.game_speed || '',
          winningTeam:
            row.winning_team === null || row.winning_team === undefined
              ? null
              : Number(row.winning_team),
          victoryType: row.victory_type || 'gg',
          mods: parseJsonSafe(row.mods_json, []),
          turns: parseJsonSafe(row.turns_json, []),
          curves: unpackedCurves,
          replay: unpackedReplay,
          uploadedBy: row.uploaded_by || '',
          notes: row.notes || '',
          createdAt: row.created_at,
          players,
        },
      },
      200,
      allowedOrigin,
      { 'Cache-Control': 'public, max-age=30' }
    );
  }

  // 6. POST /api/stats/matches（上传或更新一场群车战报）
  if (normalizedPath === '/api/stats/matches' && request.method === 'POST') {
    if (!allowedOrigin) {
      return jsonResponse({ ok: false, error: '未授权的请求来源。' }, 403, null);
    }
    const auth = verifyStatsPasscode(request, env);
    if (!auth.ok) {
      return jsonResponse({ ok: false, error: auth.error }, auth.status, allowedOrigin);
    }
    const clientIp =
      request.headers.get('CF-Connecting-IP') ||
      request.headers.get('X-Forwarded-For') ||
      'unknown';
    if (isRateLimited(ipStatsWriteHistory, clientIp, STATS_WRITE_MAX_REQUESTS)) {
      return jsonResponse(
        { ok: false, error: '上传过于频繁，请稍等片刻再试。' },
        429,
        allowedOrigin
      );
    }
    const contentLength = Number(request.headers.get('Content-Length') || '0');
    if (contentLength > STATS_MAX_PAYLOAD_BYTES) {
      return jsonResponse(
        { ok: false, error: '战报体积超过 1MB 上限，请检查数据是否损坏。' },
        413,
        allowedOrigin
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: '请求体不是合法 JSON。' }, 400, allowedOrigin);
    }

    const sanitized = sanitizeIncomingMatch(body);
    if (!sanitized.ok) {
      return jsonResponse({ ok: false, error: sanitized.error }, 400, allowedOrigin);
    }
    const m = sanitized.match;

    // 确认所属群存在
    const groupExists = await db
      .prepare(`SELECT id FROM groups WHERE id = ?`)
      .bind(m.groupId)
      .first();
    if (!groupExists) {
      return jsonResponse(
        { ok: false, error: '所选群分馆不存在，请先新建或刷新群列表。' },
        400,
        allowedOrigin
      );
    }

    const stmts = [
      db
        .prepare(
          `INSERT OR REPLACE INTO matches (
            id, group_id, title, started_at, ended_at, duration_minutes, total_turns,
            map_script, game_speed, winning_team, victory_type,
            mods_json, turns_json, curves_json, uploaded_by, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          m.id,
          m.groupId,
          m.title,
          m.startedAt,
          m.endedAt,
          m.durationMinutes,
          m.totalTurns,
          m.mapScript,
          m.gameSpeed,
          m.winningTeam,
          m.victoryType,
          JSON.stringify(m.mods),
          JSON.stringify(m.turns),
          JSON.stringify(
            m.replay
              ? { _v: 2, curves: m.curves, replay: m.replay }
              : m.curves
          ),
          m.uploadedBy,
          m.notes,
          m.createdAt
        ),
      db.prepare(`DELETE FROM match_players WHERE match_id = ?`).bind(m.id),
    ];

    for (const p of m.players) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO match_players (
              match_id, group_id, slot, network_id, player_name, team, is_winner,
              civ_type, civ_name, leader_type, leader_name,
              kills_count, deaths_count, kill_strength, death_strength, kd_ratio,
              luxuries_unique, luxuries_total,
              final_science, final_culture, final_food, final_production,
              final_cities, final_population, final_score
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            m.id,
            m.groupId,
            p.slot,
            p.networkId,
            p.playerName,
            p.team,
            p.isWinner,
            p.civType,
            p.civName,
            p.leaderType,
            p.leaderName,
            p.killsCount,
            p.deathsCount,
            p.killStrength,
            p.deathStrength,
            p.kdRatio,
            p.luxuriesUnique,
            p.luxuriesTotal,
            p.finalScience,
            p.finalCulture,
            p.finalFood,
            p.finalProduction,
            p.finalCities,
            p.finalPopulation,
            p.finalScore
          )
      );
    }

    await db.batch(stmts);
    return jsonResponse(
      { ok: true, matchId: m.id, playerCount: m.players.length },
      201,
      allowedOrigin
    );
  }

  // 7. DELETE /api/stats/matches/:id
  if (matchDetailMatch && request.method === 'DELETE') {
    if (!allowedOrigin) {
      return jsonResponse({ ok: false, error: '未授权的请求来源。' }, 403, null);
    }
    const auth = verifyStatsPasscode(request, env);
    if (!auth.ok) {
      return jsonResponse({ ok: false, error: auth.error }, auth.status, allowedOrigin);
    }
    const matchId = matchDetailMatch[1];
    await db.batch([
      db.prepare(`DELETE FROM match_players WHERE match_id = ?`).bind(matchId),
      db.prepare(`DELETE FROM matches WHERE id = ?`).bind(matchId),
    ]);
    return jsonResponse({ ok: true }, 200, allowedOrigin);
  }

  return jsonResponse({ ok: false, error: 'Not Found' }, 404, allowedOrigin);
}

export default {
  async fetch(request, env) {
    const allowedOrigin = resolveAllowedOrigin(request, env);

    if (request.method === 'OPTIONS') {
      if (!allowedOrigin) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': allowedOrigin,
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers':
            'Content-Type, Accept, X-Stats-Passcode',
          'Access-Control-Max-Age': '86400',
          Vary: 'Origin',
        },
      });
    }

    const url = new URL(request.url);
    const normalizedPath = url.pathname.replace(/\/+$/, '') || '/';

    if (normalizedPath.startsWith('/api/stats/')) {
      return handleStatsRoutes(request, env, allowedOrigin, url, normalizedPath);
    }

    if (normalizedPath === '/api/steam-inspect') {
      if (request.method !== 'GET') {
        return jsonResponse(
          { ok: false, error: 'Method Not Allowed' },
          405,
          allowedOrigin
        );
      }
      return handleSteamInspect(request, env, allowedOrigin, url);
    }

    if (normalizedPath === '/api/steam-openid/start') {
      if (request.method !== 'GET') {
        return new Response('Method Not Allowed', { status: 405 });
      }
      return handleSteamOpenIdStart(request, env, url);
    }

    if (normalizedPath === '/api/steam-openid/callback') {
      if (request.method !== 'GET') {
        return new Response('Method Not Allowed', { status: 405 });
      }
      return handleSteamOpenIdCallback(request, env, url);
    }

    if (normalizedPath === '/api/steam-openid/verify-proof') {
      if (request.method !== 'GET') {
        return jsonResponse(
          { ok: false, error: 'Method Not Allowed' },
          405,
          allowedOrigin
        );
      }
      return handleVerifyOpenIdProof(request, env, allowedOrigin, url);
    }

    if (normalizedPath !== '/' && normalizedPath !== '/api/feedback') {
      return jsonResponse(
        { ok: false, error: 'Not Found' },
        404,
        allowedOrigin
      );
    }

    if (request.method === 'GET') {
      return handleGetIssues(env, allowedOrigin);
    }

    if (request.method === 'POST') {
      return handleCreateFeedback(request, env, allowedOrigin);
    }

    return jsonResponse(
      { ok: false, error: 'Method Not Allowed' },
      405,
      allowedOrigin
    );
  },
};
