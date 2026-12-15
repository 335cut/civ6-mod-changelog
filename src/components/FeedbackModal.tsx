import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFeedbackIssues } from '../hooks/useFeedbackIssues';
import {
  FEEDBACK_KIND_OPTIONS,
  FEEDBACK_MODULE_OPTIONS,
  FEEDBACK_REPO_CONFIG,
  type FeedbackDraft,
  type FeedbackKind,
  type FeedbackModule,
  type IssueKindFilter,
  type IssueStateFilter,
} from '../types/feedback';
import { copyTextToClipboard } from '../utils/export-formats';
import {
  buildFeedbackChatTemplate,
  buildGitHubNewIssueUrl,
  formatFeedbackDate,
  getConfiguredFeedbackEndpoint,
  getFeedbackKindMeta,
  submitFeedbackToEndpoint,
  validateFeedbackDraft,
} from '../utils/feedback-format';
import {
  AlertCircleIcon,
  BugIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  ExternalLinkIcon,
  MessageSquareIcon,
  RefreshIcon,
  ScaleIcon,
  SendIcon,
  SparklesIcon,
} from './Icons';

interface FeedbackModalProps {
  latestVersion: string;
  onNotify: (message: string) => void;
  onClose: () => void;
}

type FeedbackTab = 'submit' | 'board';

const DRAFT_SESSION_KEY = 'ntpvp-feedback-draft-v1';
const DIRECT_SUBMIT_COOLDOWN_MS = 15_000;

function createEmptyDraft(latestVersion: string): FeedbackDraft {
  return {
    kind: 'bug',
    module: 'base',
    version: latestVersion,
    title: '',
    details: '',
    environment: '',
    author: '',
  };
}

function loadSessionDraft(latestVersion: string): FeedbackDraft {
  const fallback = createEmptyDraft(latestVersion);
  try {
    const raw = window.sessionStorage.getItem(DRAFT_SESSION_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return fallback;
    }
    const rec = parsed as Record<string, unknown>;
    const validKinds: FeedbackKind[] = ['bug', 'balance', 'feature'];
    const validModules: FeedbackModule[] = [
      'base',
      'secret-societies',
      'monopolies',
      'map',
      'map-vc',
      'all-in-one',
    ];
    return {
      kind: validKinds.includes(rec.kind as FeedbackKind)
        ? (rec.kind as FeedbackKind)
        : fallback.kind,
      module: validModules.includes(rec.module as FeedbackModule)
        ? (rec.module as FeedbackModule)
        : fallback.module,
      version:
        typeof rec.version === 'string' && rec.version.trim()
          ? rec.version
          : latestVersion,
      title: typeof rec.title === 'string' ? rec.title : '',
      details: typeof rec.details === 'string' ? rec.details : '',
      environment: typeof rec.environment === 'string' ? rec.environment : '',
      author: typeof rec.author === 'string' ? rec.author : '',
    };
  } catch {
    return fallback;
  }
}

function renderKindIcon(kind: FeedbackKind) {
  if (kind === 'bug') {
    return <BugIcon size={15} />;
  }
  if (kind === 'balance') {
    return <ScaleIcon size={15} />;
  }
  return <SparklesIcon size={15} />;
}

/**
 * 玩家反馈窗口（Bug 反馈 / 增强与平衡建议 / 公开反馈进度看板）
 * NOTE: 面向所有访客开放；默认提供「前往 GitHub 提交 Issue」与「一键复制发群/发评论」双通道，
 * 若构建环境变量配置了 VITE_FEEDBACK_ENDPOINT，自动升级支持网页内直传提交。
 */
