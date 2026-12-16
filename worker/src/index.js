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
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Accept';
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
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Accept',
          'Access-Control-Max-Age': '86400',
          Vary: 'Origin',
        },
      });
    }

    const url = new URL(request.url);
    const normalizedPath = url.pathname.replace(/\/+$/, '') || '/';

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
