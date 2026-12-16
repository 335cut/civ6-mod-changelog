import { getConfiguredFeedbackEndpoint } from './feedback-format';

const STEAM_ID64_REGEX = /^\d{17}$/;

/** 房主发给玩家的 Steam OpenID 点名自证邀请 */
export interface OpenIdChallengeInvite {
  expectedSteamId: string;
  challenge: string;
  lobbyName?: string;
}

/** Worker 服务端验签通过后的防伪凭证载荷 */
export interface OpenIdProofData {
  verifiedSteamId: string;
  expectedSteamId: string | null;
  challenge: string | null;
  lobbyName: string | null;
  matched: boolean;
  steamPersonaName: string;
  steamAvatarUrl: string | null;
  issuedAt: string;
  expiresAt: string;
}

/** 服务端核验防伪凭证的返回结构 */
export interface OpenIdProofVerifyResponse {
  ok: boolean;
  valid: boolean;
  expired: boolean;
  reason?: string;
  error?: string;
  data?: OpenIdProofData;
}

const OPENID_ERROR_MESSAGES: Record<string, string> = {
  cancelled: '你已取消 Steam 官方登录自证，未生成防伪凭证。',
  state_invalid: '自证会话签名无效，请重新发起一次 Steam OpenID 自证。',
  state_expired: '该自证登录会话已超时（超过 10 分钟），请重新点击登录按钮。',
  steam_verify_timeout: '连接 Valve 官方验证服务器超时，请稍后重试。',
  steam_verify_failed: 'Valve 官方 OpenID 签名校验未通过，请重试。',
  invalid_claimed_id: '未能从 Steam 回调中读取合法的 17 位 SteamID64。',
  server_secret_missing: 'Worker 服务端尚未配置签名所需的环境变量，请联系管理员。',
};

/**
 * 读取 Cloudflare Worker 的 origin（复用已配置的 VITE_FEEDBACK_ENDPOINT）
 */
export function getOpenIdWorkerOrigin(): string | null {
  const endpoint = getConfiguredFeedbackEndpoint();
  if (!endpoint) {
    return null;
  }
  try {
    return new URL(endpoint).origin;
  } catch {
    return null;
  }
}

/**
 * 生成易读的 4 位随机挑战码（例如 TP-7392）
 */
export function generateChallengeCode(): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `TP-${rand}`;
}

/**
 * 将 Worker 返回的 openid_err 错误码转为友好中文提示
 */
export function formatOpenIdErrorCode(code: string | null): string | null {
  if (!code) {
    return null;
  }
  return (
    OPENID_ERROR_MESSAGES[code] ??
    `Steam 官方自证未完成（错误码：${code}），请重试。`
  );
}

/**
 * 解析当前页面 URL 中的 OpenID 自证相关参数
 */
export function parseOpenIdRouteFromUrl(search: string): {
  hasOpenIdParams: boolean;
  invite: OpenIdChallengeInvite | null;
  proof: string | null;
  errorMessage: string | null;
} {
  const params = new URLSearchParams(search);
  const rawVerifyId = (params.get('verify_id') ?? '').trim();
  const rawChallenge = (params.get('ch') ?? '').trim().slice(0, 24);
  const rawName = (params.get('vname') ?? '').trim().slice(0, 36);
  const rawProof = (params.get('proof') ?? '').trim();
  const rawErr = (params.get('openid_err') ?? '').trim();

  const invite: OpenIdChallengeInvite | null = STEAM_ID64_REGEX.test(rawVerifyId)
    ? {
        expectedSteamId: rawVerifyId,
        challenge: rawChallenge || generateChallengeCode(),
        lobbyName: rawName || undefined,
      }
    : null;

  const proof = rawProof.length > 16 ? rawProof : null;
  const errorMessage = formatOpenIdErrorCode(rawErr || null);
  const hasOpenIdParams = Boolean(invite || proof || errorMessage);

  return { hasOpenIdParams, invite, proof, errorMessage };
}

/**
 * 构造房主发给嫌疑人的点名自证链接
 */
export function buildOpenIdInviteUrl(invite: OpenIdChallengeInvite): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://maoka.top';
  const pathname =
    typeof window !== 'undefined' && window.location?.pathname
      ? window.location.pathname
      : '/';

  const params = new URLSearchParams({
    tab: 'blacklist',
    verify_id: invite.expectedSteamId,
    ch: invite.challenge,
  });
  if (invite.lobbyName) {
    params.set('vname', invite.lobbyName);
  }
  return `${origin}${pathname}?${params.toString()}`;
}

/**
 * 构造房主一键复制发公屏/群聊的自证邀请文案
 */
