import { useCallback, useRef, useState } from 'react';
import {
  FEEDBACK_REPO_CONFIG,
  type PublicFeedbackIssue,
} from '../types/feedback';
import {
  extractIssuePlainSummary,
  isSafeExternalUrl,
} from '../utils/feedback-format';

const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 8_000;

interface GitHubIssueApiItem {
  id?: unknown;
  number?: unknown;
  title?: unknown;
  state?: unknown;
  html_url?: unknown;
  comments?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
  body?: unknown;
  pull_request?: unknown;
  user?: {
    login?: unknown;
  } | null;
  labels?: Array<{
    name?: unknown;
    color?: unknown;
  }>;
}

/**
 * 校验并归一化 GitHub REST API 返回的 Issue 对象
 * NOTE: 过滤 Pull Request，并对 URL、标签色值做白名单清洗，确保渲染安全。
 */
function normalizeIssueItem(raw: GitHubIssueApiItem): PublicFeedbackIssue | null {
  if (raw.pull_request) {
    return null;
  }
  if (
    typeof raw.id !== 'number' ||
    typeof raw.number !== 'number' ||
    typeof raw.title !== 'string' ||
    typeof raw.html_url !== 'string' ||
    !isSafeExternalUrl(raw.html_url)
  ) {
    return null;
  }

  const state: 'open' | 'closed' = raw.state === 'closed' ? 'closed' : 'open';
  const labels = Array.isArray(raw.labels)
    ? raw.labels
        .filter(
          (item): item is { name: string; color?: string } =>
            typeof item?.name === 'string' && item.name.trim().length > 0
        )
        .map((item) => {
          const rawColor = typeof item.color === 'string' ? item.color.trim() : '';
          const safeColor = /^[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '6366f1';
          return {
            name: item.name.trim(),
            color: safeColor,
          };
        })
    : [];

  return {
    id: raw.id,
    number: raw.number,
    title: raw.title.trim(),
    state,
    htmlUrl: raw.html_url,
    authorLogin:
      typeof raw.user?.login === 'string' && raw.user.login.trim()
        ? raw.user.login.trim()
        : '匿名用户',
    comments: typeof raw.comments === 'number' ? raw.comments : 0,
    createdAt: typeof raw.created_at === 'string' ? raw.created_at : '',
    updatedAt: typeof raw.updated_at === 'string' ? raw.updated_at : '',
    bodyPreview: extractIssuePlainSummary(
      typeof raw.body === 'string' ? raw.body : ''
    ),
    labels,
  };
}

/**
 * 按需拉取并缓存仓库公开 GitHub Issues 的自定义 Hook
 * NOTE: 仅在打开「反馈进度」视图或用户手动刷新时触发请求，带 60 秒内存缓存以降低匿名 API 限流风险。
 */
export function useFeedbackIssues() {
  const [issues, setIssues] = useState<PublicFeedbackIssue[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const lastFetchedAtRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const fetchIssues = useCallback(async (forceRefresh = false) => {
    const now = Date.now();
    if (
      !forceRefresh &&
      lastFetchedAtRef.current > 0 &&
      now - lastFetchedAtRef.current < CACHE_TTL_MS
    ) {
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT_MS
    );

    setLoading(true);
    setError(null);

    try {
      const apiUrl = `https://api.github.com/repos/${FEEDBACK_REPO_CONFIG.owner}/${FEEDBACK_REPO_CONFIG.repo}/issues?state=all&per_page=30&sort=updated&direction=desc`;
      const response = await fetch(apiUrl, {
        headers: {
          Accept: 'application/vnd.github+json',
        },
        signal: controller.signal,
      });

      if (response.status === 403) {
        setError('当前网络访问 GitHub 公开接口频率受限，请稍后刷新或点击下方按钮直接前往 GitHub 查看。');
        setHasLoaded(true);
        return;
      }

      if (!response.ok) {
        setError(`读取公开反馈列表失败（HTTP ${response.status}），请稍后重试或前往 GitHub Issues 查看。`);
        setHasLoaded(true);
        return;
      }

      const payload: unknown = await response.json();
      if (!Array.isArray(payload)) {
        setError('返回的数据格式异常，请稍后重试。');
        setHasLoaded(true);
        return;
      }

      const normalized = payload
        .map((item) => normalizeIssueItem(item as GitHubIssueApiItem))
        .filter((item): item is PublicFeedbackIssue => item !== null);

      setIssues(normalized);
      lastFetchedAtRef.current = Date.now();
      setHasLoaded(true);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('连接 GitHub 公开接口超时（国内网络偶发波动），可点击重试或直接前往 GitHub 查看。');
      } else {
        setError('当前网络暂时无法直连 GitHub 公开接口，可点击重试或直接打开 GitHub Issues 页面。');
      }
      setHasLoaded(true);
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }, []);

  const cancelPending = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  return {
    issues,
    loading,
    error,
    hasLoaded,
    fetchIssues,
    cancelPending,
  };
}