export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  latestVersion,
  onNotify,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<FeedbackTab>('submit');
  const [draft, setDraft] = useState<FeedbackDraft>(() =>
    loadSessionDraft(latestVersion)
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const [submittingDirect, setSubmittingDirect] = useState(false);
  const [honeypot, setHoneypot] = useState('');

  const [stateFilter, setStateFilter] = useState<IssueStateFilter>('all');
  const [kindFilter, setKindFilter] = useState<IssueKindFilter>('all');

  const lastDirectSubmitRef = useRef<number>(0);
  const directEndpoint = useMemo(() => getConfiguredFeedbackEndpoint(), []);

  const {
    issues,
    loading: issuesLoading,
    error: issuesError,
    hasLoaded: issuesLoaded,
    fetchIssues,
    cancelPending,
  } = useFeedbackIssues();

  // 将未提交草稿暂存至 sessionStorage，避免误关弹窗丢失输入
  useEffect(() => {
    try {
      window.sessionStorage.setItem(DRAFT_SESSION_KEY, JSON.stringify(draft));
    } catch {
      // 隐私模式无法写入 sessionStorage 时静默忽略
    }
  }, [draft]);

  // 切换到「反馈进度」标签页时按需拉取公开 GitHub Issues
  useEffect(() => {
    if (activeTab === 'board') {
      void fetchIssues(false);
    }
  }, [activeTab, fetchIssues]);

  // 组件卸载时取消未完成的网络请求
  useEffect(() => {
    return () => cancelPending();
  }, [cancelPending]);

  // 监听 Esc 键关闭弹窗
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const activeKindMeta = useMemo(
    () => getFeedbackKindMeta(draft.kind),
    [draft.kind]
  );

  const filteredIssues = useMemo(() => {
    return issues.filter((issue) => {
      if (stateFilter !== 'all' && issue.state !== stateFilter) {
        return false;
      }
      if (kindFilter !== 'all') {
        const lowerLabels = issue.labels.map((l) => l.name.toLowerCase());
        const lowerTitle = issue.title.toLowerCase();
        if (kindFilter === 'bug') {
          const isBug =
            lowerLabels.some((name) => name.includes('bug')) ||
            lowerTitle.includes('[bug]') ||
            lowerTitle.includes('bug');
          if (!isBug) {
            return false;
          }
        } else if (kindFilter === 'enhancement') {
          const isEnhancement =
            lowerLabels.some(
              (name) =>
                name.includes('enhancement') ||
                name.includes('balance') ||
                name.includes('建议')
            ) ||
            lowerTitle.includes('[平衡建议]') ||
            lowerTitle.includes('[功能想法]');
          if (!isEnhancement) {
            return false;
          }
        }
      }
      return true;
    });
  }, [issues, kindFilter, stateFilter]);

  const openIssueCount = useMemo(
    () => issues.filter((item) => item.state === 'open').length,
    [issues]
  );

  const updateField = <K extends keyof FeedbackDraft>(
    key: K,
    value: FeedbackDraft[K]
  ) => {
    setFormError(null);
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const clearDraft = () => {
    const reset = createEmptyDraft(latestVersion);
    setDraft(reset);
    setFormError(null);
    try {
      window.sessionStorage.removeItem(DRAFT_SESSION_KEY);
    } catch {
      // 忽略清理异常
    }
  };

  const handleCopyForChat = async () => {
    const check = validateFeedbackDraft(draft);
    if (!check.ok) {
      setFormError(check.error ?? '请完整填写反馈内容。');
      return;
    }
    const text = buildFeedbackChatTemplate(draft);
    const copied = await copyTextToClipboard(text);
    if (copied) {
      setCopiedJustNow(true);
      onNotify('已复制规范反馈模板，直接粘贴到交流群或 Steam 评论区即可');
      window.setTimeout(() => setCopiedJustNow(false), 1800);
    } else {
      setFormError('当前浏览器阻止了剪贴板写入，请尝试点击「前往 GitHub 提交」。');
    }
  };

  const handleOpenGitHubIssue = () => {
    const check = validateFeedbackDraft(draft);
    if (!check.ok) {
      setFormError(check.error ?? '请完整填写反馈内容。');
      return;
    }
    const targetUrl = buildGitHubNewIssueUrl(draft);
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
    onNotify('已为你预填反馈内容并打开 GitHub 提交页');
  };

  const handleDirectSubmit = async () => {
    if (!directEndpoint || submittingDirect) {
      return;
    }
    const check = validateFeedbackDraft(draft);
    if (!check.ok) {
      setFormError(check.error ?? '请完整填写反馈内容。');
      return;
    }
    const now = Date.now();
    if (now - lastDirectSubmitRef.current < DIRECT_SUBMIT_COOLDOWN_MS) {
      setFormError('提交过于频繁，请稍候几秒后再试。');
      return;
    }

    setSubmittingDirect(true);
    setFormError(null);
    const result = await submitFeedbackToEndpoint(
      directEndpoint,
      draft,
      honeypot
    );
    setSubmittingDirect(false);

    if (result.ok) {
      lastDirectSubmitRef.current = Date.now();
      clearDraft();
      setHoneypot('');
      const numberLabel = result.issueNumber
        ? `（#${result.issueNumber}）`
        : '';
      onNotify(`反馈已提交成功${numberLabel}，已同步至「反馈进度」列表！`);
      setActiveTab('board');
      void fetchIssues(true);
    } else {
      setFormError(result.error ?? '在线提交失败，请稍后重试。');
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="modal-dialog feedback-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="feedback-modal-title" className="feedback-modal-heading">
              <MessageSquareIcon size={17} />
              <span>玩家反馈与建议</span>
            </h2>
            <p>
              提交 Bug 复现、文明/地图平衡增强建议，或查看已受理的反馈处理进度
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="关闭窗口"
          >
            <CloseIcon />
          </button>
        </div>

        {/* 顶部双标签页导航 */}
        <div className="feedback-tabs-bar" role="tablist" aria-label="反馈窗口视图切换">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'submit'}
            className={`feedback-tab-btn${activeTab === 'submit' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('submit')}
          >
            <span>提交反馈 / 建议</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'board'}
            className={`feedback-tab-btn${activeTab === 'board' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('board')}
          >
            <span>反馈进度</span>
            {issuesLoaded && issues.length > 0 && (
              <span className="feedback-tab-count">
                {openIssueCount}/{issues.length}
              </span>
            )}
          </button>
        </div>

        {activeTab === 'submit' ? (
          <>
            <div className="modal-body">
              {formError && (
                <div className="form-error-banner" role="alert">
                  <AlertCircleIcon size={15} />
                  <span>{formError}</span>
                </div>
              )}

              {/* 1. 反馈类型三选一卡片 */}
              <div className="form-field">
                <span className="form-label">反馈类型</span>
                <div className="feedback-kind-grid">
                  {FEEDBACK_KIND_OPTIONS.map((option) => {
                    const selected = draft.kind === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        className={`feedback-kind-card kind-${option.id}${
                          selected ? ' is-selected' : ''
                        }`}
                        onClick={() => updateField('kind', option.id)}
                        aria-pressed={selected}
                      >
                        <span className="feedback-kind-title">
                          {renderKindIcon(option.id)}
                          <span>{option.label}</span>
                        </span>
                        <span className="feedback-kind-desc">
                          {option.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. 模块与版本 */}
              <div className="form-grid">
                <label className="form-field">
                  <span className="form-label">关联模块</span>
                  <select
                    className="form-select"
                    value={draft.module}
                    onChange={(event) =>
                      updateField(
                        'module',
                        event.target.value as FeedbackModule
                      )
                    }
                  >
                    {FEEDBACK_MODULE_OPTIONS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span className="form-label">模组版本</span>
                  <input
                    type="text"
                    className="form-input"
                    value={draft.version}
                    maxLength={32}
                    placeholder="例如：v1.0.1"
                    onChange={(event) =>
                      updateField('version', event.target.value)
                    }
                  />
                </label>

                <label className="form-field is-full">
                  <span className="form-label-row">
                    <span className="form-label">
                      标题 / 涉及文明或机制 *
                    </span>
                    <span className="form-char-counter">
                      {draft.title.trim().length}/80
                    </span>
                  </span>
                  <input
                    type="text"
                    className="form-input"
                    value={draft.title}
                    maxLength={80}
                    placeholder={
                      draft.kind === 'bug'
                        ? '例如：阿兹特克蹴球场 6 环辐射未对邻城生效'
                        : draft.kind === 'balance'
                          ? '例如：建议增强某某文明前期发育节奏'
                          : '例如：希望整合某张平衡竞技地图'
                    }
                    onChange={(event) => updateField('title', event.target.value)}
                  />
                </label>

                <label className="form-field is-full">
                  <span className="form-label-row">
                    <span className="form-label">详细说明 *</span>
                    <span className="form-char-counter">
                      {draft.details.trim().length}/2000
                    </span>
                  </span>
                  <textarea
                    className="form-textarea feedback-detail-textarea"
                    rows={5}
                    value={draft.details}
                    maxLength={2000}
                    placeholder={activeKindMeta.detailPlaceholder}
                    onChange={(event) =>
                      updateField('details', event.target.value)
                    }
                  />
                </label>

                <label className="form-field">
                  <span className="form-label">
                    对局环境 / 截图说明（选填）
                  </span>
                  <input
                    type="text"
                    className="form-input"
                    value={draft.environment}
                    maxLength={180}
                    placeholder="例如：8人联机 · 竖向大陆 / 截图见群内"
                    onChange={(event) =>
                      updateField('environment', event.target.value)
                    }
                  />
                </label>

                <label className="form-field">
                  <span className="form-label">群昵称 / Steam ID（选填）</span>
                  <input
                    type="text"
                    className="form-input"
                    value={draft.author}
                    maxLength={40}
                    placeholder="留空则显示为匿名玩家"
                    onChange={(event) =>
                      updateField('author', event.target.value)
                    }
                  />
                </label>

                {/* 防自动化机器人蜜罐字段：对正常人类用户完全不可见 */}
                <input
                  type="text"
                  name="website"
                  className="sr-honeypot-field"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  value={honeypot}
                  onChange={(event) => setHoneypot(event.target.value)}
                />
              </div>

              <div className="feedback-channel-note">
                <AlertCircleIcon size={14} />
                <span>
                  {directEndpoint
                    ? '无需注册或登录任何账号，点击「直接提交反馈」即可立即登记，提交后将自动展示在「反馈进度」列表中追踪状态。'
                    : '有 GitHub 账号可点击「前往 GitHub 提交」自动建单并在「反馈进度」追踪状态；无账号或国内直连较慢时，点击「一键复制发群」直接粘贴到交流群或 Steam 评论区即可。'}
                </span>
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={clearDraft}
              >
                清空草稿
              </button>

              <div className="feedback-footer-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={handleCopyForChat}
                >
                  {copiedJustNow ? <CheckIcon /> : <CopyIcon />}
                  <span>
                    {copiedJustNow ? '已复制模板' : '一键复制发群'}
                  </span>
                </button>

                {directEndpoint ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={submittingDirect}
                    onClick={handleDirectSubmit}
                  >
                    <SendIcon size={14} />
                    <span>
                      {submittingDirect ? '提交中…' : '直接提交反馈'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleOpenGitHubIssue}
                  >
                    <ExternalLinkIcon size={14} />
                    <span>前往 GitHub 提交</span>
                  </button>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="modal-body">
              <div className="feedback-board-toolbar">
                <div className="feedback-board-filters">
                  <div className="filter-pill-group" role="group" aria-label="按处理状态筛选">
                    {(
                      [
                        { id: 'all', label: '全部状态' },
                        { id: 'open', label: '处理中' },
                        { id: 'closed', label: '已完结' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`filter-pill${
                          stateFilter === item.id ? ' is-active' : ''
                        }`}
                        onClick={() => setStateFilter(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <div className="filter-pill-group" role="group" aria-label="按类别筛选">
                    {(
                      [
                        { id: 'all', label: '全部类别' },
                        { id: 'bug', label: 'Bug' },
                        { id: 'enhancement', label: '增强建议' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`filter-pill${
                          kindFilter === item.id ? ' is-active' : ''
                        }`}
                        onClick={() => setKindFilter(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="feedback-board-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={issuesLoading}
                    onClick={() => void fetchIssues(true)}
                  >
                    <RefreshIcon
                      size={13}
                      className={issuesLoading ? 'icon-spin' : undefined}
                    />
                    <span>{issuesLoading ? '刷新中' : '刷新'}</span>
                  </button>
                  <a
                    className="btn btn-sm"
                    href={FEEDBACK_REPO_CONFIG.issuesPageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLinkIcon size={13} />
                    <span>GitHub</span>
                  </a>
                </div>
              </div>

              {issuesLoading && !issuesLoaded ? (
                <div className="feedback-board-state">
                  <p>正在读取公开反馈进度列表…</p>
                </div>
              ) : issuesError ? (
                <div className="feedback-board-state is-error">
                  <AlertCircleIcon size={20} />
                  <p>{issuesError}</p>
                  <div className="feedback-board-state-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void fetchIssues(true)}
                    >
                      <RefreshIcon size={13} />
                      <span>重新加载</span>
                    </button>
                    <a
                      className="btn btn-primary btn-sm"
                      href={FEEDBACK_REPO_CONFIG.issuesPageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLinkIcon size={13} />
                      <span>直接前往 GitHub 查看</span>
                    </a>
                  </div>
                </div>
              ) : filteredIssues.length === 0 ? (
                <div className="feedback-board-state">
                  <p>
                    {issues.length === 0
                      ? '目前还没有公开的 Bug 或平衡建议记录，欢迎提交第一条反馈！'
                      : '当前筛选条件下暂无匹配的反馈记录。'}
                  </p>
                  <div className="feedback-board-state-actions">
                    {issues.length > 0 ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setStateFilter('all');
                          setKindFilter('all');
                        }}
                      >
                        重置筛选
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setActiveTab('submit')}
                      >
                        去提交反馈
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <ul className="feedback-issue-list">
                  {filteredIssues.map((issue) => (
                    <li key={issue.id} className="feedback-issue-card">
                      <div className="feedback-issue-top">
                        <div className="feedback-issue-title-wrap">
                          <span
                            className={`feedback-state-badge is-${issue.state}`}
                          >
                            <span className="feedback-state-dot" />
                            {issue.state === 'open' ? '处理中' : '已完结'}
                          </span>
                          <span className="feedback-issue-number">
                            #{issue.number}
                          </span>
                          <a
                            className="feedback-issue-title"
                            href={issue.htmlUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {issue.title}
                          </a>
                        </div>
                        <a
                          className="btn btn-ghost btn-sm feedback-issue-link"
                          href={issue.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>详情</span>
                          <ExternalLinkIcon size={12} />
                        </a>
                      </div>

                      {issue.bodyPreview && (
                        <p className="feedback-issue-preview">
                          {issue.bodyPreview}
                        </p>
                      )}

                      <div className="feedback-issue-meta">
                        <div className="feedback-issue-labels">
                          {issue.labels.map((label) => (
                            <span
                              key={`${issue.id}-${label.name}`}
                              className="feedback-label-chip"
                            >
                              <span
                                className="feedback-label-dot"
                                style={{ backgroundColor: `#${label.color}` }}
                              />
                              {label.name}
                            </span>
                          ))}
                        </div>
                        <div className="feedback-issue-foot">
                          <span>@{issue.authorLogin}</span>
                          {issue.comments > 0 && (
                            <span>{issue.comments} 条讨论</span>
                          )}
                          {issue.updatedAt && (
                            <span>
                              更新于 {formatFeedbackDate(issue.updatedAt)}
                            </span>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="modal-footer">
              <span className="feedback-board-hint">
                数据实时同步自仓库公开 GitHub Issues（仅只读展示）
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setActiveTab('submit')}
              >
                提交新反馈
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default FeedbackModal;
