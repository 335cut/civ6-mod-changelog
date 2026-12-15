import {
  FEEDBACK_KIND_OPTIONS,
  FEEDBACK_MODULE_OPTIONS,
  FEEDBACK_REPO_CONFIG,
  type FeedbackDraft,
  type FeedbackKind,
  type FeedbackKindMeta,
  type FeedbackModule,
} from '../types/feedback';

const MAX_TITLE_LENGTH = 80;
const MAX_DETAILS_LENGTH = 2000;
const MAX_ENV_LENGTH = 180;
const MAX_AUTHOR_LENGTH = 40;

/**
 * 读取可选的在线直传接口地址（支持 Formspree / Web3Forms / 自建 FastAPI 后端）
 * NOTE: 仅接受合法的 https:// 或本地 http://127.0.0.1 接口，防止误配置引发不安全提交。
 */
export function getConfiguredFeedbackEndpoint(): string | null {
  const raw = (import.meta.env.VITE_FEEDBACK_ENDPOINT ?? '').trim();
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' &&
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'))
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 校验外链是否使用安全的 http/https 协议
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * 获取反馈类型对应的元数据
 */
export function getFeedbackKindMeta(kind: FeedbackKind): FeedbackKindMeta {
  return (
    FEEDBACK_KIND_OPTIONS.find((item) => item.id === kind) ??
    FEEDBACK_KIND_OPTIONS[0]
  );
}

/**
 * 获取反馈模块中文名称
 */
export function getFeedbackModuleLabel(module: FeedbackModule): string {
  return (
    FEEDBACK_MODULE_OPTIONS.find((item) => item.id === module)?.label ??
    '整合包与网站'
  );
}

/**
 * 校验反馈表单输入
 */
export function validateFeedbackDraft(
  draft: FeedbackDraft
): { ok: boolean; error?: string } {
  const title = draft.title.trim();
  const details = draft.details.trim();

  if (!title) {
    return { ok: false, error: '请填写简短标题（例如涉及的文明、建筑或问题概要）。' };
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return { ok: false, error: `标题长度不能超过 ${MAX_TITLE_LENGTH} 个字符。` };
  }
  if (!details) {
    return { ok: false, error: '请填写详细说明，便于准确复现或评估平衡建议。' };
  }
  if (details.length < 6) {
    return { ok: false, error: '详细说明至少填写 6 个字符，信息越清晰越容易快速响应。' };
  }
  if (details.length > MAX_DETAILS_LENGTH) {
    return {
      ok: false,
      error: `详细说明不能超过 ${MAX_DETAILS_LENGTH} 个字符。`,
    };
  }
  if (draft.environment.trim().length > MAX_ENV_LENGTH) {
    return { ok: false, error: `补充环境信息不能超过 ${MAX_ENV_LENGTH} 个字符。` };
  }
  if (draft.author.trim().length > MAX_AUTHOR_LENGTH) {
    return { ok: false, error: `署名不能超过 ${MAX_AUTHOR_LENGTH} 个字符。` };
  }

  return { ok: true };
}

/**
 * 构造规范化的 GitHub Issue 标题
 */
export function buildFeedbackIssueTitle(draft: FeedbackDraft): string {
  const kindMeta = getFeedbackKindMeta(draft.kind);
  const moduleLabel = getFeedbackModuleLabel(draft.module);
  return `${kindMeta.titlePrefix}[${moduleLabel}] ${draft.title.trim()}`;
}

/**
 * 构造用于 GitHub Issues 的规范 Markdown 正文
 */
export function buildFeedbackMarkdownBody(draft: FeedbackDraft): string {
  const kindMeta = getFeedbackKindMeta(draft.kind);
  const moduleLabel = getFeedbackModuleLabel(draft.module);
  const version = draft.version.trim() || '未注明';
  const author = draft.author.trim() || '匿名玩家';
  const env = draft.environment.trim();

  const lines: string[] = [
    `### 反馈信息`,
    `- **反馈类型**：${kindMeta.label}`,
    `- **关联模块**：${moduleLabel}`,
    `- **模组版本**：${version}`,
    `- **反馈玩家**：${author}`,
  ];

  if (env) {
    lines.push(`- **补充环境 / 截图说明**：${env}`);
  }

  lines.push('', '### 详细说明', draft.details.trim());
  lines.push('', '---', '> 提交自 New Team PVP Balanced CN 更新日志站反馈窗口');

  return lines.join('\n');
}

/**
 * 构造用于 QQ / 微信群或 Steam 评论区一键粘贴的清爽纯文本反馈模板
 */
export function buildFeedbackChatTemplate(draft: FeedbackDraft): string {
  const kindMeta = getFeedbackKindMeta(draft.kind);
  const moduleLabel = getFeedbackModuleLabel(draft.module);
  const version = draft.version.trim() || '未注明';
  const author = draft.author.trim() || '匿名玩家';
  const env = draft.environment.trim();

  const lines: string[] = [
    `【${kindMeta.label}｜${moduleLabel}】${draft.title.trim()}`,
    `版本：${version} ｜ 反馈人：${author}`,
  ];

  if (env) {
    lines.push(`环境/补充：${env}`);
  }

  lines.push('详情：', draft.details.trim());
  return lines.join('\n');
}

/**
 * 生成预填好标题、标签与正文的 GitHub New Issue 跳转链接
 * NOTE: 限制 query 长度以防浏览器 URL 过长被截断。
 */
export function buildGitHubNewIssueUrl(draft: FeedbackDraft): string {
  const kindMeta = getFeedbackKindMeta(draft.kind);
  const title = buildFeedbackIssueTitle(draft);
  const body = buildFeedbackMarkdownBody(draft).slice(0, 3500);
  const params = new URLSearchParams({
    title,
    labels: kindMeta.githubLabel,
    body,
  });
  return `${FEEDBACK_REPO_CONFIG.newIssueBaseUrl}?${params.toString()}`;
}

export interface DirectSubmitResult {
  ok: boolean;
  issueNumber?: number;
  issueUrl?: string;
  error?: string;
}

/**
 * 将反馈直接提交到预留的在线接口（Cloudflare Worker / Formspree / 自建后端）
 */
export async function submitFeedbackToEndpoint(
  endpoint: string,
  draft: FeedbackDraft,
  honeypotValue = ''
): Promise<DirectSubmitResult> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        source: 'civ6-mod-changelog',
        kind: draft.kind,
        kindLabel: getFeedbackKindMeta(draft.kind).label,
        module: draft.module,
        moduleLabel: getFeedbackModuleLabel(draft.module),
        version: draft.version.trim() || '未注明',
        title: buildFeedbackIssueTitle(draft),
        rawTitle: draft.title.trim(),
        details: draft.details.trim(),
        environment: draft.environment.trim(),
        author: draft.author.trim() || '匿名玩家',
        website: honeypotValue,
        submittedAt: new Date().toISOString(),
      }),
    });

    let payload: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = await response.json();
      if (parsed && typeof parsed === 'object') {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      // 兼容不返回 JSON 体的第三方表单服务
    }

    if (!response.ok) {
      const serverError =
        typeof payload?.error === 'string' && payload.error.trim()
          ? payload.error.trim()
          : `在线提交失败（HTTP ${response.status}），可改用下方「一键复制发群」。`;
      return {
        ok: false,
        error: serverError,
      };
    }

    const issueObj =
      payload?.issue && typeof payload.issue === 'object'
        ? (payload.issue as Record<string, unknown>)
        : null;
    const issueNumber =
      typeof issueObj?.number === 'number' ? issueObj.number : undefined;
    const issueUrl =
      typeof issueObj?.htmlUrl === 'string' && isSafeExternalUrl(issueObj.htmlUrl)
        ? issueObj.htmlUrl
        : undefined;

    // 防止被静默丢弃或后端未实际落库却误报“提交成功”
    if (payload?.ignored === true || payload?.ok === false) {
      return {
        ok: false,
        error: '提交未能写入反馈库，请刷新页面重试或点击「一键复制发群」。',
      };
    }

    return { ok: true, issueNumber, issueUrl };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return {
        ok: false,
        error:
          '提交超时（当前网络可能无法直连反馈服务器），请重试或点击左侧「一键复制发群」。',
      };
    }
    return {
      ok: false,
      error:
        '无法连接在线反馈服务器（国内直连偶发受限），请点击左侧「一键复制发群」直接发送。',
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * 将 ISO 时间字符串格式化为简洁中文相对/日期文案
 */
export function formatFeedbackDate(isoText: string): string {
  const date = new Date(isoText);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.floor(diffMs / 60000);
  if (diffMinutes < 1) {
    return '刚刚';
  }
  if (diffMinutes < 60) {
    return `${diffMinutes} 分钟前`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} 小时前`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 14) {
    return `${diffDays} 天前`;
  }

  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 将 Issue 正文清理为单段安全纯文本预览（绝不渲染原始 HTML）
 */
export function extractIssuePlainSummary(rawBody: string | null | undefined): string {
  if (!rawBody) {
    return '';
  }

  // 优先提取「### 详细说明」段落，让群友一眼看到核心问题描述
  const detailMatch = rawBody.match(/###\s*详细说明\s*([\s\S]*?)(?:\n---|$)/);
  const source = detailMatch ? detailMatch[1] : rawBody;

  const cleaned = source
    .replace(/```[\s\S]*?```/g, ' [代码片段] ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' [图片] ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= 130) {
    return cleaned;
  }
  return `${cleaned.slice(0, 130)}…`;
}
