/**
 * New Team PVP Balanced CN 更新日志 & 黑名单查房站 · Cloudflare Worker 中转与侦察服务
 *
 * 职责：
 * 1. GET  / 或 /api/feedback         —— 代理拉取仓库公开 GitHub Issues（提升国内访问速度）
 * 2. POST / 或 /api/feedback         —— 接收网页免登录反馈与黑名单提报，校验防刷后写入 GitHub Issues
 * 3. GET  /api/steam-inspect?ids=... —— 实时侦察 Steam 账号真身（防 LAN 局域网模拟器套皮）
 *    - 若配置了 STEAM_API_KEY (Secret)：走 Steam 官方 Web API 单次批量查全房（零限流、最完整）
 *    - 若未配置 STEAM_API_KEY：自动回退 Steam 公开资料 XML 模式（免 Key 开箱即用 + 边缘缓存）
 *
 * 环境变量（Cloudflare Worker -> Settings -> Variables and Secrets）：
 * - GITHUB_TOKEN (Secret):     仅授权单仓库 Issues (Read and write) 权限的 Fine-Grained PAT
 * - STEAM_API_KEY (Secret, 可选): Steam 官方 Web API Key，配置后可批量零限流侦察全房 Steam 真身
 * - GITHUB_OWNER (Text):       仓库所有者，默认 335cut
 * - GITHUB_REPO  (Text):       仓库名，默认 civ6-mod-changelog
 * - ALLOWED_ORIGINS (Text):    允许的来源白名单（英文逗号分隔）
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
const MAX_INSPECT_IDS = 16;

// 轻量边缘节点内存频控
const RATE_LIMIT_WINDOW_MS = 60_000;
const FEEDBACK_MAX_REQUESTS = 3;
const INSPECT_MAX_REQUESTS = 15;
const ipFeedbackHistory = new Map();
const ipInspectHistory = new Map();

/**
 * 校验请求来源是否在允许的 CORS 白名单中
 */
function resolveAllowedOrigin(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (!origin) {
    return null;
  }

  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return origin;
  }

  const configured = (
    env.ALLOWED_ORIGINS ||
    'https://maoka.top,https://www.maoka.top,https://335cut.github.io'
  )
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  if (configured.includes(origin.toLowerCase())) {
    return origin;
  }
  return null;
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

/**
 * 校验 Steam 头像链接白名单，防止返回不可信外部资源
 */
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

/**
 * 解码常见 XML / HTML 实体并剥离内嵌标签
 */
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

/**
 * 从 XML 文本中安全提取指定标签内容
 */
function extractXmlTag(xml, tagName) {
  const regex = new RegExp(
    `<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`,
    'i'
  );
  const match = xml.match(regex);
  return match ? decodeXmlText(match[1].trim()) : '';
}

/**
 * 将 Unix 秒时间戳格式化为 YYYY-MM-DD
 */
function formatUnixDate(unixSeconds) {
  if (typeof unixSeconds !== 'number' || !Number.isFinite(unixSeconds) || unixSeconds <= 0) {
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

/**
 * 带超时控制的 fetch 辅助函数
 */
async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 引擎 A：使用 Steam 官方 Web API 批量查询全房玩家（配置 STEAM_API_KEY 后启用）
 */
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
      typeof p.gameid === 'string' && /^\d+$/.test(p.gameid)
        ? p.gameid
        : null;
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
      visibility === 3 ? 'public' : visibility === 1 ? 'private' : 'friendsonly';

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

/**
 * 引擎 B：免 Key 解析单个 Steam 公开资料 XML（带 Cloudflare 边缘缓存与优雅限流降级）
 */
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
        fetchError: 'Steam 公开接口临时限流（HTTP 429），可稍后重试或在 Worker 配置免费 STEAM_API_KEY 彻底免限流。',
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

    const inGameBlockMatch = xml.match(/<inGameInfo>([\s\S]*?)<\/inGameInfo>/i);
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

/**
 * 限制并发批次执行公开 XML 查询，避免瞬时高并发触发 Steam 429
 */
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
 * 处理 GET /api/steam-inspect：实时侦察全房 Steam 账号真身（防 LAN 套皮）
 */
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
    typeof env.STEAM_API_KEY === 'string' && env.STEAM_API_KEY.trim().length > 0;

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
    // 若配置了 Web API Key 但临时故障，自动回退公开 XML 兜底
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

/**
 * 构造服务端可信的 GitHub Issue Markdown 正文（不信任客户端传入的现成 Markdown）
 */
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

/**
 * 处理 GET：代理返回仓库公开 Issues（自动过滤 PR，输出精简安全字段）
 */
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

/**
 * 处理 POST：校验表单并代为在仓库创建 GitHub Issue
 */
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

  // 蜜罐反垃圾校验：隐藏字段非空时静默返回成功但不创建 Issue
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