export function buildOpenIdInviteChatText(
  invite: OpenIdChallengeInvite
): string {
  const link = buildOpenIdInviteUrl(invite);
  const targetLabel = invite.lobbyName
    ? `${invite.lobbyName} (${invite.expectedSteamId})`
    : invite.expectedSteamId;
  return `【Steam 官方身份自证｜挑战码 ${invite.challenge}】请 ${targetLabel} 打开下方链接点击「Steam 官方登录」完成 1 秒自证（支持隐身/私密，无需改名，不收集密码），完成后把防伪回执发回群里即可：${link}`;
}

/**
 * 构造跳转到 Cloudflare Worker -> Valve 官方 OpenID 登录页的直达地址
 */
export function buildWorkerOpenIdStartUrl(options?: {
  expectedSteamId?: string;
  challenge?: string;
  lobbyName?: string;
}): string | null {
  const workerOrigin = getOpenIdWorkerOrigin();
  if (!workerOrigin) {
    return null;
  }

  const returnOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://maoka.top';

  const params = new URLSearchParams({
    return_origin: returnOrigin,
  });
  if (
    options?.expectedSteamId &&
    STEAM_ID64_REGEX.test(options.expectedSteamId)
  ) {
    params.set('expected', options.expectedSteamId);
  }
  if (options?.challenge) {
    params.set('challenge', options.challenge.trim().slice(0, 24));
  }
  if (options?.lobbyName) {
    params.set('name', options.lobbyName.trim().slice(0, 36));
  }

  return `${workerOrigin}/api/steam-openid/start?${params.toString()}`;
}

/**
 * 构造带防伪签名的自证回执分享链接（玩家发回给房主验伪）
 */
export function buildOpenIdProofShareUrl(proof: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://maoka.top';
  const pathname =
    typeof window !== 'undefined' && window.location?.pathname
      ? window.location.pathname
      : '/';
  const params = new URLSearchParams({
    tab: 'blacklist',
    proof,
  });
  return `${origin}${pathname}?${params.toString()}`;
}

/**
 * 从用户粘贴的整段文本或链接中提取 proof 凭证字符串
 */
export function extractProofFromText(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // 1. 尝试从链接参数 ?proof=... 中提取
  const urlMatch = trimmed.match(/[?&]proof=([A-Za-z0-9_.-]+)/);
  if (urlMatch && urlMatch[1].includes('.')) {
    return urlMatch[1];
  }

  // 2. 尝试直接匹配 <base64url>.<base64url> 凭证本体
  const tokenMatch = trimmed.match(/\b([A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,})\b/);
  if (tokenMatch) {
    return tokenMatch[1];
  }

  return null;
}

/**
 * 调用 Worker 服务端接口校验防伪自证凭证的 HMAC-SHA256 签名与有效期
 */
export async function verifyProofWithWorker(
  proof: string,
  signal?: AbortSignal
): Promise<OpenIdProofVerifyResponse> {
  const workerOrigin = getOpenIdWorkerOrigin();
  if (!workerOrigin) {
    return {
      ok: false,
      valid: false,
      expired: false,
      error: '当前站点未配置 Cloudflare Worker 地址，无法执行服务端防伪验签。',
    };
  }

  try {
    const resp = await fetch(
      `${workerOrigin}/api/steam-openid/verify-proof?proof=${encodeURIComponent(
        proof
      )}`,
      {
        headers: { Accept: 'application/json' },
        signal,
      }
    );

    if (resp.status === 404) {
      return {
        ok: false,
        valid: false,
        expired: false,
        error:
          'Cloudflare Worker 尚未更新至支持 OpenID 自证的版本，请将最新 worker/src/index.js 重新部署。',
      };
    }

    const payload = (await resp.json().catch(() => null)) as
      | OpenIdProofVerifyResponse
      | null;

    if (!resp.ok || !payload) {
      return {
        ok: false,
        valid: false,
        expired: false,
        error:
          payload?.error || `服务端验签请求失败（HTTP ${resp.status}），请稍后重试。`,
      };
    }

    return payload;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      valid: false,
      expired: false,
      error: '无法连接 Cloudflare Worker 验签服务，请检查网络后重试。',
    };
  }
}

/**
 * 格式化 ISO 时间字符串为简明本地时间（HH:mm:ss）
 */
export function formatShortLocalTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/**
 * 计算剩余有效分钟数
 */
export function getRemainingMinutes(expiresAtIso: string): number {
  const ts = Date.parse(expiresAtIso);
  if (Number.isNaN(ts)) {
    return 0;
  }
  return Math.max(0, Math.ceil((ts - Date.now()) / 60_000));
}
