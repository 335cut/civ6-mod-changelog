/**
 * New Team PVP Balanced CN 更新日志站 · Cloudflare Worker 反馈中转服务
 *
 * 职责：
 * 1. GET  / 或 /api/feedback  —— 代理拉取仓库公开 GitHub Issues（提升国内访问速度并利用 Token 提高限流额度）
 * 2. POST / 或 /api/feedback  —— 接收网页免登录反馈，服务端严格校验与防刷后写入 GitHub Issues
 *
 * 必需环境变量（在 Cloudflare Worker -> Settings -> Variables and Secrets 中配置）：
 * - GITHUB_TOKEN (Secret): 仅授权单仓库 Issues (Read and write) 权限的 Fine-Grained PAT
 * - GITHUB_OWNER (Text):   仓库所有者，默认 335cut
 * - GITHUB_REPO  (Text):   仓库名，默认 civ6-mod-changelog
 * - ALLOWED_ORIGINS (Text): 允许的来源白名单（英文逗号分隔）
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

// 轻量边缘节点内存频控：单 IP 每 60 秒最多提交 3 次（防止恶意脚本刷单）
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 3;
const ipSubmitHistory = new Map();

/**
 * 校验请求来源是否在允许的 CORS 白名单中
 */
function resolveAllowedOrigin(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (!origin) {
    return null;
  }

  // 允许本地开发与预览调试
  if (
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  ) {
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
function isRateLimited(clientIp) {
  const now = Date.now();
  const prev = ipSubmitHistory.get(clientIp) || [];
  const recent = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipSubmitHistory.set(clientIp, recent);
    return true;
  }
  recent.push(now);
  ipSubmitHistory.set(clientIp, recent);

  // 控制 Map 体积，防止长驻实例无限增长
  if (ipSubmitHistory.size > 2000) {
    for (const [key, timestamps] of ipSubmitHistory.entries()) {
      if (timestamps.every((ts) => now - ts >= RATE_LIMIT_WINDOW_MS)) {
        ipSubmitHistory.delete(key);
      }
    }
  }
  return false;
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
      { ok: false, error: '服务端尚未配置 GITHUB_TOKEN 密钥，请联系管理员完成部署。' },
      500,
      allowedOrigin
    );
  }

  const contentLength = Number(request.headers.get('Content-Length') || '0');
  if (contentLength > 16_384) {
    return jsonResponse({ ok: false, error: '提交内容体积过大。' }, 413, allowedOrigin);
  }

  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'unknown';
  if (isRateLimited(clientIp)) {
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
    return jsonResponse({ ok: false, error: '请求格式不是合法 JSON。' }, 400, allowedOrigin);
  }

  if (!body || typeof body !== 'object') {
    return jsonResponse({ ok: false, error: '无效的反馈数据。' }, 400, allowedOrigin);
  }

  // 蜜罐反垃圾校验：隐藏字段非空时静默返回成功但不创建 Issue
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return jsonResponse({ ok: true, ignored: true }, 200, allowedOrigin);
  }

  const kindMeta = KIND_META[body.kind];
  if (!kindMeta) {
    return jsonResponse({ ok: false, error: '无效的反馈类型。' }, 400, allowedOrigin);
  }

  const moduleLabel = MODULE_LABELS[body.module] || '整合包与网站';
  const rawTitle = sanitizeText(body.rawTitle, 80);
  const details = sanitizeText(body.details, 2000);
  const version = sanitizeText(body.version, 32);
  const environment = sanitizeText(body.environment, 180);
  const author = sanitizeText(body.author, 40);

  if (!rawTitle) {
    return jsonResponse({ ok: false, error: '请填写反馈标题。' }, 400, allowedOrigin);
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
    if (normalizedPath !== '/' && normalizedPath !== '/api/feedback') {
      return jsonResponse({ ok: false, error: 'Not Found' }, 404, allowedOrigin);
    }

    if (request.method === 'GET') {
      return handleGetIssues(env, allowedOrigin);
    }

    if (request.method === 'POST') {
      return handleCreateFeedback(request, env, allowedOrigin);
    }

    return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405, allowedOrigin);
  },
};
